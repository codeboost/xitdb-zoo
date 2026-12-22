// Runs matrix scripts with xitdb for TypeScript. The other drivers follow this one: read jobs
// from standard input, run each with the library’s own API, and print one line per job.
// See ../values.ts for the text form of values and ../cases.ts for the operations.
import { createHash } from 'node:crypto'
import { readFileSync, writeSync } from 'node:fs'
import {
  Bytes, CoreBufferedFile, Database, Float, Hasher, Int, ReadArrayList, ReadCountedHashMap,
  ReadCountedHashSet, ReadHashMap, ReadHashSet, ReadLinkedArrayList, ReadSortedMap, ReadSortedSet,
  Tag, Uint, WriteArrayList, WriteCountedHashMap, WriteCountedHashSet, WriteHashMap, WriteHashSet,
  WriteLinkedArrayList, WriteSortedMap, WriteSortedSet, type ReadCursor, type WriteCursor,
} from 'xitdb'
import { parse, type Value } from '../values.ts'

const fromHex = (hex: string) => new Uint8Array(Buffer.from(hex, 'hex'))
const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')

function writeValue(cursor: WriteCursor, value: Value) {
  if (typeof value === 'string') {
    const body = value.slice(1)
    if (value === 'nil') cursor.write(null)
    else if (value[0] === 'u') cursor.write(new Uint(BigInt(body)))
    else if (value[0] === 'i') cursor.write(new Int(BigInt(body)))
    else if (value[0] === 'f') cursor.write(new Float(Buffer.from(body, 'hex').readDoubleBE()))
    else if (value[0] === 'b') cursor.write(new Bytes(fromHex(body)))
    else if (value[0] === 'r')
      cursor.write(new Bytes(Uint8Array.from({ length: Number(body) }, (_, i) => 97 + (i % 26))))
    else if (value[0] === 't') {
      const [tag, bytes] = body.split(':')
      cursor.write(new Bytes(fromHex(bytes), fromHex(tag)))
    } else throw new Error('Unknown value ' + value)
    return
  }
  cursor.write(null)
  if ('entries' in value) {
    const map = openMap(cursor, value.kind)
    for (const [key, each] of value.entries) writeValue(entry(map, key), each)
  } else if (value.kind.includes('#')) {
    const set = openSet(cursor, value.kind)
    for (const member of value.items) set.put(new Bytes(fromHex((member as string).slice(1))))
  } else {
    const list = value.kind === '[' ? new WriteArrayList(cursor) : new WriteLinkedArrayList(cursor)
    for (const item of value.items) writeValue(list.appendCursor(), item)
  }
}
function openMap(cursor: WriteCursor, kind: string) {
  if (kind === '{') return new WriteHashMap(cursor)
  return kind === 'c{' ? new WriteCountedHashMap(cursor) : new WriteSortedMap(cursor)
}
function openSet(cursor: WriteCursor, kind: string) {
  if (kind === '#{') return new WriteHashSet(cursor)
  return kind === 'c#{' ? new WriteCountedHashSet(cursor) : new WriteSortedSet(cursor)
}
// The place for a key’s value. Hash maps store the key itself only when asked to.
function entry(map: WriteHashMap | WriteSortedMap, hex: string) {
  const key = new Bytes(fromHex(hex))
  if (map instanceof WriteHashMap && !map.getKeyCursor(key)) map.putKey(key, key)
  return map.putCursor(key)
}

const kinds: Partial<Record<Tag, string>> = {
  [Tag.ARRAY_LIST]: '[',
  [Tag.LINKED_ARRAY_LIST]: 'l[',
  [Tag.HASH_MAP]: '{',
  [Tag.COUNTED_HASH_MAP]: 'c{',
  [Tag.SORTED_MAP]: 'o{',
  [Tag.HASH_SET]: '#{',
  [Tag.COUNTED_HASH_SET]: 'c#{',
  [Tag.SORTED_SET]: 'o#{',
}
const kindOf = (cursor: ReadCursor) => kinds[cursor.slot().tag]

function follow(cursor: WriteCursor, path: string[]) {
  for (const part of path) {
    const kind = kindOf(cursor)!
    if (kind.endsWith('{')) cursor = entry(openMap(cursor, kind), part.slice(1))
    else
      cursor = (kind === '[' ? new WriteArrayList(cursor) : new WriteLinkedArrayList(cursor)).putCursor(
        Number(part),
      )
  }
  return cursor
}

