// Runs a real xitdb database in memory: commits JSON documents and small changes to
// them, then decodes the database's bytes back into the objects that make up the file.
import {
  ArrayListHeader,
  Bytes,
  CoreMemory,
  Database,
  Float,
  Int,
  ReadCursor,
  SLOT_COUNT,
  Slot,
  SlotPointer,
  Tag,
  WriteArrayList,
  WriteHashMap,
  WriteHashSet,
  type Hasher,
  type WriteCursor,
} from 'xitdb'
import { sha1 } from './sha1.ts'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
// What a version can hold. JSON has no sets, so a set only comes from the `set` function.
export type Stored =
  null | boolean | number | string | Stored[] | { [key: string]: Stored } | Set<Stored>

// Same settings as xitdb's own `new Hasher('SHA-1')`, which needs Node.
export const sha1Hasher: Hasher = {
  algorithm: 'SHA-1',
  nodeAlgorithm: 'sha1',
  id: 0,
  digestLength: 20,
  digest: sha1,
}

// The type mapping follows the importer in xitdb-ts/example/impexp-edn.
function writeJson(cursor: WriteCursor, value: Json) {
  if (value === null) return // stays an empty slot
  if (typeof value === 'object') cursor.write(null) // a new collection, not an edit of an old one
  if (typeof value === 'boolean') cursor.write(new Bytes(String(value), 'bl'))
  else if (typeof value === 'number')
    cursor.write(Number.isSafeInteger(value) ? new Int(value) : new Float(value))
  else if (typeof value === 'string') cursor.write(new Bytes(value))
  else if (Array.isArray(value)) {
    const list = new WriteArrayList(cursor)
    for (const item of value) writeJson(list.appendCursor(), item)
  } else {
    const map = new WriteHashMap(cursor)
    for (const [key, item] of Object.entries(value)) writeJson(map.putCursor(key), item)
  }
}

// A value that lives inside a 9-byte slot, with no bytes of its own elsewhere.
export type Inline = {
  kind: 'inline'
  type: 'int' | 'uint' | 'float' | 'text' | 'none'
  text: string
  formatTag?: string
}
// A byte array stored on its own: an 8-byte length, the bytes, then any format tag.
export type BytesNode = {
  kind: 'bytes'
  offset: number
  size: number
  length: number
  text: string
  formatTag?: string
}
// 16 slots. `owner` says which structure the block belongs to, `top` whether it is its first.
// A hash set is stored exactly as a hash map whose pairs leave the value slot empty.
export type BlockNode = {
  kind: 'block'
  owner: 'map' | 'list' | 'set'
  top: boolean
  offset: number
  size: number
  cells: (DiskNode | null)[]
}
// A hash map entry: the key's hash, then the key slot and the value slot.
// In a set the key slot holds the member.
export type PairNode = {
  kind: 'pair'
  owner: 'map' | 'set'
  offset: number
  size: number
  hash: string
  key: Inline | BytesNode
  value: DiskNode
}
// An array list's header: its item count and where its top block is.
export type ListNode = {
  kind: 'list'
  offset: number
  size: number
  count: number
  root: BlockNode
}
export type Unknown = { kind: 'unknown'; tag: number }
export type DiskNode = Inline | BytesNode | BlockNode | PairNode | ListNode | Unknown

const blockSize = SLOT_COUNT * Slot.LENGTH
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
// 16 items fit in one block, 256 need a second level, and so on.
function listLevels(count: number) {
  let levels = 0
  while (SLOT_COUNT ** (levels + 1) < count) levels++
  return levels
}

// Versions share whatever a transaction did not change, so the same offset is reached by
// more than one route. `seen` makes each object one node, however many slots point at it.
type Reader = { db: Database; seen: Map<number, DiskNode> }
function once<T extends DiskNode>(reader: Reader, offset: number, read: () => T): T {
  const known = reader.seen.get(offset)
  if (known) return known as T
  const node = read()
  reader.seen.set(offset, node)
  return node
}

function readSlots(db: Database, offset: number) {
  const bytes = new Uint8Array(blockSize)
  db.core.seek(offset)
  db.core.reader().readFully(bytes)
  return Array.from({ length: SLOT_COUNT }, (_, i) =>
    Slot.fromBytes(bytes.subarray(i * Slot.LENGTH, (i + 1) * Slot.LENGTH)),
  )
}

