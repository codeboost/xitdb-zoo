import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database, ReadHashMap, Uint, WriteHashMap } from 'xitdb'
import {
  TracingCore,
  blockSize,
  hashBytes,
  lessonHasher,
  readHashBlocks,
  slotsRead,
} from '../src/lab.ts'

// By default the two hashes share their two low digits, so the engine needs three levels.
function twoKeyMap(second = 0x7735) {
  const core = new TracingCore()
  const db = new Database(core, lessonHasher((key) => (key === 'fig' ? 0x1235 : second)), 1n)
  new WriteHashMap(db.rootCursor()).put('fig', new Uint(1))
  const before = core.length()
  // One transaction. A bare put on a root map commits the key and the value separately.
  db.runContext((root) => new WriteHashMap(root).put('date', new Uint(2)))
  return { core, db, grew: core.length() - before }
}

test('a traced lookup reads one slot per level, in order', () => {
  const { core, db } = twoKeyMap()
  const root = readHashBlocks(db, Number(db.rootCursor().slot().value))
  const lookup = (hash: number) => {
    const { result, accesses } = core.trace(() =>
      new ReadHashMap(db.rootCursor()).getCursor(hashBytes(hash)),
    )
    return [result?.readUint(), slotsRead(accesses, root).map(({ slot }) => slot)]
  }
  assert.deepEqual(lookup(0x1235), [1, [5, 3, 2]])
  assert.deepEqual(lookup(0x7735), [2, [5, 3, 7]])
  assert.deepEqual(lookup(0x9935), [undefined, [5, 3, 9]])
  assert.equal(core.log, null)
})

test('a collision two digits deep appends two more index blocks than a put without one', () => {
  assert.equal(twoKeyMap().grew - twoKeyMap(0x4401).grew, 2 * blockSize)
})
