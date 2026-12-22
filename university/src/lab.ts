// Runs the real xitdb engine in memory, records what it reads and writes,
// and decodes its bytes into blocks the diagrams can draw.
import {
  CoreMemory,
  ReadCursor,
  SLOT_COUNT,
  Slot,
  SlotPointer,
  Tag,
  type Core,
  type DataReader,
  type DataWriter,
  type Database,
  type Hasher,
} from 'xitdb'

export type Access = { op: 'read' | 'write'; pos: number; len: number }

// A memory core that logs every access the engine makes while `trace` runs.
export class TracingCore implements Core {
  inner = new CoreMemory()
  log: Access[] | null = null

  trace<T>(run: () => T) {
    const accesses: Access[] = []
    this.log = accesses
    try {
      return { result: run(), accesses }
    } finally {
      this.log = null
    }
  }
  note(op: Access['op'], len: number) {
    this.log?.push({ op, pos: this.inner.position(), len })
  }
  reader(): DataReader {
    const reader = this.inner.reader()
    const read = <T>(len: number, run: () => T) => (this.note('read', len), run())
    return {
      readFully: (buffer) => read(buffer.length, () => reader.readFully(buffer)),
      readByte: () => read(1, () => reader.readByte()),
      readShort: () => read(2, () => reader.readShort()),
      readInt: () => read(4, () => reader.readInt()),
      readLong: () => read(8, () => reader.readLong()),
    }
  }
  writer(): DataWriter {
    const writer = this.inner.writer()
    const write = (len: number, run: () => void) => (this.note('write', len), run())
    return {
      write: (buffer) => write(buffer.length, () => writer.write(buffer)),
      writeByte: (v) => write(1, () => writer.writeByte(v)),
      writeShort: (v) => write(2, () => writer.writeShort(v)),
      writeLong: (v) => write(8, () => writer.writeLong(v)),
    }
  }
  length() {
    return this.inner.length()
  }
  seek(pos: number) {
    this.inner.seek(pos)
  }
  position() {
    return this.inner.position()
  }
  setLength(len: number) {
    this.inner.setLength(len)
  }
  flush() {}
  sync() {}
}

// xitdb never hashes by itself. A lesson supplies short hashes that fit on screen.
export function lessonHasher(hashOf: (key: string) => number, digestLength = 2): Hasher {
  return {
    algorithm: 'lesson',
    nodeAlgorithm: 'lesson',
    id: 0,
    digestLength,
    digest: (key) => hashBytes(hashOf(new TextDecoder().decode(key)), digestLength),
  }
}

// A 16-bit hash for keys a lesson did not plan for: 32-bit FNV-1a, folded in half.
export function shortHash(key: string) {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(key)) hash = Math.imul(hash ^ byte, 0x01000193)
  return ((hash >>> 16) ^ hash) & 0xffff
}

export function hashBytes(hash: number, length = 2) {
  return Uint8Array.from({ length }, (_, i) => (hash >>> (8 * (length - 1 - i))) & 255)
}

export type Pair = { kind: 'pair'; offset: number; hash: number; key: string; value: number }
export type Block = { kind: 'block'; offset: number; slots: (Block | Pair | null)[] }
export const blockSize = SLOT_COUNT * Slot.LENGTH

// Decode a hash map's index blocks and pairs, starting at the block at `offset`.
// Hashes must fit in a number, as lesson hashes do.
export function readHashBlocks(db: Database, offset: number): Block {
  const bytes = new Uint8Array(blockSize)
  db.core.seek(offset)
  db.core.reader().readFully(bytes)
  const slots = Array.from({ length: SLOT_COUNT }, (_, i) => {
    const slot = Slot.fromBytes(bytes.subarray(i * Slot.LENGTH, (i + 1) * Slot.LENGTH))
    if (slot.tag === Tag.INDEX) return readHashBlocks(db, Number(slot.value))
    if (slot.tag !== Tag.KV_PAIR) return null
    const { hash, keySlot, valueSlot } = db.readKvPair(slot)
    const read = (part: Slot) => new ReadCursor(new SlotPointer(null, part), db)
    const pair: Pair = {
      kind: 'pair',
      offset: Number(slot.value),
      hash: hash.reduce((n, byte) => n * 256 + byte, 0),
      key: new TextDecoder().decode(read(keySlot).readBytes()),
      value: read(valueSlot).readUint(),
    }
    return pair
  })
  return { kind: 'block', offset, slots }
}

// Every block of a map, parents before children.
export function blocksIn(root: Block): Block[] {
  return [root, ...root.slots.flatMap((cell) => (cell?.kind === 'block' ? blocksIn(cell) : []))]
}

export function pairsIn(root: Block): Pair[] {
  return blocksIn(root).flatMap((block) => block.slots.filter((cell) => cell?.kind === 'pair'))
}

// Which slot of which block each read touched, in the order the engine made them.
export function slotsRead(accesses: readonly Access[], root: Block) {
  const blocks = blocksIn(root)
  return accesses.flatMap(({ op, pos }) => {
    const block = blocks.find((b) => pos >= b.offset && pos < b.offset + blockSize)
    return op === 'read' && block ? [{ block, slot: (pos - block.offset) / Slot.LENGTH }] : []
  })
}