function readMapBlock(
  reader: Reader,
  offset: number,
  top: boolean,
  owner: 'map' | 'set',
  counted = false,
): BlockNode {
  return once(reader, offset, () => {
    // Counted maps prefix the top block with the eight-byte entry count.
    const prefix = counted ? 8 : 0
    const cells = readSlots(reader.db, offset + prefix).map((slot): DiskNode | null => {
      if (slot.tag === Tag.INDEX) return readMapBlock(reader, Number(slot.value), false, owner)
      if (slot.tag !== Tag.KV_PAIR) return null
      return once(reader, Number(slot.value), (): PairNode => {
        const { hash, keySlot, valueSlot } = reader.db.readKvPair(slot)
        return {
          kind: 'pair',
          owner,
          offset: Number(slot.value),
          size: hash.length + 2 * Slot.LENGTH,
          hash: Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join(''),
          key: readNode(reader, keySlot) as Inline | BytesNode,
          value: readNode(reader, valueSlot),
        }
      })
    })
    return { kind: 'block', owner, top, offset, size: blockSize + prefix, cells }
  })
}

// `levels` is how many more blocks lie between this one and the items.
function readListBlock(
  reader: Reader,
  offset: number,
  levels: number,
  first: number,
  count: number,
  top: boolean,
): BlockNode {
  return once(reader, offset, () => {
    const span = SLOT_COUNT ** levels
    const cells = readSlots(reader.db, offset).map((slot, i): DiskNode | null => {
      const index = first + i * span
      if (index >= count) return null
      if (levels === 0) return readNode(reader, slot)
      return slot.tag === Tag.INDEX
        ? readListBlock(reader, Number(slot.value), levels - 1, index, count, false)
        : null
    })
    return { kind: 'block', owner: 'list', top, offset, size: blockSize, cells }
  })
}

function readNode(reader: Reader, slot: Slot): DiskNode {
  const { db } = reader
  const cursor = new ReadCursor(new SlotPointer(null, slot), db)
  const offset = Number(slot.value)
  switch (slot.tag) {
    case Tag.NONE:
      return { kind: 'inline', type: 'none', text: 'none' }
    case Tag.INT:
      return { kind: 'inline', type: 'int', text: String(cursor.readInt()) }
    case Tag.UINT:
      return { kind: 'inline', type: 'uint', text: String(cursor.readUint()) }
    case Tag.FLOAT:
      return { kind: 'inline', type: 'float', text: String(cursor.readFloat()) }
    case Tag.SHORT_BYTES: {
      const { value, formatTag } = cursor.readBytesObject()
      const tag = formatTag ? { formatTag: text(formatTag) } : {}
      return { kind: 'inline', type: 'text', text: text(value), ...tag }
    }
    case Tag.BYTES:
      return once(reader, offset, (): BytesNode => {
        const { value, formatTag } = cursor.readBytesObject()
        const tag = formatTag ? { formatTag: text(formatTag) } : {}
        const size = 8 + value.length + (formatTag ? 2 : 0)
        return { kind: 'bytes', offset, size, length: value.length, text: text(value), ...tag }
      })
    case Tag.COUNTED_HASH_MAP:
      return readMapBlock(reader, offset, true, 'map', true)
    case Tag.HASH_MAP:
      return readMapBlock(reader, offset, true, 'map')
    case Tag.HASH_SET:
      return readMapBlock(reader, offset, true, 'set')
    case Tag.ARRAY_LIST:
      return once(reader, offset, (): ListNode => {
        const bytes = new Uint8Array(ArrayListHeader.LENGTH)
        db.core.seek(offset)
        db.core.reader().readFully(bytes)
        const { ptr, size: count } = ArrayListHeader.fromBytes(bytes)
        const root = readListBlock(reader, ptr, listLevels(count), 0, count, true)
        return { kind: 'list', offset, size: ArrayListHeader.LENGTH, count, root }
      })
    default:
      return { kind: 'unknown', tag: slot.tag }
  }
}

// The objects reachable from the database's committed root, as stored.
export function readDiskTree(db: Database) {
  return readNode({ db, seen: new Map() }, db.readRootSlot())
}

// What a node points to in the picture, with the field each pointer leaves from.
// A block's fields are its 16 slots. A pair's are its hash, key and value.
export function childrenOf(node: DiskNode): { field: number; node: DiskNode }[] {
  if (node.kind === 'list') return [{ field: 0, node: node.root }]
  if (node.kind === 'block')
    return node.cells.flatMap((cell, field) => (cell ? [{ field, node: cell }] : []))
  if (node.kind !== 'pair') return []
  return [
    // A short key or value sits inside the pair itself, so it gets no box of its own.
    ...(node.key.kind === 'bytes' ? [{ field: 1, node: node.key }] : []),
    ...(node.value.kind === 'inline' ? [] : [{ field: 2, node: node.value }]),
  ]
}

