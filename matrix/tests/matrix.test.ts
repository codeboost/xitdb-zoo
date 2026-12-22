import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { CoreMemory, Database, Hasher, ReadArrayList } from 'xitdb'
import { cases, replay, script } from '../cases.ts'
import { appendReport, outcome, outcomes, problems, readReport, regressions, tally, type Report } from '../report.ts'
import { counted, difference, i, letters, linked, list, map, parse, print, set, sorted, sortedSet, tagged, text, u } from '../values.ts'
import { check } from '../check.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

test('every value of every case survives being printed and parsed', () => {
  for (const { id, create, change } of cases)
    for (const version of replay(replay([], create), change))
      assert.deepEqual(parse(print(version)), version, id)
})

test('case ids are unique and changes do change something', () => {
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length)
  for (const { id, create, change } of cases) {
    const before = replay([], create)
    const after = replay(before, change)
    if (id !== 'compact') assert.deepEqual(after.slice(0, before.length), before, id)
    assert.notDeepEqual(after, before, id)
  }
})

test('the model does what the operations say', () => {
  const last = (id: string) => {
    const { create, change } = cases.find((each) => each.id === id)!
    return replay(replay([], create), change).at(-1)! as { items: string[] }
  }
  const { items } = (last('linked-edit') as never as { entries: Map<string, { items: string[] }> }).entries.get('61')!
  assert.equal(items.length, 60 + 40)
  assert.deepEqual([items[0], items[35], items[36], items[60]], [i(5), text('new'), i(40), i(0)])
  assert.deepEqual(last('history').items, [i(0), i(1), i(2), i(3), i(4), text('after undo')])
  assert.match(script('a.db', cases.find(({ id }) => id === 'history')!.change, '')[1], /^undo 4$/)
})

test('a difference is found and put into words', () => {
  const said = (expected: Parameters<typeof difference>[0], actual: string) => difference(expected, parse(actual))
  assert.equal(said(sorted({ a: i(1) }), 'o{61=i1}'), null)
  // Clojure reads both kinds of integer as the same type, and C++ both kinds of map.
  assert.equal(said(counted({ a: u(1) }), 'm{61=n1}'), null)
  assert.match(said(map({ a: i(1) }), 'c{61=i1}')!, /should be a hash map, but reads as a counted/)
  assert.match(said(u(1), 'i1')!, /should be an unsigned 1, but reads as a signed 1/)
  assert.match(said(map({ a: i(1), b: i(2) }), '{61=i1}')!, /key “b” is missing/)
  assert.match(said(map({ a: i(1) }), '{61=i1,62=i1}')!, /key “b” should not be there/)
  assert.match(said(map({ a: i(1) }), '{61=i1,61=i1}')!, /there twice/)
  assert.match(said(sorted({ a: i(1), b: i(2) }), 'o{62=i2,61=i1}')!, /not in key order/)
  assert.match(said(sortedSet(['a', 'b']), 'o#{b62,b61}')!, /./)
  assert.equal(said(set(['a', 'b']), '#{b62,b61}'), null)
  assert.match(said(list([i(1), i(2)]), '[i1]')!, /should have 2 items, but has 1/)
  assert.match(said(linked([i(1)]), '[i1]')!, /linked/)
  assert.match(said(tagged('zz', 'a'), 'b61')!, /with the tag “zz”/)
  assert.match(said(letters(100), 'b' + '61'.repeat(64))!, /./)
  assert.match(said(map({ a: i(1) }), '{61=!found only by listing}')!, /looking it up/)
})

const small = (at: string, broken: boolean): Report => {
  const report: Report = {
    at,
    seconds: 3,
    tally: { ok: 0, no: 0 },
    languages: [{ name: 'Zig', version: '1' }, { name: 'C++', version: broken ? '1' : '2' }],
    cases: [{ id: 'nil', group: 'Values', title: 'Empty', about: 'Nothing' }],
    results: new Map([['nil Zig Zig', 'ok ok'], ['nil Zig C++', broken ? 'no ok' : 'ok ok'], ['nil C++', 'na']]),
    notes: new Map([['nil C++', 'It can’t.'], ...(broken ? [['nil Zig C++ read', 'Wrong.'] as const] : [])]),
  }
  report.tally = tally(outcomes(report))
  return report
}

test('a report reads back as written, and each run keeps the ones before it', () => {
  const core = new CoreMemory()
  const db = new Database(core, new Hasher('SHA-1'))
  const reports = [small('2026-01-01T00:00:00Z', true), small('2026-01-02T00:00:00Z', false)]
  reports.push({ ...reports[1], at: '2026-01-03T00:00:00Z' })
  const sizes = reports.map((report) => (appendReport(db, report), core.length()))
  const history = new ReadArrayList(db.rootCursor())
  const sort = (map: Map<string, string>) => [...map].sort()
  for (const [n, { results, notes, ...rest }] of reports.entries()) {
    const read = readReport(history.getCursor(n)!)
    assert.deepEqual({ ...read, results: sort(read.results), notes: sort(read.notes) }, { ...rest, results: sort(results), notes: sort(notes) })
  }
  assert.ok(sizes[2] - sizes[1] < 1200, 'a run without news is small')
  assert.deepEqual(reports[0].tally, { ok: 3, no: 1 })
  assert.equal(outcome(reports[0], 'nil', 'C++', 'Zig').read, 'na')
  assert.deepEqual(regressions(reports[0], reports[1]), [])
  assert.deepEqual(regressions(reports[1], reports[0]), ['Empty: C++ can’t read files from Zig. Wrong.'])
  assert.deepEqual(problems(reports[0], 'nil').map(({ languages, does }) => languages.join() + ' ' + does), ['C++ read', 'C++ write'])
})

test('the committed report covers every case and every pair of languages', () => {
  const file = new URL('../report.db', import.meta.url)
  assert.ok(existsSync(file))
  const core = new CoreMemory()
  core.writer().write(readFileSync(file))
  const report = readReport(new ReadArrayList(new Database(core, new Hasher('SHA-1')).rootCursor()).getCursor(-1)!)
  assert.deepEqual(report.cases.map(({ id }) => id), cases.map(({ id }) => id))
  for (const { id } of report.cases)
    for (const { name: writer } of report.languages)
      for (const { name: reader } of report.languages)
        assert.ok(report.results.has(`${id} ${writer}`) || report.results.has(`${id} ${writer} ${reader}`), id)
  assert.deepEqual(report.tally, tally(outcomes(report)))
})

// The TypeScript driver needs no toolchain, so the whole route can run here. The second
// language is the same driver, except that it damages what it reads.
test('the checker passes a sound driver and catches a damaged one', async () => {
  const folder = mkdtempSync(tmpdir() + '/xitdb-matrix-')
  const driver = fileURLToPath(new URL('../drivers/driver.ts', import.meta.url))
  const node = ['node', '--experimental-strip-types', '--no-warnings', driver]
  const damaged = ['bash', '-c', `${node.join(' ')} | sed 's/=i43/=i44/'`]
  try {
    const { results, notes } = await check(
      [{ name: 'Good', version: '', command: node }, { name: 'Bad', version: '', command: damaged }],
      folder + '/files',
      'integers',
    )
    assert.equal(results.get('integers Good Bad'), 'ok no')
    assert.equal(results.get('integers Good Good'), 'ok no')
    assert.match(notes.get('integers Good Good change')!, /Bad finds this: .*should be 43, but reads as 44/)
    const alone = await check([{ name: 'Good', version: '', command: node }], folder + '/files', 'integers')
    assert.equal(alone.results.get('integers Good Good'), 'ok ok')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
