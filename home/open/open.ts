import { CoreBufferedFile, Database, Hasher, ReadArrayList } from 'xitdb'
import { ReadCountedHashMap, ReadHashMap } from 'xitdb'

// show
using core = new CoreBufferedFile('zoo.db')
const db = new Database(core, new Hasher('SHA-1'))

// every entry in the history is a version you made
for (const version of new ReadArrayList(db.rootCursor())) {
  const moment = new ReadHashMap(version)
  const change = moment.getCursor('change')!.readBytes()
  const blocks = new ReadCountedHashMap(moment.getCursor('blocks')!)
  console.log(new TextDecoder().decode(change), blocks.count())
}
// end
