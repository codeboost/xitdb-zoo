// npm run matrix [-- report.db] [-- --only hash-map]
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CoreBufferedFile, Database, Hasher, ReadArrayList } from 'xitdb'
import { check } from './check.ts'
import { appendReport, outcomes, readReport, regressions, tally, type Report } from './report.ts'
import { cache, setup } from './setup.ts'

const args = process.argv.slice(2)
const flag = args.indexOf('--only')
const only = flag >= 0 ? args.splice(flag, 2)[1] : undefined
const file = args[0] ?? fileURLToPath(new URL('report.db', import.meta.url))

console.log('Getting the libraries and building the drivers…')
const drivers = await setup()
for (const { name, version } of drivers) console.log(`  ${name}: ${version}`)

const started = Date.now()
const { results, notes, cases } = await check(drivers, cache + 'files', only)
const report: Report = {
  at: new Date(started).toISOString(),
  seconds: Math.round((Date.now() - started) / 1000),
  tally: { ok: 0, no: 0 },
  languages: drivers.map(({ name, version }) => ({ name, version })),
  cases,
  results,
  notes,
}
report.tally = tally(outcomes(report))

const names = drivers.map(({ name }) => name)
console.log(`\nRead and changed (written by the row, opened by the column) in ${report.seconds} seconds`)
console.log(`${report.tally.ok} checks pass and ${report.tally.no} don’t.`)
for (const { id } of cases) {
  console.log('\n' + id)
  for (const writer of names)
    console.log(
      '  ' + writer.padEnd(11),
      results.get(`${id} ${writer}`) ??
        names.map((reader) => results.get(`${id} ${writer} ${reader}`)!.padEnd(6)).join('  '),
    )
}
const texts = new Map<string, string[]>()
for (const [key, note] of notes) texts.set(note, [...(texts.get(note) ?? []), key])
console.log()
for (const [note, keys] of texts) console.log(`${keys.length} × ${note}  (${keys[0]})`)

if (only) console.log('\nA partial run is not added to the report.')
else {
  const exists = existsSync(file)
  const core = new CoreBufferedFile(file)
  const before = exists ? core.length() : 0
  const db = new Database(core, new Hasher('SHA-1'))
  const last = before ? new ReadArrayList(db.rootCursor()).getCursor(-1) : null
  const broken = last ? regressions(readReport(last), report) : []
  appendReport(db, report)
  console.log(`\nAdded to ${file}, ${core.length() - before} bytes.`)
  core[Symbol.dispose]()
  // The report has it now, so the run after this one only fails if something else breaks.
  if (broken.length) {
    console.error(`\nThese worked in the run before:\n${broken.join('\n')}`)
    process.exitCode = 1
  }
}
