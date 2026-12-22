// The database behind the page. The animal on screen is read from it, and everything a
// visitor saves is a transaction that adds one version to its history.
import {
  Bytes,
  CoreMemory,
  Database,
  ReadArrayList,
  ReadCountedHashMap,
  ReadHashMap,
  WriteArrayList,
  WriteCountedHashMap,
  WriteHashMap,
  type Core,
  type WriteCursor,
} from 'xitdb'
import { readDiskTree, sha1Hasher, type ListNode } from '../university/src/disk-tree.ts'
import { pointOf, type AnimalName, type Blocks } from './animals.ts'
import { describe, type Changes } from './draft.ts'

export type Version = { change: string; start: number; end: number }
export type Moment = { animal: AnimalName; change: string; blocks: Blocks }

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

function replaceBlocks(moment: WriteHashMap, blocks: Blocks) {
  const cursor = moment.putCursor('blocks')
  cursor.write(null)
  const map = new WriteCountedHashMap(cursor)
  for (const [key, color] of blocks) map.put(key, new Bytes(color))
}

export function readMoment(db: Database, index: number): Moment {
  const history = new ReadArrayList(db.rootCursor())
  const moment = new ReadHashMap(history.getCursor(index)!)
  const text = (key: string) => decode(moment.getCursor(key)!.readBytes())
  const blocks: Blocks = new Map()
  for (const cursor of new ReadCountedHashMap(moment.getCursor('blocks')!)) {
    const { keyCursor, valueCursor } = cursor.readKeyValuePair()
    blocks.set(decode(keyCursor.readBytes()), decode(valueCursor.readBytes()))
  }
  return { animal: text('animal') as AnimalName, change: text('change'), blocks }
}

export function bytesOf(core: Core) {
  const bytes = new Uint8Array(core.length())
  core.seek(0)
  core.reader().readFully(bytes)
  return bytes
}

export function openBytes(bytes: Uint8Array) {
  const core = new CoreMemory()
  core.writer().write(bytes)
  return new Database(core, sha1Hasher)
}

export class LiveFile {
  readonly db: Database
  readonly versions: Version[] = []
  private history: WriteArrayList
  private moments: Moment[] = []
  private listeners = new Set<() => void>()
  private drawn: { tree: ListNode; of: number } | null = null

  constructor(core: Core = new CoreMemory()) {
    this.db = new Database(core, sha1Hasher)
    this.history = new WriteArrayList(this.db.rootCursor())
  }

  get count() {
    return this.versions.length
  }
  get size() {
    return this.db.core.length()
  }

  // Old versions never change, so each one only has to be read once.
  at(version: number) {
    return (this.moments[version] ??= readMoment(this.db, version))
  }
  // Every object in the file, as stored.
  tree() {
    if (this.drawn?.of !== this.count)
      this.drawn = { tree: readDiskTree(this.db) as ListNode, of: this.count }
    return this.drawn.tree
  }

  // Adds a version that starts out sharing everything with the version at `from`.
  private commit(from: number | null, change: string, edit?: (moment: WriteHashMap) => void) {
    const start = this.size
    const slot = from === null ? null : this.history.getSlot(from)
    this.history.appendContext(slot, (cursor: WriteCursor) => {
      if (!edit) return
      const moment = new WriteHashMap(cursor)
      moment.put('change', new Bytes(change))
      edit(moment)
    })
    this.versions.push({ change, start, end: this.size })
    for (const listener of this.listeners) listener()
  }

  // Builds an animal from the ground up, in this many versions.
  build(animal: AnimalName, blocks: Blocks, versions: number) {
    const all = [...blocks].sort((a, b) => pointOf(a[0]).z - pointOf(b[0]).z)
    for (let n = 0, i = 0; n < versions; n++) {
      const some = all.slice(i, Math.round(((n + 1) * all.length) / versions))
      this.commit(i ? this.count - 1 : null, 'Add ' + some.length + ' blocks', (moment) => {
        if (!i) moment.put('animal', new Bytes(animal))
        const map = new WriteCountedHashMap(moment.putCursor('blocks'))
        for (const [key, color] of some) map.put(key, new Bytes(color))
      })
      i += some.length
    }
  }
  swap(from: number, animal: AnimalName, blocks: Blocks) {
    this.commit(from, 'Bring in the ' + animal, (moment) => {
      moment.put('animal', new Bytes(animal))
      replaceBlocks(moment, blocks)
    })
  }
  smash(from: number, pile: Blocks) {
    this.commit(from, 'Smash the ' + this.at(from).animal, (moment) => replaceBlocks(moment, pile))
  }
  // However many blocks change, they become one version together.
  edit(from: number, changes: Changes) {
    this.commit(from, describe(this.at(from).blocks, changes), (moment) => {
      const map = new WriteCountedHashMap(moment.putCursor('blocks'))
      for (const [key, color] of changes)
        if (color === null) map.remove(key)
        else map.put(key, new Bytes(color))
    })
  }
  // Makes an old version the latest again, by pointing at it.
  restore(version: number) {
    this.commit(version, 'Go back to version ' + (version + 1))
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  snapshot = () => this.count
}