// Every node below `root`, each once, parents before children.
export function nodesIn(root: DiskNode, seen = new Set<DiskNode>()): DiskNode[] {
  if (seen.has(root)) return []
  seen.add(root)
  return [root, ...childrenOf(root).flatMap((child) => nodesIn(child.node, seen))]
}

// A list's items in order. A list block inside a list block is a deeper level, never an
// item: an item that is itself a list appears as that list's header.
export function itemsOf(list: ListNode): DiskNode[] {
  const items = (block: BlockNode): DiskNode[] =>
    block.cells.flatMap((cell) =>
      !cell ? [] : cell.kind === 'block' && cell.owner === 'list' ? items(cell) : [cell],
    )
  return items(list.root)
}

// The nodes a read passes on its way to one item: header, a block per level, the item.
export function routeTo(list: ListNode, index: number): DiskNode[] {
  const route: DiskNode[] = [list, list.root]
  let block = list.root
  for (let level = listLevels(list.count); level > 0; level--) {
    block = block.cells[(index >> (4 * level)) & 15] as BlockNode
    route.push(block)
  }
  return [...route, block.cells[index & 15]!]
}

// A list's blocks, top first, with the number of the first item under each slot, counted
// from 1, and 0 for an unused slot. In a bottom block a slot holds that one item.
export function slotsOf(list: ListNode) {
  const blocks: { block: BlockNode; bottom: boolean; first: number[] }[] = []
  function walk(block: BlockNode, level: number, start: number) {
    const span = SLOT_COUNT ** level
    const first = block.cells.map((cell, i) => (cell ? start + i * span + 1 : 0))
    blocks.push({ block, bottom: level === 0, first })
    if (level)
      block.cells.forEach((cell, i) => cell && walk(cell as BlockNode, level - 1, start + i * span))
  }
  walk(list.root, listLevels(list.count), 0)
  return blocks
}

// A map's or a set's pairs, in the order its blocks hold them: by hash, not by when they
// were put.
export function pairsOf(block: BlockNode): PairNode[] {
  return block.cells.flatMap((cell) =>
    cell?.kind === 'pair' ? [cell] : cell?.kind === 'block' ? pairsOf(cell) : [],
  )
}

// The value a stored node stands for: JSON, plus a Set for a hash set.
export function jsonOf(node: DiskNode): Stored {
  if (node.kind === 'list') return itemsOf(node).map(jsonOf)
  if (node.kind === 'block' && node.owner === 'set')
    return new Set(pairsOf(node).map((pair) => jsonOf(pair.key)))
  if (node.kind === 'block')
    return Object.fromEntries(pairsOf(node).map((pair) => [pair.key.text, jsonOf(pair.value)]))
  if (node.kind !== 'inline' && node.kind !== 'bytes') throw new Error('Not a JSON value.')
  if (node.kind === 'inline' && node.type === 'none') return null
  if (node.formatTag === 'bl') return node.text === 'true'
  return node.kind === 'inline' && node.type !== 'text' ? Number(node.text) : node.text
}

// One step of a keypath: a map key or a list index.
export type Step = string | number
// The functions a reader can apply. Each one is a transaction.
export type Change =
  | { fn: 'commit'; value: Json }
  | { fn: 'assoc-in'; path: Step[]; value: Json }
  | { fn: 'update-in'; path: Step[]; with: 'inc' | 'dec' | 'conj' | 'disj' | 'set'; arg?: Json }
  | { fn: 'dissoc-in'; path: Step[] }

// Reads `[:people 0 :age]`, `people 0 age` or `["people", 0, "age"]`.
export function parsePath(source: string): Step[] {
  const inner = source.trim().replace(/^\[([\s\S]*)\]$/, '$1')
  return Array.from(inner.matchAll(/"(?:[^"\\]|\\.)*"|[^\s,]+/g), ([token]) =>
    token.startsWith('"')
      ? (JSON.parse(token) as string)
      : /^\d+$/.test(token)
        ? Number(token)
        : token.replace(/^:/, ''),
  )
}
export const showPath = (path: Step[]) =>
  '[' +
  path
    .map((step) =>
      typeof step === 'string' && !/^[^\s,":[\]\d][^\s,"]*$/.test(step)
        ? JSON.stringify(step)
        : step,
    )
    .join(' ') +
  ']'
