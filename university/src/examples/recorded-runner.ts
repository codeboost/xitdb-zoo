import { CoreMemory, Database } from 'xitdb'
import type { Snapshot } from '../code-program.ts'
import { sha1Hasher } from '../disk-tree.ts'

type Recording = {
  images: string[]
  frames: { image: number; ends: number[]; output: Snapshot['output'] }[]
}

// Open a fresh copy so jumping through history never mutates a saved checkpoint.
export function recordedRunner({ images, frames }: Recording) {
  return (step: number): Snapshot => {
    const { image, ends, output } = frames[step]
    const core = new CoreMemory()
    core.writer().write(Uint8Array.from(atob(images[image]), (c) => c.charCodeAt(0)))
    return { db: new Database(core, sha1Hasher), ends: [...ends], output: { ...output } }
  }
}
