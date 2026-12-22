import { layoutTree } from '../src/tree-layout.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonOf, readDiskTree } from '../src/disk-tree.ts'
import { runDocument } from '../src/examples/documents.ts'
import { readFileSync } from 'node:fs'
import { recordedRunner } from '../src/examples/recorded-runner.ts'
import { documentListing } from '../src/examples/document-listing.ts'
import { variableNames, lessonPath } from '../src/code-program.ts'
import { createHash } from 'node:crypto'
import { documents } from '../src/examples/document-lessons.ts'
import { printValue, textOf } from '../src/value-text.ts'

const document = {
  fruits: ['apple', 'pear', 'grape'],
  people: [
    { name: 'Alice', age: 25 },
    { name: 'Bob', age: 42 },
  ],
}
const values = (lesson: number, step: number) => jsonOf(readDiskTree(runDocument(lesson, step).db))

test('02 builds one document, including the preview before Bob gets an age', () => {
  assert.deepEqual(values(2, 0), [])
  assert.deepEqual(values(2, 11), [{ ...document, people: [document.people[0], { name: 'Bob' }] }])
  assert.deepEqual(values(2, 13), [document])
  assert.deepEqual(runDocument(2, 15).output, { count: 2 })
})

test('03 follows both paths without writing a version', () => {
  assert.deepEqual(runDocument(3, 3).output, { first: 'apple' })
  assert.deepEqual(runDocument(3, 6).output, { first: 'apple', name: 'Bob' })
  assert.deepEqual(values(3, 6), [document])
})

const birthday = { ...document, people: [{ name: 'Alice', age: 26 }, document.people[1]] }
test('04 updates Alice and shares Bob and the fruit list', () => {
  assert.deepEqual(values(4, 5), [document, birthday])
  assert.deepEqual(runDocument(4, 7).output, { before: 25, after: 26 })
})

test('05 two keys initially share a mutable list, then freeze separates them', () => {
  assert.deepEqual(runDocument(5, 12).output, { big: 4, cities: 4 })
  assert.deepEqual(runDocument(5, 25).output, { big: 2, cities: 4 })
  const all = ['Paris', 'London', 'Rome', 'Oslo']
  assert.deepEqual(values(5, 25), [
    {},
    { big: all, cities: all },
    { big: all.slice(0, 2), cities: all },
  ])
})

test('06 restoring an old slot appends a version and keeps the birthday', () => {
  assert.deepEqual(values(6, 0), [document, birthday])
  assert.deepEqual(values(6, 3), [document, birthday, document])
  assert.deepEqual(runDocument(6, 6).output, {
    latest: 26,
    restored: 25,
    birthday: 26,
    versions: 3,
  })
})

test('07 a rejected write disappears and a retry commits normally', () => {
  const size = runDocument(7, 0).db.core.length()
  assert.equal(runDocument(7, 2).db.core.length(), size)
  assert.deepEqual(values(7, 2), [document])
  assert.deepEqual(runDocument(7, 4).output, { status: 'rejected', age: 25, versions: 1 })
  assert.deepEqual(values(7, 6), [document, birthday])
  assert.deepEqual(runDocument(7, 6).output, { age: 26, versions: 2 })
})

const example = (ext: string) =>
  readFileSync(new URL('../src/examples/documents.' + ext, import.meta.url), 'utf8')
function compareRecording(ext: string) {
  const recordings = JSON.parse(example(ext + '.json'))
  for (const [i, last] of [15, 6, 7, 25, 6, 6].entries()) {
    const lesson = i + 2
    const recording = recordings[lesson]
    const run = recordedRunner(recording)
    assert.equal(recording.frames.length, last + 1)
    for (let step = 0; step <= last; step++) {
      const { db, ends, output } = run(step)
      const actual = jsonOf(readDiskTree(db))
      const context = ext + ' lesson ' + lesson + ', step ' + step
      assert.deepEqual(actual, values(lesson, step), context)
      assert.deepEqual(output, runDocument(lesson, step).output, context)
      assert.equal(ends.at(-1), db.core.length(), context)
      assert.equal(ends.length, runDocument(lesson, step).ends.length, context)
    }
  }
}

test('Java matches live playback for every document step', () => compareRecording('java'))
test('Zig matches live playback for every document step', () => compareRecording('zig'))

test('Clojure expressions reproduce each corresponding document operation', () => {
  const recordings = JSON.parse(example('clj.json'))
  const stops = [
    [0, 13, 14, 15],
    [0, 1, 2, 3, 4, 5, 6],
    [0, 5, 6, 7],
    [0, 10, 11, 12, 23, 24, 25],
    [0, 1, 2, 3, 4, 5, 6],
    [0, 2, 3, 4, 5, 6],
  ]
  for (const [i, steps] of stops.entries()) {
    const lesson = i + 2
    const run = recordedRunner(recordings[lesson])
    assert.equal(recordings[lesson].frames.length, steps.length)
    for (const [local, step] of steps.entries()) {
      const { db, ends, output } = run(local)
      const context = 'Clojure lesson ' + lesson + ', step ' + step
      assert.deepEqual(jsonOf(readDiskTree(db)), values(lesson, step), context)
      assert.deepEqual(output, runDocument(lesson, step).output, context)
      assert.equal(ends.at(-1), db.core.length(), context)
      assert.equal(ends.length, runDocument(lesson, step).ends.length, context)
    }
  }
})