const brief = (value: Json) => {
  const source = JSON.stringify(value)
  return source.length > 40 ? source.slice(0, 39) + '…' : source
}
export const labelOf = (change: Change) =>
  change.fn === 'commit'
    ? 'commit ' + brief(change.value)
    : change.fn +
      ' ' +
      showPath(change.path) +
      (change.fn === 'assoc-in'
        ? ' ' + brief(change.value)
        : change.fn === 'update-in'
          ? ' ' + change.with + (change.arg === undefined ? '' : ' ' + brief(change.arg))
          : '')

const kindOf = (value: Stored | undefined) =>
  value === undefined
    ? 'nothing'
    : value === null
      ? 'null'
      : Array.isArray(value)
        ? 'a list'
        : value instanceof Set
          ? 'a set'
          : typeof value === 'object'
            ? 'a map'
            : 'a ' + typeof value

// Follows a keypath through the document and says in plain words where it stops making
// sense. With `grow`, the path may end one past a list or at a key that is not there yet.
function follow(document: Stored | undefined, path: Step[], grow: boolean) {
  if (document === undefined && !grow)
    throw new Error('The database is empty. Commit a document first.')
  let here = document
  for (const [i, step] of path.entries()) {
    const where = i ? showPath(path.slice(0, i)) : 'The document'
    if (Array.isArray(here)) {
      const index = typeof step === 'number' || /^\d+$/.test(step) ? Number(step) : -1
      if (index < 0)
        throw new Error(
          `${where} is a list, so the next step must be an index, not ${JSON.stringify(step)}.`,
        )
      if (index > here.length - (grow ? 0 : 1))
        throw new Error(
          `${where} has ${here.length} ${here.length === 1 ? 'item' : 'items'}, so there is no index ${index}.` +
            (grow ? ` Use ${here.length} to append.` : ''),
        )
      here = here[index]
    } else if (here !== null && typeof here === 'object' && !(here instanceof Set)) {
      if (Object.hasOwn(here, String(step))) here = here[String(step)]
      else if (grow) here = undefined
      else throw new Error(`${where} has no key ${JSON.stringify(String(step))}.`)
    } else if (grow && (here === null || here === undefined)) {
      here = undefined // assoc-in grows a map here
    } else {
      throw new Error(`${where} is ${kindOf(here)}, so the keypath cannot go further.`)
    }
  }
  return here
}

// Checks a change against the latest document and reduces it to one engine write.
type Write =
  | { op: 'replace' | 'set' | 'append' | 'add' | 'drop'; path: Step[]; value: Json }
  | { op: 'remove'; path: Step[]; key: string }
  | { op: 'to-set'; path: Step[]; items: Json[] }
const simple = (value: Stored | undefined) => value === null || typeof value !== 'object'
const members = 'This tool keeps set members to strings, numbers, true, false and null'
function plan(change: Change, document: Stored | undefined): Write {
  if (change.fn === 'commit') return { op: 'replace', path: [], value: change.value }
  const { path } = change
  const where = path.length ? showPath(path) : 'The document'
  if (change.fn === 'assoc-in') {
    follow(document, path, true)
    return { op: 'set', path, value: change.value }
  }
  if (change.fn === 'dissoc-in') {
    if (!path.length) throw new Error('dissoc-in needs a keypath that ends in a key.')
    const key = String(path.at(-1))
    const parent = follow(document, path.slice(0, -1), false)
    const name = path.length > 1 ? showPath(path.slice(0, -1)) : 'The document'
    if (Array.isArray(parent))
      throw new Error(
        `${name} is a list. An xitdb array list cannot drop one item, so dissoc-in works on map keys.`,
      )
    if (parent instanceof Set)
      throw new Error(`${name} is a set. Use update-in with disj to remove a member.`)
    if (parent === null || typeof parent !== 'object')
      throw new Error(`${name} is ${kindOf(parent)}, so it has no keys to remove.`)
    if (!Object.hasOwn(parent, key)) throw new Error(`${name} has no key ${JSON.stringify(key)}.`)
    return { op: 'remove', path: path.slice(0, -1), key }
  }
  const current = follow(document, path, false)
  if (change.with === 'set') {
    if (current instanceof Set) throw new Error(`${where} is already a set.`)
    if (!Array.isArray(current))
      throw new Error(`set turns a list into a set, and ${where} is ${kindOf(current)}.`)
    const odd = current.find((item) => !simple(item))
    if (odd !== undefined) throw new Error(`${members}, and ${where} holds ${kindOf(odd)}.`)
    return { op: 'to-set', path, items: current as Json[] }
  }
  if (change.with === 'conj' || change.with === 'disj') {
    const { arg } = change
    if (current instanceof Set) {
      if (arg === undefined) throw new Error(`${change.with} needs a value.`)
      if (!simple(arg)) throw new Error(`${members}, not ${kindOf(arg)}.`)
      const member = JSON.stringify(arg)
      if (change.with === 'disj') {
        if (!current.has(arg)) throw new Error(`${where} has no member ${member}.`)
        return { op: 'drop', path, value: arg }
      }
      if (current.has(arg))
        throw new Error(`${where} already has the member ${member}, so nothing would change.`)
      return { op: 'add', path, value: arg }
    }
    if (change.with === 'disj')
      throw new Error(`disj removes a member from a set, and ${where} is ${kindOf(current)}.`)
    if (!Array.isArray(current))
      throw new Error(
        `conj appends to a list or adds to a set, and ${where} is ${kindOf(current)}.`,
      )
    if (arg === undefined) throw new Error('conj needs a value to append.')
    return { op: 'append', path, value: arg }
  }
  if (typeof current !== 'number')
    throw new Error(`${change.with} needs a number, and ${where} is ${kindOf(current)}.`)
  return { op: 'set', path, value: current + (change.with === 'inc' ? 1 : -1) }
}

