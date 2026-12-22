import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agentsMarkdown } from '../agents-markdown.ts'
import { animalNames, animals, ceiling, field, pointOf, rubble, type Blocks } from '../animals.ts'
import { languages } from '../content.ts'
import { apply, change, type Changes } from '../draft.ts'
import { LiveFile } from '../live-file.ts'
import { openListing } from '../open-listing.ts'
import { recordSwap } from '../power-cut.ts'

const source = (name: string) => readFileSync(new URL('../open/' + name, import.meta.url), 'utf8')
const colors = (blocks: Blocks) => [...blocks.values()].sort()
const wrote = (file: LiveFile, i: number) => file.versions[i].end - file.versions[i].start

// A repeatable stand-in for Math.random.
function seeded(seed: number) {
  return () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
}
function gecko() {
  const file = new LiveFile()
  file.build('gecko', animals.gecko(), 6)
  return file
}

test('every animal and its rubble fit the field and keep the same blocks', () => {
  for (const name of animalNames) {
    const blocks = animals[name]()
    const pile = rubble(blocks, seeded(7))
    assert.deepEqual(colors(pile), colors(blocks), name)
    for (const [key, color] of [...blocks, ...pile]) {
      const { x, y, z } = pointOf(key)
      assert.ok(x >= 0 && y >= 0 && z >= 0 && x < field && y < field && z < ceiling, key)
      // Up to 8 bytes fit in a slot, so that a block takes no more than one object.
      assert.ok(key.length <= 8 && /^#[0-9a-f]{6}$/.test(color), key + ' ' + color)
    }
    for (const key of pile.keys()) {
      const { x, y, z } = pointOf(key)
      assert.ok(!z || pile.has([x, y, z - 1].join()), 'nothing floats: ' + key)
    }
  }
})

test('building an animal ends with all of it, from the ground up', () => {
  const file = gecko()
  assert.equal(file.count, 6)
  assert.deepEqual(new Map([...file.at(5).blocks].sort()), new Map([...animals.gecko()].sort()))
  const sizes = file.versions.map((_, i) => file.at(i).blocks.size)
  assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b))
  assert.ok([...file.at(0).blocks.keys()].every((key) => pointOf(key).z <= 1))
})

test('a change leaves every earlier version alone, and going back is cheap', () => {
  const file = gecko()
  const before = file.versions.map((_, i) => new Map(file.at(i).blocks))
  file.smash(5, rubble(file.at(5).blocks, seeded(3)))
  file.restore(5)
  const [key] = file.at(6 + 1).blocks.keys()
  file.edit(7, new Map([[key, null]]))
  // Editing an old version makes a new one from it.
  file.edit(2, new Map([['0,0,9', '#112233']]))

  before.forEach((blocks, i) => assert.deepEqual(file.at(i).blocks, blocks, 'version ' + i))
  assert.deepEqual(new Map([...file.at(7).blocks].sort()), new Map([...before[5]].sort()))
  assert.equal(file.at(8).blocks.size, before[5].size - 1)
  assert.equal(file.at(9).blocks.size, before[2].size + 1)
  assert.ok(wrote(file, 7) < 400, 'going back wrote ' + wrote(file, 7))
  assert.ok(wrote(file, 8) * 5 < wrote(file, 6), 'one block costs less than all of them')
  assert.equal(file.tree().count, 10)
})

test('a draft is saved as one version, and edits that cancel out leave nothing to save', () => {
  const file = gecko()
  const stored = file.at(5).blocks
  const [[a, colorA], [b], [c]] = stored
  let changes: Changes = new Map()
  const edit = (key: string, color: string | null) =>
    void (changes = change(stored, changes, key, color))
  edit(a, null)
  edit('0,0,9', '#112233')
  edit('0,0,9', null)
  edit(a, colorA)
  edit('0,0,9', null)
  assert.equal(changes.size, 0)

  edit(a, null)
  edit(b, null)
  edit(c, '#112233')
  edit('0,0,9', '#445566')
  const shown = apply(stored, changes)
  file.edit(5, changes)
  assert.equal(file.count, 7)
  assert.equal(file.versions[6].change, 'Add 2 blocks, remove 3')
  assert.deepEqual(new Map([...file.at(6).blocks].sort()), new Map([...shown].sort()))
})

test('an animal can lose its last block', () => {
  const file = gecko()
  file.edit(5, new Map([...file.at(5).blocks.keys()].map((key) => [key, null])))
  assert.equal(file.at(6).blocks.size, 0)
})

test('a power cut after any write leaves the old animal or the new one, whole', () => {
  const swap = recordSwap('gecko', 'tortoise')
  const all = swap.writes.length
  const old = new Map([...animals.gecko()].sort())
  for (let cut = 0; cut < all; cut++) {
    const { moment } = swap.reopen(cut)
    assert.equal(moment.animal, 'gecko', 'cut ' + cut)
    assert.deepEqual(new Map([...moment.blocks].sort()), old, 'cut ' + cut)
  }
  const { moment } = swap.reopen(all)
  assert.equal(moment.animal, 'tortoise')
  assert.deepEqual(new Map([...moment.blocks].sort()), new Map([...animals.tortoise()].sort()))
  // The page says so in words.
  const last = swap.writes[all - 1]
  assert.equal(last.bytes.length, 8)
  assert.ok(last.at < 100)
  assert.ok(swap.writes.slice(0, -1).every(({ at }) => at >= swap.before || at > last.at))
})

test('every language has a program that opens the page’s file', () => {
  for (const { name, open } of languages) {
    const code = openListing(source(open))
    assert.match(code, /zoo\.db/, name)
    assert.doesNotMatch(code, /(\/\/|;;) (show|end)$/m, name)
    assert.match(code, /^\S/, name)
  }
})

test('the agent page covers every language and holds clean code', () => {
  const markdown = agentsMarkdown()
  for (const { name, repo, install } of languages) {
    assert.ok(markdown.includes(`\n## ${name}\n`), name)
    assert.ok(markdown.includes(repo) && markdown.includes(install.code), name)
  }
  assert.doesNotMatch(markdown, /\n(undefined|null)\n|\bif \(stop|(\/\/|;;) (hide|show|end|block|setup|@\d)/)
  assert.equal(markdown.match(/^```/gm)!.length % 2, 0)
})
