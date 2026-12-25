import {
  Bytes,
  CoreMemory,
  Database,
  Hasher,
  ReadArrayList,
  ReadHashMap,
  ReadSortedMap,
  WriteArrayList,
  WriteHashMap,
  WriteSortedMap,
} from 'xitdb'

const db = new Database(new CoreMemory(), new Hasher('SHA-1'))
const history = new WriteArrayList(db.rootCursor())
history.appendContext(null, (cursor) => {
  const zoo = new WriteHashMap(cursor)
  const animals = new WriteHashMap(zoo.putCursor('animals'))
  const names = new WriteSortedMap(zoo.putCursor('names'))
  const all: [string, string, string[]][] = [
    ['gecko', 'Gus', ['crickets', 'mango']],
    ['macaw', 'Rio', ['walnuts']],
  ]
  for (const [kind, name, foods] of all) {
    const animal = new WriteHashMap(animals.putCursor(kind))
    animal.put('name', new Bytes(name))
    const eats = new WriteArrayList(animal.putCursor('eats'))
    for (const food of foods) eats.append(new Bytes(food))
    names.put(name, new Bytes(kind))
  }
})

function read() {
  // show read
  // -1 is the latest version of the zoo
  const zoo = new ReadHashMap(history.getCursor(-1)!)
  const animals = new ReadHashMap(zoo.getCursor('animals')!)
  const gecko = new ReadHashMap(animals.getCursor('gecko')!)
  const eats = new ReadArrayList(gecko.getCursor('eats')!)
  // end
  return eats
}
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
for (const food of read()) console.log(text(food.readBytes()))

// show change
history.appendContext(history.getSlot(-1), (cursor) => {
  const zoo = new WriteHashMap(cursor)

  const animals = new WriteHashMap(zoo.putCursor('animals'))
  const rhino = new WriteHashMap(animals.putCursor('rhino'))
  rhino.put('name', new Bytes('Otis'))

  // the index: names in order, each with the animal it belongs to
  const names = new WriteSortedMap(zoo.putCursor('names'))
  names.put('Otis', new Bytes('rhino'))
})
// end

const zoo = new ReadHashMap(history.getCursor(-1)!)
for (const entry of new ReadSortedMap(zoo.getCursor('names')!)) {
  const { keyCursor, valueCursor } = entry.readKeyValuePair()
  console.log(text(keyCursor.readBytes()), text(valueCursor.readBytes()))
}
