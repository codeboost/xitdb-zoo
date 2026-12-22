import {
  Bytes,
  CoreMemory,
  Database,
  Int,
  ReadArrayList,
  ReadHashMap,
  WriteArrayList,
  WriteHashMap,
} from 'xitdb'
import { sha1Hasher } from '../disk-tree.ts'
import type { Snapshot } from '../code-program.ts'

export function runDocument(lesson: number, stop: number): Snapshot {
  // setup
  const db = new Database(new CoreMemory(), sha1Hasher, 1n)
  const history = new WriteArrayList(db.rootCursor()) // @0 root
  // end
  const ends = [db.core.length()]
  const output: Snapshot['output'] = {}
  const snapshot = { db, ends, output }
  const commit = () => ends.push(db.core.length())

  // lesson 2
  function writeDocument(stop: number) {
    // block
    history.appendContext(null, (cursor) => {
      const doc = new WriteHashMap(cursor) // @1 v1
      if (stop === 1) return
      const fruits = new WriteArrayList(doc.putCursor('fruits')) // @2 v1.fruits
      if (stop === 2) return
      fruits.append(new Bytes('apple')) // @3
      if (stop === 3) return
      fruits.append(new Bytes('pear')) // @4
      if (stop === 4) return
      fruits.append(new Bytes('grape')) // @5
      if (stop === 5) return
      const people = new WriteArrayList(doc.putCursor('people')) // @6 v1.people
      if (stop === 6) return
      const alice = new WriteHashMap(people.appendCursor()) // @7 v1.people.0
      if (stop === 7) return
      alice.put('name', new Bytes('Alice')) // @8
      if (stop === 8) return
      alice.put('age', new Int(25)) // @9
      if (stop === 9) return
      const bob = new WriteHashMap(people.appendCursor()) // @10 v1.people.1
      if (stop === 10) return
      bob.put('name', new Bytes('Bob')) // @11
      if (stop === 11) return
      bob.put('age', new Int(42)) // @12
    }) // @13
    // end
    commit()
  }
  if (lesson === 2) {
    if (stop > 0) writeDocument(stop)
    if (stop < 14) return snapshot
    // block
    const saved = new ReadHashMap(history.getCursor(-1)!) // @14 v1
    if (stop === 14) return snapshot
    const count = new ReadArrayList(saved.getCursor('people')!).count() // @15
    // end
    output.count = count
    return snapshot
  }

  if (lesson !== 5) writeDocument(13)
  if (lesson === 3) {
    if (!stop) return snapshot
    // lesson 3
    // block
    const doc = new ReadHashMap(history.getCursor(-1)!) // @1 v1
    if (stop === 1) return snapshot
    const fruits = new ReadArrayList(doc.getCursor('fruits')!) // @2 v1.fruits
    if (stop === 2) return snapshot
    const first = new TextDecoder().decode(fruits.getCursor(0)!.readBytes()) // @3
    // end
    output.first = first
    if (stop === 3) return snapshot

    // block
    const people = new ReadArrayList(doc.getCursor('people')!) // @4 v1.people
    if (stop === 4) return snapshot
    const bob = new ReadHashMap(people.getCursor(1)!) // @5 v1.people.1
    if (stop === 5) return snapshot
    const name = new TextDecoder().decode(bob.getCursor('name')!.readBytes()) // @6
    // end
    output.name = name
    return snapshot
  }

  // lesson 4
  // setup
  function ageAt(index: number) {
    const doc = new ReadHashMap(history.getCursor(index)!)
    const people = new ReadArrayList(doc.getCursor('people')!)
    const alice = new ReadHashMap(people.getCursor(0)!)
    return alice.getCursor('age')!.readInt()
  }
  // end
  function birthday(stop: number) {
    // block
    history.appendContext(history.getSlot(-1), (cursor) => {
      const doc = new WriteHashMap(cursor) // @1 v2
      if (stop === 1) return
      const people = new WriteArrayList(doc.putCursor('people')) // @2 v2.people
      if (stop === 2) return
      const alice = new WriteHashMap(people.putCursor(0)) // @3 v2.people.0
      if (stop === 3) return
      alice.put('age', new Int(26)) // @4
    }) // @5
    // end
    commit()
  }
  if (lesson === 4) {
    if (stop > 0) birthday(stop)
    if (stop <= 5) return snapshot
    // block
    const before = ageAt(0) // @6
    output.before = before // hide
    if (stop === 6) return snapshot
    const after = ageAt(-1) // @7
    // end
    output.after = after
    return snapshot
  }

  // lesson 5
  if (lesson === 5) {
    // setup
    function sizeOf(key: string) {
      const doc = new ReadHashMap(history.getCursor(-1)!)
      return new ReadArrayList(doc.getCursor(key)!).count()
    }
    // end
    // setup
    history.appendContext(null, (cursor) => {
      new WriteHashMap(cursor)
    })
    // end
    commit()
    if (!stop) return snapshot
    // block
    history.appendContext(null, (cursor) => {
      const doc = new WriteHashMap(cursor) // @1 v2
      if (stop === 1) return
      const big = new WriteArrayList(doc.putCursor('big')) // @2 v2.big
      if (stop === 2) return
      big.append(new Bytes('Paris')) // @3
      if (stop === 3) return
      big.append(new Bytes('London')) // @4
      if (stop === 4) return
      const copy = doc.putCursor('cities') // @5
      if (stop === 5) return
      copy.write(big.slot()) // @6
      if (stop === 6) return
      const cities = new WriteArrayList(copy) // @7 v2.cities
      if (stop === 7) return
      cities.append(new Bytes('Rome')) // @8
      if (stop === 8) return
      cities.append(new Bytes('Oslo')) // @9
    }) // @10
    // end
    commit()
    if (stop <= 10) return snapshot

    // block
    const original = sizeOf('big') // @11
    output.big = original // hide
    if (stop === 11) return snapshot
    const shared = sizeOf('cities') // @12
    // end
    output.cities = shared
    if (stop === 12) return snapshot
    delete output.big
    delete output.cities

    // block
    history.appendContext(null, (cursor) => {
      const doc = new WriteHashMap(cursor) // @13 v3
      if (stop === 13) return
      const big = new WriteArrayList(doc.putCursor('big')) // @14 v3.big
      if (stop === 14) return
      big.append(new Bytes('Paris')) // @15
      if (stop === 15) return
      big.append(new Bytes('London')) // @16
      if (stop === 16) return
      const copy = doc.putCursor('cities') // @17
      if (stop === 17) return
      copy.write(big.slot()) // @18
      if (stop === 18) return
      copy.freeze() // @19
      if (stop === 19) return
      const cities = new WriteArrayList(copy) // @20 v3.cities
      if (stop === 20) return
      cities.append(new Bytes('Rome')) // @21
      if (stop === 21) return
      cities.append(new Bytes('Oslo')) // @22
    }) // @23
    // end
    commit()
    if (stop <= 23) return snapshot

    // block
    const frozen = sizeOf('big') // @24
    output.big = frozen // hide
    if (stop === 24) return snapshot
    const separate = sizeOf('cities') // @25
    // end
    output.cities = separate
    return snapshot
  }

  // lesson 6
  if (lesson === 6) {
    birthday(5)
    if (!stop) return snapshot
    // block
    const saved = history.getSlot(0)! // @1 v1
    if (stop === 1) return snapshot
    const latest = ageAt(-1) // @2
    // end
    output.latest = latest
    if (stop === 2) return snapshot
    // block
    history.append(saved) // @3
    commit() // hide
    if (stop === 3) return snapshot
    const restored = ageAt(-1) // @4
    // end
    output.restored = restored
    if (stop === 4) return snapshot
    // block
    const birthdayAge = ageAt(1) // @5
    output.birthday = birthdayAge // hide
    if (stop === 5) return snapshot
    const versions = history.count() // @6
    // end
    output.versions = versions
    return snapshot
  }

  // lesson 7
  if (lesson === 7) {
    if (!stop) return snapshot
    // block
    try {
      history.appendContext(history.getSlot(-1), (cursor) => {
        const doc = new WriteHashMap(cursor)
        const people = new WriteArrayList(doc.putCursor('people'))
        const alice = new WriteHashMap(people.putCursor(0))
        alice.put('age', new Int(-1)) // @1
        if (stop === 1) return
        throw new RangeError('Invalid age') // @2
      })
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      output.status = 'rejected' // hide
    }
    // end
    if (stop === 1) commit()
    if (stop <= 2) return snapshot

    // block
    const age = ageAt(-1) // @3
    output.age = age // hide
    if (stop === 3) return snapshot
    const versions = history.count() // @4
    // end
    output.versions = versions
    if (stop === 4) return snapshot

    // block
    history.appendContext(history.getSlot(-1), (cursor) => {
      const doc = new WriteHashMap(cursor)
      const people = new WriteArrayList(doc.putCursor('people'))
      const alice = new WriteHashMap(people.putCursor(0))
      alice.put('age', new Int(26))
    }) // @5
    commit() // hide
    delete output.status // hide
    output.versions = history.count() // hide
    delete output.age // hide
    if (stop === 5) return snapshot
    const corrected = ageAt(-1) // @6
    // end
    output.age = corrected
    return snapshot
  }
  throw new Error('Unknown lesson')
}
