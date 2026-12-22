import assert from 'node:assert/strict'
import test from 'node:test'
import { itemsOf, openSession, type Json } from '../src/disk-tree.ts'
import { printHistory, printValue, textOf } from '../src/value-text.ts'

const readme: Json = {
  foo: 'foo',
  bar: 'bar',
  fruits: ['apple', 'pear', 'grape'],
  people: [
    { name: 'Alice', age: 25 },
    { name: 'Bob', age: 42 },
  ],
}
function stored(value: Json) {
  const session = openSession()
  session.apply({ fn: 'commit', value })
  return { session, moment: itemsOf(session.tree())[0] }
}
// Typed notation is JSON with the structure names in front.
const asJson = (text: string) =>
  JSON.parse(text.replace(/^\/\/.*$/gm, '').replace(/Map(?=\{)|ArrayList(?=\[)/g, ''))

test('typed notation names each structure', () => {
  const { moment } = stored({ a: [1, 'x', true, null, 1.5] })
  assert.equal(textOf(printValue(moment, 'typed')), 'Map{"a": ArrayList[1, "x", true, null, 1.5]}')
  assert.equal(textOf(printValue(stored({}).moment, 'typed')), 'Map{}')
  assert.equal(textOf(printValue(stored([]).moment, 'typed')), 'ArrayList[]')
  assert.equal(textOf(printValue(stored('hi').moment, 'typed', 80, 'note')), '// note\n"hi"')
})

test('edn notation prints what a Clojure reader would', () => {
  const { moment } = stored({ a: [1, 'x', true, null, 1.5] })
  assert.equal(textOf(printValue(moment, 'edn')), '{"a" [1 "x" true nil 1.5]}')
  assert.equal(textOf(printValue(stored(null).moment, 'edn', 80, 'note')), '; note\nnil')
  // Entries hang under the first one, and closing brackets stay on the last line.
  const nested = stored({ k: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'] }).moment
  assert.equal(
    textOf(printValue(nested, 'edn', 16)),
    '{"k" ["aaaaaaaa"\n      "bbbbbbbb"\n      "cccccccc"]}',
  )
})

test('typed notation reads back as the document at any width', () => {
  const { moment } = stored(readme)
  for (const columns of [20, 40, 60, 80, 400]) {
    const text = textOf(printValue(moment, 'typed', columns))
    assert.deepEqual(asJson(text), readme)
    if (columns >= 40)
      for (const line of text.split('\n')) assert.ok(line.length <= columns, `${columns}: ${line}`)
  }
  assert.ok(!textOf(printValue(moment, 'typed', 400)).includes('\n'))
  for (const columns of [40, 60, 80])
    for (const line of textOf(printValue(moment, 'edn', columns)).split('\n'))
      assert.ok(line.length <= columns, `${columns}: ${line}`)
})

test('each token knows the stored object it stands for', () => {
  const { moment } = stored(readme)
  const tokens = printValue(moment, 'typed', 40).flat()
  const of = (text: string) => tokens.find((token) => token.text === text)!
  assert.equal(of('"age"').node!.kind, 'pair')
  // A number lives in its pair's value slot, so it goes with the pair.
  assert.equal(of('25').node!.kind, 'pair')
  // A short string in a list block's slot is an item of its own.
  assert.equal(of('"apple"').node!.kind, 'inline')
  assert.equal(of('Map{').node, moment)
  assert.equal(of('ArrayList[').node!.kind, 'list')
  assert.ok(tokens.every((token) => token.node || ['punct', 'space'].includes(token.kind)))
})

test('the history prints as a list with a comment above each version', () => {
  const session = openSession()
  assert.equal(
    textOf(printHistory(session.tree(), [], 'typed')),
    'ArrayList[] // the history list has no versions yet',
  )
  session.apply({ fn: 'commit', value: { n: 1 } })
  session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  const tree = session.tree()
  assert.equal(
    textOf(printHistory(tree, ['commit', 'inc'], 'typed')),
    [
      'ArrayList[',
      '  // version 1 · commit',
      '  Map{"n": 1},',
      '  // version 2 · inc',
      '  Map{"n": 2}',
      ']',
    ].join('\n'),
  )
  const edn = printHistory(tree, ['commit', 'inc'], 'edn')
  assert.equal(
    textOf(edn),
    ['[', ' ; version 1 · commit', ' {"n" 1}', ' ; version 2 · inc', ' {"n" 2}', ']'].join('\n'),
  )
  assert.deepEqual(
    edn.flat().flatMap((token) => token.version ?? []),
    [1, 2],
  )
})

test('a hash set prints as Set{…} or #{…}', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: { tags: ['a', 1, true, null] } })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'set' })
  const moment = itemsOf(session.tree()).at(-1)!
  const typed = textOf(printValue(moment, 'typed'))
  const edn = textOf(printValue(moment, 'edn'))
  // Members come in hash order, so compare them as a group.
  assert.match(typed, /^Map\{"tags": Set\{(.+)\}\}$/)
  assert.deepEqual(
    typed
      .match(/Set\{(.+)\}\}/)![1]
      .split(', ')
      .sort(),
    ['"a"', '1', 'null', 'true'],
  )
  assert.match(edn, /^\{"tags" #\{(.+)\}\}$/)
  assert.deepEqual(
    edn
      .match(/#\{(.+)\}\}/)![1]
      .split(' ')
      .sort(),
    ['"a"', '1', 'nil', 'true'],
  )
  // Each member's text belongs to the pair that stores it.
  const tokens = printValue(moment, 'typed').flat()
  assert.equal(tokens.find((token) => token.text === '"a"')!.node!.kind, 'pair')
  session.apply({ fn: 'assoc-in', path: ['tags'], value: [] })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'set' })
  const empty = itemsOf(session.tree()).at(-1)!
  assert.equal(textOf(printValue(empty, 'typed')), 'Map{"tags": Set{}}')
  assert.equal(textOf(printValue(empty, 'edn')), '{"tags" #{}}')
})

