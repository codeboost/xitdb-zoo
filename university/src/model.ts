import { Database, ReadHashMap, Uint, WriteArrayList, WriteHashMap } from 'xitdb'
import {
  TracingCore,
  blocksIn,
  hashBytes,
  lessonHasher,
  pairsIn,
  readHashBlocks,
  shortHash,
  slotsRead,
} from './lab.ts'

// The diagrams describe logical values. A block can hold several values on disk.
export type Snapshot = {
  readonly version: number
  readonly profile: { readonly age: number }
  readonly scores: readonly number[]
}

export function commitAge(history: readonly Snapshot[], age: number): readonly Snapshot[] {
  const previous = history[history.length - 1]
  if (age === previous.profile.age) return history
  const next = {
    ...previous,
    version: previous.version + 1,
    profile: { ...previous.profile, age },
  }
  return [...history, next]
}

export function initialHistory() {
  return commitAge([{ version: 1, profile: { age: 25 }, scores: [82, 94, 87] }], 26)
}

export function visibleVersions(history: readonly Snapshot[], end: number) {
  return history.slice(Math.max(0, end - 3), end)
}

export function arrayPath(index: number, size: number) {
  if (!Number.isSafeInteger(size) || !Number.isSafeInteger(index) || index < 0 || index >= size)
    throw new RangeError('Choose an index inside the array.')
  // The height depends on the last index, including when reading item zero.
  const height = (size - 1).toString(16).length
  return Array.from({ length: height }, (_, level) => {
    const stride = 16 ** (height - level - 1)
    const start = Math.floor(index / stride) * stride
    const slot = (start / stride) % 16
    return {
      slot,
      start,
      end: Math.min(start + stride, size) - 1,
      bits: slot.toString(2).padStart(4, '0'),
    }
  })
}

// Short illustrative hashes supplied by the caller, as in the Zig API.
// The first two entries need a second index block. The third is direct.
export const fruits = [
  { key: 'pear', hash: 0x1235, value: 12 },
  { key: 'plum', hash: 0x6ab5, value: 8 },
  { key: 'lime', hash: 0x401d, value: 5 },
] as const
export const queries = [...fruits, { key: 'kiwi', hash: 0x2175 }] as const

// The lesson's keys keep their hand-picked hashes. Any other key gets a computed one.
const lessonHashes = new Map<string, number>(queries.map((q) => [q.key, q.hash]))
export const keyHash = (key: string) => lessonHashes.get(key) ?? shortHash(key)

// The fruits live in a real xitdb database held in memory: a history list
// whose moments are hash maps, with one commit per put.
function plantFruits() {
  const core = new TracingCore()
  // A fixed file ID keeps every block at the same offset on every run.
  const db = new Database(core, lessonHasher(keyHash), 1n)
  const history = new WriteArrayList(db.rootCursor())
  const put = (key: string, value: number) =>
    history.appendContext(history.getSlot(-1), (moment) => {
      new WriteHashMap(moment).put(key, new Uint(value))
    })
  for (const { key, value } of fruits) put(key, value)
  const latest = () => new ReadHashMap(history.getCursor(-1)!)
  // The latest moment's index blocks and pairs, decoded from the database's bytes.
  const tree = () => readHashBlocks(db, Number(latest().slot().value))
  return { core, put, latest, tree }
}

const lesson = plantFruits()
export const fruitMap = lesson.tree()

// Ask the engine for the hash, then report the slots it read on the way.
export function hashLookup(hash: number) {
  const { result, accesses } = lesson.core.trace(() => lesson.latest().getCursor(hashBytes(hash)))
  return {
    slots: slotsRead(accesses, fruitMap).map(({ slot }) => slot),
    entry: result ? fruits.find((entry) => entry.hash === hash) : undefined,
  }
}

export const maxKeys = 16

