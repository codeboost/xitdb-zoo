// Edits that aren't in the database yet. A draft belongs to one version, and versions never
// change, so it still fits when the reader comes back to it later.
import type { Blocks } from './animals.ts'

// Position → the color it gets, or null for a block that goes away.
export type Changes = ReadonlyMap<string, string | null>
export type Drafts = ReadonlyMap<number, Changes>

// Adds one edit to a draft. An edit that puts things back as stored cancels out.
export function change(stored: Blocks, changes: Changes, key: string, color: string | null) {
  const next = new Map(changes)
  next.delete(key)
  if ((stored.get(key) ?? null) !== color) next.set(key, color)
  return next
}

export function apply(stored: Blocks, changes: Changes): Blocks {
  const blocks = new Map(stored)
  for (const [key, color] of changes)
    if (color === null) blocks.delete(key)
    else blocks.set(key, color)
  return blocks
}

// What a draft does, in words. A block in a new color is one removed and one added.
export function describe(stored: Blocks, changes: Changes) {
  const added = [...changes.values()].filter((color) => color !== null).length
  const removed = [...changes.keys()].filter((key) => stored.has(key)).length
  const count = (n: number) => (n === 1 ? 'a block' : n + ' blocks')
  if (!removed) return 'Add ' + count(added)
  if (!added) return 'Remove ' + count(removed)
  return `Add ${count(added)}, remove ${removed}`
}
