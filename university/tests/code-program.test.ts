import { createHash } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { listing, playback, variableNames } from '../src/code-program.ts'
import { itemsOf, jsonOf, readDiskTree } from '../src/disk-tree.ts'
import { layoutTree } from '../src/tree-layout.ts'
import { runTypeScript } from '../src/examples/fruits.ts'
import { recordedRunner } from '../src/examples/recorded-runner.ts'

const example = (ext: string) =>
  readFileSync(new URL('../src/examples/fruits.' + ext, import.meta.url))
const runZig = recordedRunner(JSON.parse(example('zig.json').toString()))
const fruits = ['apple', 'pear', 'grape']
const food = [...fruits, 'eggs', 'rice']

test('the low-level listings expose the same operations without replay instrumentation', () => {
  for (const ext of ['ts', 'zig', 'java']) {
    const { blocks, setup } = listing(example(ext).toString())
    assert.match(setup, /history/)
    assert.doesNotMatch(setup, /\/\//)
    assert.deepEqual(
      blocks.map((block) => block.map((line) => line.step).filter(Boolean)),
      [
        [1, 2, 3, 4, 5],
        [6, 7, 8, 9, 10],
        [11, 12, 13, 14],
      ],
    )
    for (const { text } of blocks.flat()) assert.doesNotMatch(text, /stop|\/\/|output|counts/)
  }
  assert.throws(() => listing('// block\nfoo() // @2\n// end'), /Out-of-order/)
})

test('each step in Zig and TypeScript produces the same history and read results', () => {
  for (let step = 0; step <= 14; step++) {
    const history =
      step === 0 ? [] : step <= 6 ? [fruits.slice(0, step - 1)] : [fruits, food.slice(0, step - 4)]
    const zig = runZig(step)
    const ts = runTypeScript(step)
    assert.deepEqual(ts.ends, zig.ends)
    for (const { db, ends, output } of [zig, ts]) {
      assert.deepEqual(jsonOf(readDiskTree(db)), history, 'history at step ' + step)
      assert.equal(ends.length, history.length + 1)
      assert.equal(ends.at(-1), db.core.length())
      assert.deepEqual(output, step < 12 ? {} : step < 14 ? { before: 3 } : { before: 3, after: 5 })
    }
  }
})

test('jumping backwards and replaying leaves earlier snapshots independent', () => {
  for (const run of [runZig, runTypeScript]) {
    const final = run(14)
    const partial = run(2)
    assert.deepEqual(run(0).output, {})
    assert.deepEqual(run(10).ends, final.ends)
    assert.deepEqual(jsonOf(readDiskTree(partial.db)), [['apple']])
    assert.deepEqual(jsonOf(readDiskTree(final.db)), [fruits, food])
  }
})

test('the tree labels each list with the names introduced so far, including after a rewind', () => {
  for (const [ext, run] of [
    ['zig', runZig],
    ['java', recordedRunner(JSON.parse(example('java.json').toString()))],
    ['ts', runTypeScript],
  ] as const) {
    const { bindings } = listing(example(ext).toString())
    for (const step of [0, 1, 5, 6, 7, 10, 11, 12, 13, 14, 9, 6, 0]) {
      const root = readDiskTree(run(step).db)
      assert.equal(root.kind, 'list')
      const names = variableNames(root, step, bindings)
      const [first, second] = itemsOf(root)
      assert.equal(names.get(root), 'history')
      assert.equal(names.size, 1 + Number(step >= 1) + Number(step >= 7))
      if (first) assert.equal(names.get(first), step >= 11 ? 'fruits, original' : 'fruits')
      if (second) assert.equal(names.get(second), step >= 13 ? 'food, current' : 'food')
      const layout = layoutTree(root, names)
      for (const box of layout.boxes) assert.equal(box.name, names.get(box.node))
      assert.equal(layout.boxes[0].name, 'history')
      assert.equal(layoutTree(root).boxes[0].name, undefined)
    }
  }
})

test('variable names follow the declaration in the selected language', () => {
  const { bindings } = listing('// setup\nconst revisions = getRoot() // @0 root\n// end')
  const root = readDiskTree(runTypeScript(0).db)
  assert.equal(root.kind, 'list')
  assert.equal(variableNames(root, 0, bindings).get(root), 'revisions')
})

test('the native Zig recording opens at the first commit with its original byte boundaries', () => {
  const { db, ends } = runZig(5)
  assert.deepEqual(jsonOf(readDiskTree(db)), [fruits])
  assert.deepEqual(ends, [251, 605])
  assert.equal(db.core.length(), 605)
})

test('Java replays every preview, commit and read with its own file boundaries', () => {
  const runJava = recordedRunner(JSON.parse(example('java.json').toString()))
  for (let step = 0; step <= 14; step++) {
    const java = runJava(step)
    const live = runTypeScript(step)
    assert.deepEqual(jsonOf(readDiskTree(java.db)), jsonOf(readDiskTree(live.db)))
    assert.deepEqual(java.output, live.output)
    assert.deepEqual(java.ends, [256, 610, 964].slice(0, live.ends.length))
    assert.equal(java.ends.at(-1), java.db.core.length())
  }
})

test('Clojure records two whole transactions and four reads in expression order', () => {
  const run = recordedRunner(JSON.parse(example('clj.json').toString()))
  for (const step of [0, 1, 2, 3, 4, 5, 6, 1, 0]) {
    const { db, ends, output } = run(step)
    assert.deepEqual(jsonOf(readDiskTree(db)), [fruits, food].slice(0, step))
    assert.deepEqual(ends, [256, 610, 964].slice(0, step + 1))
    assert.equal(ends.at(-1), db.core.length())
    assert.deepEqual(output, step < 4 ? {} : step < 6 ? { before: 3 } : { before: 3, after: 5 })
  }
})

test('C++ records two whole transactions and four reads in statement order', () => {
  const source = example('cpp').toString()
  const { blocks, bindings } = listing(source)
  assert.deepEqual(
    blocks.map((block) => block.map((line) => line.step)),
    [[1], [2], [3, 4, 5, 6]],
  )
  const run = recordedRunner(JSON.parse(example('cpp.json').toString()))
  for (const step of [0, 1, 2, 3, 4, 5, 6, 1, 0]) {
    const { db, ends, output } = run(step)
    const root = readDiskTree(db)
    assert.deepEqual(jsonOf(root), [fruits, food].slice(0, step))
    assert.equal(ends.at(-1), db.core.length())
    assert.deepEqual(output, step < 4 ? {} : step < 6 ? { before: 3 } : { before: 3, after: 5 })
    assert.equal(root.kind, 'list')
    const names = variableNames(root, step, bindings)
    const [first, second] = itemsOf(root)
    assert.equal(names.get(root), 'db')
    if (first) assert.equal(names.get(first), step >= 3 ? 'fruits, original' : 'fruits')
    if (second) assert.equal(names.get(second), step >= 5 ? 'food, current' : 'food')
  }
})

test('Clojure playback names the database and only the vars introduced so far', () => {
  const { setup, blocks, bindings } = listing(example('clj').toString())
  assert.match(setup, /\(def db \(xdb\/xit-db :memory\)\)/)
  assert.deepEqual(
    blocks.map((block) => block.map((line) => line.step)),
    [[1], [2], [3, 4, 5, 6]],
  )
  for (const { text } of blocks.flat()) assert.doesNotMatch(text, /;;|checkpoint!/)
  const run = recordedRunner(JSON.parse(example('clj.json').toString()))
  for (const step of [6, 3, 2, 1, 0]) {
    const root = readDiskTree(run(step).db)
    assert.equal(root.kind, 'list')
    const names = variableNames(root, step, bindings)
    const [first, second] = itemsOf(root)
    assert.equal(names.get(root), 'db')
    if (first) assert.equal(names.get(first), step >= 3 ? 'fruits, original' : 'fruits')
    if (second) assert.equal(names.get(second), step >= 5 ? 'food, current' : 'food')
  }
})

test('switching languages maps a preview to its enclosing expression and preserves the exact return step', () => {
  const trail = { stops: [0, 2, 5, 8, 10, 11, 12, 13, 14], index: 3 }
  const clj = listing(example('clj').toString())
  const view = playback(clj, trail)
  assert.equal(view.step, 2)
  assert.equal(view.last, 6)
  assert.equal(view.checkpoint, 10)
  assert.equal(view.previous, 2)
  assert.equal(view.next, 5)
  for (const ext of ['ts', 'zig', 'java']) {
    const detailed = playback(listing(example(ext).toString()), trail)
    assert.equal(detailed.step, 8)
    assert.equal(detailed.last, 14)
    assert.equal(detailed.checkpoint, 8)
    assert.equal(detailed.next, 4)
  }
  for (const [step, checkpoint] of [0, 5, 10, 11, 12, 13, 14].entries()) {
    const at = playback(clj, { stops: [checkpoint], index: 0 })
    assert.deepEqual([at.step, at.checkpoint], [step, checkpoint])
  }
})

test('checked-in recordings match the example sources and contain a frame for every stop', () => {
  for (const ext of ['zig', 'java', 'clj', 'cpp']) {
    const source = example(ext)
    const recording = JSON.parse(example(ext + '.json').toString())
    assert.equal(recording.frames.length, listing(source.toString()).checkpoints.length)
    assert.equal(
      recording.sourceHash,
      createHash('sha256').update(source).digest('hex'),
      'Stale ' + ext + ' recording. Run npm run build:example.',
    )
  }
})

test('Java reads preserve every byte of the committed database', () => {
  const run = recordedRunner(JSON.parse(example('java.json').toString()))
  function image(step: number) {
    const { core } = run(step).db
    const bytes = new Uint8Array(core.length())
    core.seek(0)
    core.reader().readFully(bytes)
    return bytes
  }
  assert.deepEqual(image(6), image(5))
  for (const step of [11, 12, 13, 14]) assert.deepEqual(image(step), image(10))
})