test('C++ statements reproduce each corresponding document operation', () => {
  const recordings = JSON.parse(example('cpp.json'))
  const every = (last: number) => Array.from({ length: last + 1 }, (_, i) => i)
  const stops = [[0, 5, 12, 13, 14, 15], every(6), [0, 4, 5, 6, 7], every(25), every(6), every(6)]
  for (const [i, steps] of stops.entries()) {
    const lesson = i + 2
    assert.deepEqual(documentListing(example('cpp'), lesson).checkpoints, steps)
    const run = recordedRunner(recordings[lesson])
    assert.equal(recordings[lesson].frames.length, steps.length)
    for (const [local, step] of steps.entries()) {
      const { db, ends, output } = run(local)
      const context = 'C++ lesson ' + lesson + ', step ' + step
      assert.deepEqual(jsonOf(readDiskTree(db)), values(lesson, step), context)
      assert.deepEqual(output, runDocument(lesson, step).output, context)
      assert.equal(ends.at(-1), db.core.length(), context)
      assert.equal(ends.length, runDocument(lesson, step).ends.length, context)
    }
  }
})

test('nested names, read routes and shared objects follow real disk pointers', () => {
  const { bindings } = documentListing(example('ts'), 3)
  const root = readDiskTree(runDocument(3, 6).db)
  assert.equal(root.kind, 'list')
  const names = variableNames(root, 6, bindings)
  const path = lessonPath(root, 'v1.people.1.name')
  assert.deepEqual(path.map((node) => names.get(node)).filter(Boolean), [
    'history',
    'doc',
    'people',
    'bob',
  ])
  assert.deepEqual(
    path.filter((node) => node.kind === 'pair').map((pair) => pair.key.text),
    ['people', 'name'],
  )
  const changed = readDiskTree(runDocument(4, 5).db)
  assert.equal(changed.kind, 'list')
  const at = (route: string) => lessonPath(changed, route).at(-1)
  assert.equal(at('v1.people.1'), at('v2.people.1'))
  assert.equal(at('v1.fruits'), at('v2.fruits'))
  assert.notEqual(at('v1.people.0'), at('v2.people.0'))
})

test('every listing resolve the teaching steps, labels and highlighted paths', () => {
  for (const ext of ['ts', 'java', 'zig', 'clj', 'cpp']) {
    const source = example(ext)
    const recordings = ext === 'ts' ? null : JSON.parse(example(ext + '.json'))
    if (recordings)
      assert.equal(recordings.sourceHash, createHash('sha256').update(source).digest('hex'))
    for (const [i, lesson] of documents.entries()) {
      const id = i + 2
      const { setup, blocks, checkpoints, bindings } = documentListing(source, id)
      assert.match(setup, /history|xit-db|Store::memory/)
      assert.equal(blocks.length, lesson.sections.length)
      assert.equal(checkpoints.at(-1), lesson.steps.length - 1)
      if (recordings) assert.equal(checkpoints.length, recordings[id].frames.length)
      for (const block of blocks) {
        assert.ok(block.some((line) => line.step))
        for (const line of block)
          assert.doesNotMatch(line.text, /stop|report\(|show\(|capture!|commit\(|output\.|\/\/ @|;; @/)
      }
      const run = recordings
        ? recordedRunner(recordings[id])
        : (step: number) => runDocument(id, step)
      for (const [step, checkpoint] of checkpoints.entries()) {
        const root = readDiskTree(run(step).db)
        assert.equal(root.kind, 'list')
        assert.ok(root.count <= lesson.versions.length)
        const names = variableNames(root, step, bindings)
        assert.ok(names.has(root))
        const { path, version } = lesson.steps[checkpoint]
        if (path) assert.ok(lessonPath(root, path).length)
        if (version) assert.ok(version <= root.count)
      }
    }
  }
})

test('EDN keeps the keyword keys used in the Clojure code', () => {
  const run = recordedRunner(JSON.parse(example('clj.json'))[2])
  const text = printValue(readDiskTree(run(1).db), 'edn')
    .flat()
    .map((token) => token.text)
    .join('')
  assert.match(text, /:people/)
  assert.match(text, /:age 25/)
})

test('JSON uses string keys for the Clojure keyword keys', () => {
  const run = recordedRunner(JSON.parse(example('clj.json'))[2])
  const root = readDiskTree(run(1).db)
  assert.deepEqual(JSON.parse(textOf(printValue(root, 'json'))), jsonOf(root))
})

test('setup includes the starting document for direct lesson links', () => {
  for (const ext of ['ts', 'java', 'zig', 'clj', 'cpp']) {
    const source = example(ext)
    for (const id of [3, 4, 6, 7]) {
      const setup = documentListing(source, id).setup
      assert.match(setup, /Alice/)
      assert.match(setup, /Bob/)
      assert.doesNotMatch(setup, /stop|capture!|commit\(|@\d/)
      if (id === 6) assert.match(setup, /26|update.in/)
    }
  }
})

test('06 restored and original pointers have distinct source slots for path highlighting', () => {
  const root = readDiskTree(runDocument(6, 4).db)
  assert.equal(root.kind, 'list')
  const { boxes, edges } = layoutTree(root)
  const target = lessonPath(root, 'v3').at(-1)
  assert.deepEqual(
    edges.filter((edge) => boxes[edge.to].node === target).map((edge) => edge.field),
    [0, 2],
  )
})
