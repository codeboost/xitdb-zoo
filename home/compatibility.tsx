import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Download } from 'lucide-react'
import { ReadArrayList } from 'xitdb'
import {
  headline, outcome, problems, readReport, readSummary, tally, type Outcome, type Problem, type Report,
} from '../matrix/report.ts'
import { animals, type AnimalName } from './animals.ts'
import { languages } from './content.ts'
import { Footer } from './footer.tsx'
import { Header } from './header.tsx'
import { openBytes } from './live-file.ts'
import { Sculpture } from './sculpture.tsx'
import { site } from './site.ts'

const file = site('compatibility.db')
// The timeline shows this many of the newest runs.
const shown = 90
const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const moment = (at: string) =>
  day(at) + ' at ' + new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const herd = new Map(languages.map(({ name, animal }) => [name, animals[animal as AnimalName]()]))
const number = (n: number) => n.toLocaleString('en-US')

// One kind of data as a tile. The upper left half stands for reading and the lower right one
// for changing. They only show as two when they differ.
function Tile({ of: { read, change }, x = 0, y = 0 }: { of: Outcome; x?: number; y?: number }) {
  const at = `translate(${x} ${y})`
  if (read === change) return <rect className={read} transform={at} width="10" height="10" rx="1.5" />
  return (
    <g transform={at}>
      <path className={read} d="M0 1.5A1.5 1.5 0 0 1 1.5 0H9.4L0 9.4Z" />
      <path className={change} d="M10 8.5A1.5 1.5 0 0 1 8.5 10H.6L10 .6Z" />
    </g>
  )
}
const Mark = ({ of }: { of: Outcome }) => (
  <svg className="mark" viewBox="-.5 -.5 11 11" aria-hidden="true">
    <Tile of={of} />
  </svg>
)

type Pair = { writer: string; reader: string }
const score = (outcomes: Outcome[]) => {
  const { ok, no } = tally(outcomes)
  return ok + no ? `${ok} of ${ok + no} checks pass` : 'Nothing to open'
}

