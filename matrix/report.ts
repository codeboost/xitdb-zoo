// The compatibility report, which is itself a xitdb database. Every run of the matrix is one
// version of it. A run starts from the report before it and writes only what is different, so
// a run that finds nothing new adds little more than its date.
//
//   { "at": text, "seconds": uint,
//     "ok": uint, "no": uint                              how many checks worked and didn’t
//     "languages": [ { "name", "version" } … ]
//     "cases": [ { "id", "group", "title", "about" } … ]
//     "results": { "hash-map Zig Java": "ok ok" … }       read, then change
//     "notes": { "hash-map Zig Java read": text … } }     why something isn’t ok
//
// A case that a language can’t write has one result, under "hash-map Clojure".
import {
  Bytes, ReadArrayList, ReadHashMap, Uint, WriteArrayList, WriteHashMap, type Database,
  type ReadCursor,
} from 'xitdb'

export type Status = 'ok' | 'no' | 'na'
export type Info = { id: string; group: string; title: string; about: string }
export type Report = {
  at: string
  seconds: number
  tally: Tally
  languages: { name: string; version: string }[]
  cases: Info[]
  results: Map<string, string>
  notes: Map<string, string>
}

const text = (cursor: ReadCursor | null) => new TextDecoder().decode(cursor!.readBytes())
const list = (map: ReadHashMap, key: string) =>
  [...new ReadArrayList(map.getCursor(key)!)].map((each) => new ReadHashMap(each))
function texts(cursor: ReadCursor) {
  const entries = new Map<string, string>()
  for (const item of new ReadHashMap(cursor)) {
    const { keyCursor, valueCursor } = item.readKeyValuePair()
    entries.set(text(keyCursor), text(valueCursor))
  }
  return entries
}

const readTally = (run: ReadHashMap): Tally => ({
  ok: run.getCursor('ok')!.readUint(),
  no: run.getCursor('no')!.readUint(),
})
// Just enough of a run to put it on a timeline.
export function readSummary(cursor: ReadCursor) {
  const run = new ReadHashMap(cursor)
  return { at: text(run.getCursor('at')), ...readTally(run) }
}

export function readReport(cursor: ReadCursor): Report {
  const run = new ReadHashMap(cursor)
  return {
    at: text(run.getCursor('at')),
    seconds: run.getCursor('seconds')!.readUint(),
    tally: readTally(run),
    languages: list(run, 'languages').map((each) => ({
      name: text(each.getCursor('name')),
      version: text(each.getCursor('version')),
    })),
    cases: list(run, 'cases').map((each) => ({
      id: text(each.getCursor('id')),
      group: text(each.getCursor('group')),
      title: text(each.getCursor('title')),
      about: text(each.getCursor('about')),
    })),
    results: texts(run.getCursor('results')!),
    notes: texts(run.getCursor('notes')!),
  }
}

function put(map: WriteHashMap, key: string, value: string) {
  map.putKey(key, new Bytes(key))
  map.put(key, new Bytes(value))
}
// Opening a part for writing copies its blocks, so both of these first look for a difference.
function putTexts(run: WriteHashMap, key: string, wanted: Map<string, string>) {
  const before = run.getCursor(key)
  if (before) {
    const now = texts(before)
    if (now.size === wanted.size && [...wanted].every(([each, value]) => now.get(each) === value)) return
  }
  run.putKey(key, new Bytes(key))
  const map = new WriteHashMap(run.putCursor(key))
  const old = texts(map.cursor)
  for (const [each, value] of wanted) if (old.get(each) !== value) put(map, each, value)
  for (const each of old.keys()) if (!wanted.has(each)) map.remove(each)
}
function putList(run: WriteHashMap, key: string, wanted: Record<string, string>[]) {
  if (run.getCursor(key)) {
    const now = list(run, key)
    const same = (fields: Record<string, string>, i: number) =>
      Object.entries(fields).every(([name, value]) => text(now[i].getCursor(name)) === value)
    if (now.length === wanted.length && wanted.every(same)) return
  }
  run.putKey(key, new Bytes(key))
  const items = new WriteArrayList(run.putCursor(key))
  for (const [i, fields] of wanted.entries()) {
    const map = new WriteHashMap(i < items.count() ? items.putCursor(i) : items.appendCursor())
    for (const [name, value] of Object.entries(fields)) {
      const old = map.getCursor(name)
      if (!old || text(old) !== value) put(map, name, value)
    }
  }
  if (items.count() > wanted.length) items.slice(wanted.length)
}

