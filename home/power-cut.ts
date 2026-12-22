// Records one transaction as the list of writes the engine makes, so that the page can
// stop after any of them and open what a power cut would have left on disk.
import { CoreMemory, type DataWriter } from 'xitdb'
import { animals, type AnimalName } from './animals.ts'
import { bytesOf, LiveFile, openBytes, readMoment } from './live-file.ts'

export type Write = { at: number; bytes: Uint8Array }

class RecordingCore extends CoreMemory {
  log: Write[] | null = null

  override writer(): DataWriter {
    const writer = super.writer()
    // Runs the write, then keeps a copy of the bytes it left behind.
    const record = (run: () => void) => {
      const at = this.position()
      run()
      const after = this.position()
      if (!this.log) return
      const bytes = new Uint8Array(after - at)
      this.seek(at)
      this.reader().readFully(bytes)
      this.seek(after)
      this.log.push({ at, bytes })
    }
    return {
      write: (buffer) => record(() => writer.write(buffer)),
      writeByte: (v) => record(() => writer.writeByte(v)),
      writeShort: (v) => record(() => writer.writeShort(v)),
      writeLong: (v) => record(() => writer.writeLong(v)),
    }
  }
}

export function recordSwap(from: AnimalName, to: AnimalName) {
  const core = new RecordingCore()
  const file = new LiveFile(core)
  file.build(from, animals[from](), 1)
  const before = bytesOf(core)
  core.log = []
  file.swap(0, to, animals[to]())
  const writes = core.log
  core.log = null
  const size = core.length()

  // The bytes on disk if only the first `count` writes made it.
  function cut(count: number) {
    const bytes = new Uint8Array(size)
    bytes.set(before)
    let length = before.length
    for (const write of writes.slice(0, count)) {
      bytes.set(write.bytes, write.at)
      length = Math.max(length, write.at + write.bytes.length)
    }
    return bytes.slice(0, length)
  }
  // Opens those bytes with xitdb and reads the latest version it finds.
  function reopen(count: number) {
    const bytes = cut(count)
    return { found: bytes.length, moment: readMoment(openBytes(bytes), -1) }
  }
  return { writes, before: before.length, size, cut, reopen }
}