function Matrix({ report, pair, setPair, only, hint }: {
  report: Report
  pair: Pair
  setPair: (pair: Pair) => void
  // The one kind of data that every cell shows, and the one to point out among all.
  only: string | null
  hint: string | null
}) {
  const names = report.languages.map(({ name }) => name)
  const columns = Math.ceil(Math.sqrt(report.cases.length))
  const size = columns * 12 - 2
  const animal = (name: string) => <Sculpture portrait blocks={herd.get(name)!} motion="none" label="" />
  return (
    <table className={'zoo-matrix' + (hint && !only ? ' hinting' : '')}>
      <caption className="sr-only">
        Rows are the language that wrote a file. Columns are the language that opened it.
      </caption>
      <thead>
        <tr>
          <td>
            <span className="axis-across">Opened by</span>
            <span className="axis-down">Written by</span>
          </td>
          {names.map((name) => (
            <th key={name} scope="col" className={name === pair.reader ? 'on' : ''}>
              {animal(name)}
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {names.map((writer) => (
          <tr key={writer}>
            <th scope="row" className={writer === pair.writer ? 'on' : ''}>
              {animal(writer)}
              {writer}
            </th>
            {names.map((reader) => {
              const all = report.cases.map(({ id }) => outcome(report, id, writer, reader))
              const at = report.cases.findIndex(({ id }) => id === only)
              return (
                <td key={reader}>
                  <button
                    aria-pressed={writer === pair.writer && reader === pair.reader}
                    aria-label={`Written by ${writer}, opened by ${reader}. ${score(only ? [all[at]] : all)}.`}
                    onClick={() => setPair({ writer, reader })}
                  >
                    <svg viewBox={`-1 -1 ${size + 2} ${size + 2}`} aria-hidden="true">
                      {all.map((each, i) => {
                        const { id } = report.cases[i]
                        const [x, y] = [(i % columns) * 12, Math.floor(i / columns) * 12]
                        const grown = id === only
                        return (
                          <g
                            key={id}
                            className={only ? (grown ? 'grown' : 'gone') : id === hint ? 'lit' : ''}
                            style={{
                              transform: grown
                                ? `translate(${size * 0.14}px, ${size * 0.14}px) scale(${size * 0.072})`
                                : `translate(${x}px, ${y}px)`,
                            }}
                          >
                            <Tile of={each} />
                          </g>
                        )
                      })}
                    </svg>
                  </button>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Details({ report, pair, only, setOnly, setHint }: {
  report: Report
  pair: Pair
  only: string | null
  setOnly: (id: string | null) => void
  setHint: (id: string | null) => void
}) {
  const { writer, reader } = pair
  const groups = [...new Set(report.cases.map(({ group }) => group))]
  const of = (id: string) => outcome(report, id, writer, reader)
  return (
    <section className="pair" aria-live="polite">
      <h2>{writer === reader ? `${writer} with its own files` : `${writer} files in ${reader}`}</h2>
      <p>
        {score(report.cases.map(({ id }) => of(id)))}. Pick a kind of data to see it for every pair of
        languages.
      </p>
      {groups.map((group) => (
        <div key={group} className="kinds">
          <h3>{group}</h3>
          <ul onPointerLeave={() => setHint(null)}>
            {report.cases
              .filter((each) => each.group === group)
              .map(({ id, title, about }) => {
                const found = of(id)
                const notes = [found.readNote, found.changeNote].filter((note) => note)
                return (
                  <li key={id}>
                    <button
                      aria-pressed={id === only}
                      onPointerEnter={(event) => event.pointerType === 'mouse' && setHint(id)}
                      onFocus={() => setHint(id)}
                      onBlur={() => setHint(null)}
                      onClick={() => setOnly(id === only ? null : id)}
                    >
                      <Mark of={found} />
                      {title}
                      <span className="sr-only">
                        , reading {words[found.read]}, changing {words[found.change]}
                      </span>
                    </button>
                    {id === only && <p>{about}</p>}
                    {id === only && notes.map((note) => <p key={note}>{note}</p>)}
                  </li>
                )
              })}
          </ul>
        </div>
      ))}
    </section>
  )
}
const words = { ok: 'works', no: 'doesn’t work', na: 'could not be tried' }

function Limits({ report, show }: { report: Report; show: (id: string, problem: Problem) => void }) {
  const limited = report.cases
    .map((each) => ({ ...each, problems: problems(report, each.id) }))
    .filter(({ problems }) => problems.length)
  const fine = report.cases.length - limited.length
  return (
    <section className="known-limits">
      <div className="section-words">
        <h2>What doesn’t work everywhere</h2>
        <p>
          {fine} of {report.cases.length} kinds of data work in every combination. If you share files
          between languages, look at the rest first.
        </p>
      </div>
      <dl>
        {limited.map(({ id, title, about, problems }) => (
          <div key={id}>
            <dt>
              {title}
              <span>{about}</span>
            </dt>
            <dd>
              {problems.map((problem, i) => (
                <p key={i}>
                  <button onClick={() => show(id, problem)}>{headline(report, id, problem)}</button>{' '}
                  {problem.note}
                </p>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Runs({ runs, at, first, setAt }: {
  runs: { at: string; ok: number; no: number }[]
  at: number
  first: number
  setAt: (at: number) => void
}) {
  const worst = Math.max(1, ...runs.map(({ no }) => no))
  return (
    <div className="runs">
      <div className="timeline">
        <div className="bars" aria-hidden="true">
          {runs.map(({ no }, i) => (
            <i key={i} className={first + i === at ? 'now' : first + i > at ? 'later' : ''}>
              <b style={{ height: 10 + (no / worst) * 90 + '%' }} />
            </i>
          ))}
        </div>
        <input
          type="range"
          min={first}
          max={first + runs.length - 1}
          value={at}
          aria-label="Run on screen"
          aria-valuetext={`Run ${at + 1}, ${moment(runs[at - first].at)}, ${runs[at - first].no} checks fail`}
          style={{ '--steps': runs.length } as React.CSSProperties}
          onChange={(event) => setAt(Number(event.target.value))}
        />
      </div>
      <p>Each bar is a run, as tall as the number of checks that fail. Drag to go back in time.</p>
    </div>
  )
}

function Results({ bytes }: { bytes: Uint8Array }) {
  const history = useMemo(() => new ReadArrayList(openBytes(bytes).rootCursor()), [bytes])
  const count = history.count()
  const first = Math.max(0, count - shown)
  const runs = useMemo(
    () => Array.from({ length: count - first }, (_, i) => readSummary(history.getCursor(first + i)!)),
    [history, count, first],
  )
  const [at, setAt] = useState(count - 1)
  const report = useMemo(() => readReport(history.getCursor(at)!), [history, at])
  const [pair, setPair] = useState<Pair>({ writer: 'Zig', reader: 'Clojure' })
  const [chosen, setOnly] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  // An older run may not have the kind of data that is on screen.
  const only = report.cases.some(({ id }) => id === chosen) ? chosen : null
  const { ok, no } = report.tally

  function show(id: string, { languages, does, from }: Problem) {
    setOnly(id)
    setPair({ writer: from[0], reader: does === 'write' ? from[0] : languages[0] })
    document.getElementById('matrix')!.scrollIntoView()
  }
  return (
    <>
      <div className="results" id="matrix">
        <div className="results-map">
          <p className="showing">
            {only ? (
              <>
                <strong>{report.cases.find(({ id }) => id === only)!.title}</strong>
                <button onClick={() => setOnly(null)}>Show all {report.cases.length} kinds of data</button>
              </>
            ) : (
              <>Each square is one kind of data, {report.cases.length} for every pair of languages.</>
            )}
          </p>
          <Matrix {...{ report, pair, setPair, only, hint }} />
          <ul className="tile-legend">
            <li><Mark of={{ read: 'ok', change: 'ok' }} /> Reads and changes it</li>
            <li><Mark of={{ read: 'no', change: 'ok' }} /> Can’t read it, but changes around it are safe</li>
            <li><Mark of={{ read: 'no', change: 'no' }} /> Neither works</li>
            <li><Mark of={{ read: 'ok', change: 'na' }} /> Reads it, but has no function for the change</li>
            <li><Mark of={{ read: 'na', change: 'na' }} /> The writer can’t create it</li>
          </ul>
        </div>
        <Details {...{ report, pair, only, setOnly, setHint }} />
      </div>
      <Limits report={report} show={show} />
      <section className="last-run">
        <div className="section-words">
          <h2>The report is a xitdb file too</h2>
          <p>
            Each run of the tests adds a version to it, so every earlier result is still in there. This
            page reads it in your browser.
          </p>
          <a className="secondary" href={file} download>
            <Download /> Download the report, {Math.ceil(bytes.length / 1024)} KB
          </a>
        </div>
        <div>
          <h3>
            {count > 1 && `Run ${at + 1} of ${count}, `}
            {moment(report.at)}
          </h3>
          <p>
            {number(ok)} of {number(ok + no)} checks passed in {report.seconds} seconds.
          </p>
          {count > 1 && <Runs runs={runs} at={at} first={first} setAt={setAt} />}
          <dl className="tested">
            {report.languages.map(({ name, version }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{version}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="method">
        <h2>How we check</h2>
        <ol>
          <li>
            Every language writes the same {report.cases.length} files, using its library the way its
            README shows.
          </li>
          <li>
            Every language reads every file. It lists each collection and also looks up what it listed,
            which takes a different way through the file.
          </li>
          <li>Every language changes its own copy of every file in a new transaction.</li>
          <li>
            Every language reads all of those copies, old versions included. A change only passes if
            everyone who could read the original still finds exactly what should be there.
          </li>
        </ol>
      </section>
    </>
  )
}

function Page() {
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    // A server adds to this file, so ask whether there is a newer one.
    fetch(file, { cache: 'no-cache' })
      .then(async (response) => {
        if (!response.ok) throw new Error('The server answered ' + response.status)
        setBytes(new Uint8Array(await response.arrayBuffer()))
      })
      .catch((error: Error) => setFailure(error.message))
  }, [])
  return (
    <>
      <Header page="compatibility" />
      <main className="shell home compatibility">
        <div className="compatibility-words">
          <h1>Can they open each other’s files?</h1>
          <p>
            Almost always. Five languages wrote databases with every kind of data xitdb has, then
            opened and changed each other’s. This is what happened.
          </p>
        </div>
        {bytes ? (
          <Results bytes={bytes} />
        ) : (
          <p role="status">
            {failure ? `The report didn’t load: ${failure}. Reload the page to try again.` : 'Loading the report…'}
          </p>
        )}
      </main>
      <Footer />
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Page />)