export function appendReport(db: Database, report: Report) {
  const history = new WriteArrayList(db.rootCursor())
  history.appendContext(history.count() ? history.getSlot(-1) : null, (cursor) => {
    const run = new WriteHashMap(cursor)
    put(run, 'at', report.at)
    for (const [key, n] of Object.entries({ seconds: report.seconds, ...report.tally })) {
      run.putKey(key, new Bytes(key))
      run.put(key, new Uint(n))
    }
    putList(run, 'languages', report.languages)
    putList(run, 'cases', report.cases)
    putTexts(run, 'results', report.results)
    putTexts(run, 'notes', report.notes)
  })
}

export type Outcome = { read: Status; change: Status; readNote?: string; changeNote?: string }

// What happened when one language opened a case that another had written.
export function outcome(report: Report, id: string, writer: string, reader: string): Outcome {
  const missing = report.notes.get(`${id} ${writer}`)
  if (missing) return { read: 'na', change: 'na', readNote: missing }
  const key = `${id} ${writer} ${reader}`
  const [read, change] = (report.results.get(key) ?? 'na na').split(' ') as Status[]
  return {
    read,
    change,
    readNote: report.notes.get(key + ' read'),
    changeNote: report.notes.get(key + ' change'),
  }
}

export type Tally = { ok: number; no: number }
export function tally(outcomes: Iterable<Outcome>): Tally {
  const count = { ok: 0, no: 0, na: 0 }
  for (const { read, change } of outcomes) {
    count[read]++
    count[change]++
  }
  return { ok: count.ok, no: count.no }
}
export const outcomes = (report: Report) =>
  report.cases.flatMap(({ id }) =>
    report.languages.flatMap((writer) =>
      report.languages.map((reader) => outcome(report, id, writer.name, reader.name)),
    ),
  )

// What worked in the report before this one and doesn’t any more.
export function regressions(before: Report, now: Report): string[] {
  const has = (list: { name: string }[], name: string) => list.some((each) => each.name === name)
  return now.cases
    .filter(({ id }) => before.cases.some((each) => each.id === id))
    .flatMap(({ id, title }) =>
      now.languages.flatMap(({ name: writer }) =>
        now.languages.flatMap(({ name: reader }) => {
          if (!has(before.languages, writer) || !has(before.languages, reader)) return []
          const old = outcome(before, id, writer, reader)
          const found = outcome(now, id, writer, reader)
          return (['read', 'change'] as const)
            .filter((does) => old[does] === 'ok' && found[does] !== 'ok')
            .map((does) => {
              const note = (does === 'change' && found.changeNote) || found.readNote || ''
              return `${title}: ${reader} can’t ${does} files from ${writer}. ${note}`.trim()
            })
        }),
      ),
    )
}

export type Problem = { languages: string[]; does: 'write' | 'read' | 'change'; note: string; from: string[] }

// Everything that isn’t possible with one case. The same note about several languages, or about
// files from several languages, becomes one problem.
export function problems(report: Report, id: string): Problem[] {
  const found = new Map<string, Problem>()
  const add = (language: string, does: Problem['does'], note: string | undefined, from: string) => {
    if (!note) return
    const key = [language, does, note].join('\n')
    const problem = found.get(key) ?? { languages: [language], does, note, from: [] }
    found.set(key, { ...problem, from: [...problem.from, from] })
  }
  for (const { name: writer } of report.languages) {
    const missing = report.notes.get(`${id} ${writer}`)
    if (missing) {
      // A case for one language isn’t a shortcoming of the others.
      if (!/^Only \w+ creates/.test(missing)) add(writer, 'write', missing, writer)
      continue
    }
    for (const { name: reader } of report.languages) {
      const { readNote, changeNote } = outcome(report, id, writer, reader)
      add(reader, 'read', readNote, writer)
      add(reader, 'change', changeNote, writer)
    }
  }
  const merged = new Map<string, Problem>()
  for (const problem of found.values()) {
    const from = problem.does === 'write' ? '' : problem.from.join()
    const key = [problem.does, problem.note, from].join('\n')
    const same = merged.get(key)
    if (same) same.languages.push(...problem.languages)
    else merged.set(key, problem)
  }
  return [...merged.values()]
}

const together = (names: string[]) =>
  names.length < 2 ? names.join() : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)

// “Zig and Java can’t read it in files from Clojure.”
export function headline(report: Report, id: string, { languages, does, from }: Problem) {
  const who = together(languages) + ' can’t '
  if (does === 'write') return who + 'write it.'
  const writers = report.languages.filter(({ name }) => !report.notes.has(`${id} ${name}`))
  const files =
    from.length > 1 && from.length === writers.length ? 'any file' : 'files from ' + together(from)
  return who + (does === 'read' ? `read it in ${files}.` : `change ${files} this way.`)
}