// A second copy of the fruit map that the reader can add to.
export function growingMap() {
  const { core, put, latest, tree } = plantFruits()
  let map = tree()
  // Blocks and pairs at or past this offset were written by the latest put.
  let since = core.length()
  return {
    tree: () => map,
    since: () => since,
    put(key: string, value: number) {
      if (key.length < 1 || key.length > 8) throw new RangeError('Choose a key of 1 to 8 characters.')
      if (!Number.isInteger(value) || value < 0 || value > 99)
        throw new RangeError('Choose a whole value from 0 to 99.')
      const hash = keyHash(key)
      const pairs = pairsIn(map)
      // With hashes this short, two keys can share one. xitdb would treat them as one key.
      const other = pairs.find((pair) => pair.hash === hash && pair.key !== key)?.key
      if (other !== undefined) return { status: 'clash', key, hash, other } as const
      const replaced = pairs.some((pair) => pair.key === key)
      if (!replaced && pairs.length >= maxKeys) return { status: 'full', key, hash } as const
      since = core.length()
      put(key, value)
      map = tree()
      const { accesses } = core.trace(() => latest().getCursor(key))
      const written = blocksIn(map).filter((block) => block.offset >= since).length
      return {
        status: replaced ? 'replaced' : 'added',
        key,
        hash,
        value,
        slots: slotsRead(accesses, map).map(({ slot }) => slot),
        appended: core.length() - since,
        written,
        reused: blocksIn(map).length - written,
      } as const
    },
  }
}
export type PutResult = ReturnType<ReturnType<typeof growingMap>['put']>

export const fullLeaf = Array.from('ABCDEFGHIJKLMNOP')

export function insertInFullLeaf(index: number) {
  if (!Number.isInteger(index) || index < 0 || index > fullLeaf.length)
    throw new RangeError('Choose an insertion position from 0 to 16.')
  const items = [...fullLeaf.slice(0, index), 'X', ...fullLeaf.slice(index)]
  const split = Math.floor(items.length / 2)
  const leaves = [items.slice(0, split), items.slice(split)]
  return { items, leaves, counts: leaves.map((leaf) => leaf.length) }
}

export function locateRank(counts: readonly number[], index: number) {
  if (Number.isInteger(index) && index >= 0) {
    let slot = index
    for (const [child, count] of counts.entries()) {
      if (slot < count) return { child, slot }
      slot -= count
    }
  }
  throw new RangeError('Index outside this tree.')
}

// Inserting these byte keys in ascending order produces two splits, at 17 and 25 entries.
export const keyText = (n: number) => String(n).padStart(2, '0')
export const sortedKeys = Array.from({ length: 25 }, (_, i) => keyText(2 * (i + 1)))
export const sortedLeaves = [sortedKeys.slice(0, 8), sortedKeys.slice(8, 16), sortedKeys.slice(16)]

export function sortedRank(query: number) {
  const key = keyText(query)
  let child = 0,
    skipped = 0
  while (child + 1 < sortedLeaves.length && key >= sortedLeaves[child + 1][0]) {
    skipped += sortedLeaves[child].length
    child++
  }
  const leaf = sortedLeaves[child]
  let lo = 0,
    hi = leaf.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (leaf[mid] < key) lo = mid + 1
    else hi = mid
  }
  return { key, child, skipped, local: lo, rank: skipped + lo, found: leaf[lo] === key }
}

export type Balances = Readonly<{ alice: number; bob: number }>
export const opening: Balances = { alice: 100, bob: 50 }

// Same order as ledger-api.cpp: credit the recipient first, then validate the debit.
export function transfer(before: Balances, amount: number, from: 'alice' | 'bob' = 'alice') {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new RangeError('Choose a positive whole amount.')
  const to = from === 'alice' ? 'bob' : 'alice'
  const credited = { ...before, [to]: before[to] + amount }
  const success = before[from] >= amount
  const draft = success ? { ...credited, [from]: before[from] - amount } : credited
  return { before, credited, draft, success, after: success ? draft : before }
}