test('JSON is a standalone document at any width and keeps selectable tokens', () => {
  const value = { ...readme, 'a"b': ['line\nbreak', true, false, null, -1.5, {}, []] }
  const { moment } = stored(value)
  for (const columns of [16, 40, 80, 400]) {
    const lines = printValue(moment, 'json', columns, 'version 1 · commit')
    assert.deepEqual(JSON.parse(textOf(lines)), value)
    const tokens = lines.flat()
    assert.equal(tokens[0].node, moment)
    assert.equal(tokens.find((t) => t.text === '"age"')?.node?.kind, 'pair')
    assert.equal(tokens.find((t) => t.text === '25')?.node?.kind, 'pair')
  }
})

test('JSON history is an array of values without version comments or variable names', () => {
  const session = openSession()
  assert.equal(textOf(printHistory(session.tree(), [], 'json', 80, 'history')), '[]')
  session.apply({ fn: 'commit', value: { n: 1 } })
  session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  for (const columns of [10, 80]) {
    const lines = printHistory(session.tree(), ['commit', 'inc'], 'json', columns, 'history')
    assert.deepEqual(JSON.parse(textOf(lines)), [{ n: 1 }, { n: 2 }])
  }
})

test('JSON represents sets as arrays and preserves member ownership', () => {
  const { session } = stored({ tags: ['a', 1, true, null], empty: [] })
  for (const field of ['tags', 'empty'])
    session.apply({ fn: 'update-in', path: [field], with: 'set' })
  const lines = printValue(itemsOf(session.tree()).at(-1)!, 'json', 12)
  const { tags, empty } = JSON.parse(textOf(lines))
  assert.deepEqual(new Set(tags), new Set(['a', 1, true, null]))
  assert.deepEqual(empty, [])
  assert.equal(lines.flat().find((t) => t.text === '"a"')?.node?.kind, 'pair')
})

test('JSON keeps integer digits and follows JSON.stringify for non-finite floats', () => {
  const text = '18446744073709551615'
  assert.equal(textOf(printValue({ kind: 'inline', type: 'uint', text }, 'json')), text)
  for (const number of [Infinity, -Infinity, NaN]) {
    const node = { kind: 'inline', type: 'float', text: String(number) } as const
    assert.equal(textOf(printValue(node, 'json')), JSON.stringify(number))
  }
})