function change(db: Database, root: WriteCursor, line: string) {
  const [op, ...args] = line.split(' ')
  const path = args[0].split('/').filter(Boolean)
  const cursor = op === 'remove' ? follow(root, path.slice(0, -1)) : follow(root, path)
  const linked = () => new WriteLinkedArrayList(cursor)
  if (op === 'put') writeValue(cursor, parse(args[1]))
  else if (op === 'add') {
    const kind = kindOf(cursor)!
    if (kind.includes('#')) openSet(cursor, kind).put(new Bytes(fromHex(args[1].slice(1))))
    else writeValue((kind === '[' ? new WriteArrayList(cursor) : linked()).appendCursor(), parse(args[1]))
  } else if (op === 'drop') openSet(cursor, kindOf(cursor)!).remove(new Bytes(fromHex(args[1].slice(1))))
  else if (op === 'insert') writeValue(linked().insertCursor(Number(args[1])), parse(args[2]))
  else if (op === 'keep') linked().slice(Number(args[1]), Number(args[2]))
  else if (op === 'join') linked().concat(follow(root, args[1].split('/').filter(Boolean)).slot())
  else if (op === 'copy') {
    const slot = cursor.slot()
    // From here on, writes to the clone copy what they change.
    db.freeze()
    follow(root, args[1].split('/').filter(Boolean)).write(slot)
  } else if (op === 'remove') {
    const kind = kindOf(cursor)!
    const last = path.at(-1)!
    if (kind.endsWith('{')) openMap(cursor, kind).remove(new Bytes(fromHex(last.slice(1))))
    else linked().remove(Number(last))
  } else throw new Error('Unknown operation ' + op)
}

const message = (error: unknown) => {
  const { name, message } = error as Error
  return (name + ' ' + message).replace(/[^\w .:’'-]/g, ' ').trim()
}
function readValue(cursor: ReadCursor): string {
  try {
    const kind = kindOf(cursor)
    const { tag } = cursor.slot()
    if (kind === '[' || kind === 'l[') {
      const list = kind === '[' ? new ReadArrayList(cursor) : new ReadLinkedArrayList(cursor)
      const items = [...list].map(readValue)
      if (list.count() !== items.length) return '!count says ' + list.count()
      // Listing and looking up take different routes through the tree.
      items.forEach((item, i) => {
        if (i % 7 === 0 && readValue(list.getCursor(i)!) !== item) items[i] = '!found only by listing'
      })
      return kind + items.join() + ']'
    }
    if (kind?.includes('#')) {
      const set =
        kind === '#{'
          ? new ReadHashSet(cursor)
          : kind === 'c#{'
            ? new ReadCountedHashSet(cursor)
            : new ReadSortedSet(cursor)
      const members = [...set].map((item) => {
        const member = item.readKeyValuePair().keyCursor
        const key = new Bytes(member.readBytes())
        const known = set instanceof ReadSortedSet ? set.contains(key) : set.getCursor(key)
        return known ? readValue(member) : '!found only by listing'
      })
      if ('count' in set && set.count() !== members.length) return '!count says ' + set.count()
      return kind + members.join() + '}'
    }
    if (kind) {
      const map =
        kind === '{'
          ? new ReadHashMap(cursor)
          : kind === 'c{'
            ? new ReadCountedHashMap(cursor)
            : new ReadSortedMap(cursor)
      const entries = [...map].map((item) => {
        const pair = item.readKeyValuePair()
        const key = pair.keyCursor.readBytes()
        const value = map.getCursor(new Bytes(key))
        return toHex(key) + '=' + (value ? readValue(value) : '!found only by listing')
      })
      if ('count' in map && map.count() !== entries.length) return '!count says ' + map.count()
      return kind + entries.join() + '}'
    }
    if (tag === Tag.NONE) return 'nil'
    if (tag === Tag.UINT) return 'u' + BigInt(cursor.readUint())
    if (tag === Tag.INT) return 'i' + BigInt(cursor.readInt())
    if (tag === Tag.FLOAT) {
      const bits = Buffer.alloc(8)
      bits.writeDoubleBE(cursor.readFloat())
      return 'f' + toHex(bits)
    }
    const { value, formatTag } = cursor.readBytesObject()
    if (formatTag) return 't' + toHex(formatTag) + ':' + toHex(value)
    return value.length > 64
      ? `h${value.length}:${createHash('sha1').update(value).digest('hex')}`
      : 'b' + toHex(value)
  } catch (error) {
    return '!' + message(error)
  }
}

const open = (file: string) => {
  const core = new CoreBufferedFile(file)
  return { core, db: new Database(core, new Hasher('SHA-1')) }
}
function run(lines: string[]) {
  let output = ''
  let { core, db } = open(lines[0].split(' ')[1])
  try {
    for (let i = 1; i < lines.length; i++) {
      const [op, arg] = lines[i].split(' ')
      if (op === 'dump')
        output = [...new ReadArrayList(db.rootCursor())].map(readValue).join('|')
      else if (op === 'compact') {
        const target = new CoreBufferedFile(arg)
        db.compact(target)
        target[Symbol.dispose]()
      } else {
        const history = new WriteArrayList(db.rootCursor())
        if (op === 'undo') {
          history.append(history.getSlot(Number(arg))!)
          continue
        }
        const end = lines.indexOf('commit', i)
        history.appendContext(history.count() ? history.getSlot(-1) : null, (root) => {
          for (const line of lines.slice(i + 1, end)) change(db, root, line)
        })
        i = end
      }
    }
  } finally {
    core[Symbol.dispose]()
  }
  return output
}

let job: string[] = []
for (const line of readFileSync(0, 'utf8').split('\n')) {
  if (line !== 'end') {
    if (line) job.push(line)
    continue
  }
  let result
  try {
    result = 'ok\t' + run(job.slice(1))
  } catch (error) {
    result = 'error\t' + message(error)
  }
  writeSync(1, job[0].split(' ')[1] + '\t' + result + '\n')
  job = []
}
