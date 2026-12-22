import assert from 'node:assert/strict'
import test from 'node:test'
import { openSession, parsePath } from '../src/disk-tree.ts'
import { draftTokens, examples, formatDraft } from '../src/json-draft.ts'

test('each example starts with an edit that can be applied immediately', () => {
  for (const { json, path, value } of examples) {
    const session = openSession()
    session.apply({ fn: 'commit', value: json })
    session.apply({ fn: 'assoc-in', path: parsePath(path), value: JSON.parse(value) })
    assert.equal(session.ends.length, 3)
  }
})

test('formatting changes only whitespace outside strings', () => {
  const draft = String.raw` {"z": [ [ ], { }, "a \"b\"  , : [] \\ " ], "1":9007199254740993, "z":-0.00e3 } `
  const formatted = String.raw`{
  "z": [
    [],
    {},
    "a \"b\"  , : [] \\ "
  ],
  "1": 9007199254740993,
  "z": -0.00e3
}`
  assert.equal(formatDraft(draft), formatted)
  assert.equal(formatDraft(formatted), formatted)
  assert.equal(formatDraft(' null '), 'null')
  assert.throws(() => formatDraft('[1,]'), SyntaxError)
})

test('draft highlighting distinguishes keys, escaped strings, numbers and literals', () => {
  const draft = '{"key" : ["true \\"3\\"", -1.5e+4, 0, true, false, null]}'
  const tokens = draftTokens(draft)
  assert.equal(tokens.map(({ text }) => text).join(''), draft)
  assert.deepEqual(
    tokens.filter(({ kind }) => kind !== 'plain'),
    [
      { text: '"key"', kind: 'key' },
      { text: '"true \\"3\\""', kind: 'string' },
      { text: '-1.5e+4', kind: 'number' },
      { text: '0', kind: 'number' },
      { text: 'true', kind: 'word' },
      { text: 'false', kind: 'word' },
      { text: 'null', kind: 'word' },
    ],
  )
})

test('highlighting keeps unfinished drafts intact, including trailing whitespace', () => {
  const partial = '{\n  "x": "unfinished 42 false'
  assert.equal(draftTokens(partial).at(-1)?.kind, 'string')
  for (const draft of ['', partial, partial + '\\', '[1, tru', ' \t \n', '{"<span>":\n\n']) {
    assert.equal(
      draftTokens(draft)
        .map(({ text }) => text)
        .join(''),
      draft,
    )
  }
})
