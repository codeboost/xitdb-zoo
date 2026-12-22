// Has every language write every case, has every language read and change those files, and
// compares what they find with what should be there.
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { cases, replay, script, type Case } from './cases.ts'
import type { Report, Status } from './report.ts'
import type { Driver } from './setup.ts'
import { difference, parse, type Value } from './values.ts'

type Result = { status: 'ok' | 'cannot' | 'error'; text: string }
type Job = { lines: string[]; done: (result: Result) => void }

// Gives a driver all of its jobs at once. If it dies, the job it was on has failed, and a new
// process takes over from the next.
async function work(driver: Driver, jobs: Job[]) {
  for (let next = 0; next < jobs.length; ) {
    const process = spawn(driver.command[0], driver.command.slice(1))
    const input = jobs
      .slice(next)
      .map(({ lines }, i) => [`job ${next + i}`, ...lines, 'end\n'].join('\n'))
      .join('')
    let output = ''
    let complaint = ''
    process.stdout.setEncoding('utf8').on('data', (chunk) => (output += chunk))
    process.stderr.setEncoding('utf8').on('data', (chunk) => (complaint += chunk))
    process.stdin.on('error', () => {}).end(input)
    const timer = setTimeout(() => process.kill('SIGKILL'), 180_000)
    const ending = await new Promise((resolve, reject) => {
      process.on('error', reject)
      process.on('close', (code, signal) => resolve(signal ?? 'exit code ' + code))
    })
    clearTimeout(timer)
    const lines = output.split('\n').slice(0, -1)
    for (const line of lines) {
      const [id, status, ...text] = line.split('\t')
      if (Number(id) !== next) throw new Error(`${driver.name} answered out of turn: ${line.slice(0, 200)}`)
      jobs[next++].done({ status: status as Result['status'], text: text.join('\t') })
    }
    if (next === jobs.length) return
    if (!lines.length && !next && !complaint.includes('panic'))
      throw new Error(`${driver.name} did not start (${ending}): ${complaint.slice(-2000)}`)
    const reason = complaint.match(/panic: (.*)/)?.[1] ?? ending
    jobs[next++].done({ status: 'error', text: `the program stopped: ${reason}` })
  }
}

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1)

// What is wrong with a dump, in words, or null if nothing is.
function problem(result: Result, expected: Value[]) {
  if (result.status !== 'ok') return `it stops with “${result.text}”.`
  const versions = result.text ? result.text.split('|') : []
  if (versions.length !== expected.length)
    return `it finds ${versions.length} versions instead of ${expected.length}.`
  for (const [i, version] of versions.entries()) {
    const found = difference(expected[i], parse(version))
    if (found) return (expected.length > 1 ? `in version ${i + 1}, ` : '') + found
  }
  return null
}

export async function check(drivers: Driver[], folder: string, only?: string) {
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const chosen = cases.filter(({ id }) => !only || id === only)
  const results: Report['results'] = new Map()
  const notes: Report['notes'] = new Map()
  const everyone = (plan: (driver: Driver) => Job[]) =>
    Promise.all(drivers.map((driver) => work(driver, plan(driver))))

  // 1. Every language writes every case.
  const file = (...names: string[]) => `${folder}/${names.join('-').replaceAll('+', 'p')}.db`
  type Written = { of: Case; writer: string; file: string; expected: Value[] }
  const written: Written[] = []
  await everyone(({ name }) =>
    chosen.map((of) => ({
      lines:
        of.only && of.only !== name
          ? []
          : script(file(of.id, name), of.create, '', of.only ? 'clojure' : ''),
      done({ status, text }) {
        if (of.only && of.only !== name) {
          results.set(`${of.id} ${name}`, 'na')
          notes.set(`${of.id} ${name}`, `Only ${of.only} creates files like this.`)
        } else if (status === 'ok')
          written.push({ of, writer: name, file: file(of.id, name), expected: replay([], of.create) })
        else {
          results.set(`${of.id} ${name}`, status === 'cannot' ? 'na' : 'no')
          notes.set(`${of.id} ${name}`, status === 'cannot' ? text : `Writing it stops with “${text}”.`)
        }
      },
    })),
  )

  // 2. Every language reads every file, and changes a copy of its own.
  type Changed = Written & { changer: string; note: string | null; cannot?: string }
  const changed: Changed[] = []
  const reads = new Map<string, string | null>()
  const pair = (of: Case, a: string, b: string) => `${of.id} ${a} ${b}`
  await everyone(({ name }) =>
    written.flatMap(({ of, writer, file: source, expected }) => {
      const copy = file(of.id, writer, name, 'changed')
      const target = file(of.id, writer, name, 'compact')
      copyFileSync(source, copy)
      return [
        {
          lines: ['open ' + source, 'dump'],
          done: (result) => reads.set(pair(of, writer, name), problem(result, expected)),
        },
        {
          lines: script(copy, of.change, target),
          done: ({ status, text }) =>
            changed.push({
              of,
              writer,
              changer: name,
              file: of.id === 'compact' ? target : copy,
              expected: replay(expected, of.change),
              note: status === 'error' ? `it stops with “${text}”.` : null,
              cannot: status === 'cannot' ? text : undefined,
            }),
        },
      ] satisfies Job[]
    }),
  )

  // 3. Every language that could read the original has to be able to read the changed file.
  await everyone(({ name }) =>
    changed
      .filter(({ of, writer, note, cannot }) => !note && !cannot && !reads.get(pair(of, writer, name)))
      .map((each) => ({
        lines: ['open ' + each.file, 'dump'],
        done(result) {
          const found = problem(result, each.expected)
          if (found && (!each.note || name === each.writer))
            each.note = `Afterwards, ${name} finds this: ${found}`
        },
      })),
  )
  for (const { of, writer, changer, note, cannot } of changed) {
    const key = pair(of, writer, changer)
    const read = reads.get(key)!
    const states: Status[] = [read ? 'no' : 'ok', cannot ? 'na' : note ? 'no' : 'ok']
    results.set(key, states.join(' '))
    if (read) notes.set(key + ' read', sentence(read))
    if (cannot ?? note) notes.set(key + ' change', cannot ?? sentence(note!))
  }
  return { results, notes, cases: chosen.map(({ id, group, title, about }) => ({ id, group, title, about })) }
}
