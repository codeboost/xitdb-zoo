// xitdb's file cores and built-in hasher import Node's `fs` and `crypto`.
// The lessons use neither: they run on a memory core with their own hasher.
// These stand in for the Node functions so the browser bundle links.
const unavailable = (): never => {
  throw new Error('This needs Node and is not available in the browser.')
}
export const createHash = unavailable
export const accessSync = unavailable
export const closeSync = unavailable
export const fstatSync = unavailable
export const fsyncSync = unavailable
export const ftruncateSync = unavailable
export const openSync = unavailable
export const readSync = unavailable
export const writeFileSync = unavailable
export const writeSync = unavailable
