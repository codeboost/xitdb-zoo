import { Bytes, CoreMemory, Database, ReadArrayList, WriteArrayList } from 'xitdb'
import { sha1Hasher } from '../disk-tree.ts'

// The guards stop after the requested statement. Returning from a partial callback
// materializes its preview in this scratch database only.
export function runTypeScript(stop: number) {
  // setup
  const db = new Database(new CoreMemory(), sha1Hasher, 1n)
  const history = new WriteArrayList(db.rootCursor()) // @0 root
  // end
  const ends = [db.core.length()]
  const output: Record<string, number> = {}
  const snapshot = { db, ends, output }
  if (stop === 0) return snapshot

  // block
  history.appendContext(null, (cursor) => {
    const fruits = new WriteArrayList(cursor) // @1 v1
    if (stop === 1) return
    fruits.append(new Bytes('apple')) // @2
    if (stop === 2) return
    fruits.append(new Bytes('pear')) // @3
    if (stop === 3) return
    fruits.append(new Bytes('grape')) // @4
  }) // @5
  // end
  ends.push(db.core.length())
  if (stop <= 5) return snapshot

  // block
  const latest = history.getSlot(-1) // @6
  if (stop === 6) return snapshot
  history.appendContext(latest, (cursor) => {
    const food = new WriteArrayList(cursor) // @7 v2
    if (stop === 7) return
    food.append(new Bytes('eggs')) // @8
    if (stop === 8) return
    food.append(new Bytes('rice')) // @9
  }) // @10
  // end
  ends.push(db.core.length())
  if (stop <= 10) return snapshot

  // block
  const original = new ReadArrayList(history.getCursor(0)!) // @11 v1
  if (stop === 11) return snapshot
  const before = original.count() // @12
  output.before = before // hide
  if (stop === 12) return snapshot
  const current = new ReadArrayList(history.getCursor(-1)!) // @13 v2
  if (stop === 13) return snapshot
  const after = current.count() // @14
  output.after = after // hide
  // end
  return snapshot
}