// A set finds a member by the hash of its EDN text, as xitdb-ts's EDN importer does.
// The member itself, with its own type, goes in the pair's key slot.
const memberKey = (value: Json) =>
  new Bytes(
    value === null ? 'nil' : typeof value === 'string' ? JSON.stringify(value) : String(value),
  )

// Walks write cursors down a keypath. Opening a collection that an earlier transaction
// wrote makes the engine copy it first, which is where the copied path comes from.
function cursorAt(cursor: WriteCursor, path: Step[]) {
  for (const step of path) {
    if (cursor.slot().tag === Tag.ARRAY_LIST) {
      const list = new WriteArrayList(cursor)
      cursor = Number(step) < list.count() ? list.putCursor(Number(step)) : list.appendCursor()
    } else {
      // An empty slot becomes a new map, as assoc-in does in Clojure.
      cursor = new WriteHashMap(cursor).putCursor(String(step))
    }
  }
  return cursor
}

// A database whose root is a history list. Every change appends one moment to it.
export function openSession(hasher = sha1Hasher) {
  // A fixed file ID keeps every object at the same offset on every run.
  const db = new Database(new CoreMemory(), hasher, 1n)
  const history = new WriteArrayList(db.rootCursor())
  // The file's length after each transaction. Transaction n wrote the bytes from
  // ends[n - 1] up to ends[n]. The first entry is the empty history list.
  const ends = [db.core.length()]
  const tree = () => readDiskTree(db) as ListNode
  function document() {
    const moments = itemsOf(tree())
    return moments.length ? jsonOf(moments.at(-1)!) : undefined
  }
  // Throws an Error written for the reader when the change does not fit the document.
  function apply(change: Change) {
    const write = plan(change, document())
    // A moment starts as a copy of the previous moment's slot, so it shares everything.
    const previous = write.op === 'replace' || ends.length === 1 ? null : history.getSlot(-1)
    history.appendContext(previous, (moment) => {
      const target = cursorAt(moment, write.path)
      if (write.op === 'remove') new WriteHashMap(target).remove(write.key)
      else if (write.op === 'append')
        writeJson(new WriteArrayList(target).appendCursor(), write.value)
      else if (write.op === 'add')
        writeJson(new WriteHashSet(target).putCursor(memberKey(write.value)), write.value)
      else if (write.op === 'drop') new WriteHashSet(target).remove(memberKey(write.value))
      else if (write.op === 'to-set') {
        // The list's slot is cleared and a new set is built in its place.
        target.write(null)
        const set = new WriteHashSet(target)
        for (const item of write.items) writeJson(set.putCursor(memberKey(item)), item)
      } else {
        target.write(null)
        writeJson(target, write.value)
      }
    })
    ends.push(db.core.length())
  }
  return { db, ends, tree, document, apply }
}

// One transaction: a history list whose only moment is the document.
export function importJson(value: Json, hasher = sha1Hasher) {
  const session = openSession(hasher)
  session.apply({ fn: 'commit', value })
  return session.db
}
