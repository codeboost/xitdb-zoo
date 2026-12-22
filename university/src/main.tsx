import { PopupMenu } from './popup-menu'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CodeXml,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
} from 'lucide-react'
import { RankDiagram, RankDetails, rankCaptions } from './sorted-map'
import { TransactionDiagram, TransactionDetails, transactionCaptions } from './transactions'
import { HashDiagram, HashDetails, hashCaptions, KeyPicker } from './hash-map'
import { ListDiagram, ListDetails, listCaptions } from './linked-list'
import { Sharing, Radix } from './diagrams'
import { Visualizer } from './visualizer'
import { arrayPath, commitAge, initialHistory, visibleVersions } from './model.ts'

// Only the code viewer needs the recorded databases.
const CodePage = lazy(() => import('./code-page'))

const chapters = [
  {
    id: 'sharing',
    initial: 26,
    max: 99,
    input: 'New age',
    field: 'profile.age',
    lines: '#L1034-L1060',
    example: '#cloning-and-undoing',
    reading: 'Persistent vectors, part 1',
    url: 'https://hypirion.com/musings/understanding-persistent-vector-pt-1',
    title: 'Structural sharing',
    description:
      'Each commit creates a new version of the database. Only the path to the changed value is copied. Everything else is shared.',
  },
  {
    id: 'array',
    initial: 683,
    max: 4095,
    input: 'Index to look up',
    field: 'index',
    lines: '#L1935-L1983',
    example: '#types',
    reading: 'Persistent vectors, part 2',
    url: 'https://hypirion.com/musings/understanding-persistent-vector-pt-2',
    title: 'Array lookups',
    description:
      'An ArrayList stores values in a radix tree. Each group of four bits in the index tells xitdb which of 16 slots to follow next.',
  },
  {
    id: 'hash',
    legend: ['Other', 'Route', 'Result'],
    captions: hashCaptions,
    Diagram: HashDiagram,
    Details: HashDetails,
    title: 'Hash maps',
    initial: 0,
    description:
      'A hash tells xitdb where to find a key. Choose a fruit to trace its route through the map, four bits at a time.',
    lines: '#L1678-L1806',
    example: '#hashing',
    reading: 'Hash array mapped tries',
    url: 'https://en.wikipedia.org/wiki/Hash_array_mapped_trie',
  },
  {
    id: 'linked',
    legend: ['Original', 'Copied', 'Inserted'],
    captions: listCaptions,
    Diagram: ListDiagram,
    Details: ListDetails,
    title: 'Linked array lists',
    initial: 10,
    max: 16,
    input: 'Insertion index',
    field: 'insert X at',
    description:
      'A LinkedArrayList groups values into leaves. Insert X into a full leaf and watch the B-tree split it into two.',
    lines: '#L2163-L2221',
    example: '#types',
    reading: 'B-trees',
    url: 'https://opendatastructures.org/ods-java/14_2_B_Trees.html',
  },
  {
    id: 'sorted',
    title: 'Sorted maps',
    initial: 28,
    max: 52,
    input: 'Search key',
    field: 'rank key',
    description:
      'A SortedMap keeps keys in order. Choose a key to count how many come before it, even when the key is missing.',
    legend: ['Other', 'Smaller', 'Search'],
    captions: rankCaptions,
    Diagram: RankDiagram,
    Details: RankDetails,
    lines: '#L2773-L2846',
    example: '#sorting-and-paginating',
    reading: 'Order statistic trees',
    url: 'https://en.wikipedia.org/wiki/Order_statistic_tree',
  },
  {
    id: 'transactions',
    title: 'Transactions',
    initial: 30,
    max: 150,
    input: 'Transfer amount',
    field: 'transfer $',
    description:
      'Send money from Alice to Bob. Watch the two balances change together, or try sending more than Alice has to trigger a rollback.',
    legend: ['Previous', 'Published', 'Draft'],
    captions: transactionCaptions,
    Diagram: TransactionDiagram,
    Details: TransactionDetails,
    lines: '#L970-L996',
    example: '#example',
    reading: 'Atomicity',
    url: 'https://en.wikipedia.org/wiki/Atomicity_(database_systems)',
  },
] as const
const repo = 'https://github.com/xit-vcs/xitdb'
const source = repo + '/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig'

function Header({ chapter }: { chapter: number }) {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark'
    } catch {
      return false
    }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {
      /* Storage is optional for offline reading. */
    }
  }, [dark])
  return (
    <header>
      <div className={'shell bar' + (chapter < 0 ? ' wide' : '')}>
        <div className="brand">
          {/* A saved copy of University has no home page next to it. */}
          <a href={location.protocol === 'file:' ? '#sharing' : '../'}>
            <img width="31" height="33" src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
            xitdb
          </a>
          <a href="#sharing" onClick={() => window.scrollTo(0, 0)}>
            <span>University</span>
          </a>
        </div>
        <nav>
          <a
            className="tool"
            href="#code"
            aria-label="Code viewer"
            aria-current={chapter === -2 ? 'page' : undefined}
          >
            <CodeXml />
            <span>Code viewer</span>
          </a>
          <a
            className="tool"
            href="#visualizer"
            aria-label="Tree visualizer"
            aria-current={chapter === -1 ? 'page' : undefined}
          >
            <Network size={19} />
            <span>Tree visualizer</span>
          </a>
          <PopupMenu
            className="chapters"
            label="Chapters"
            align="end"
            value={chapter}
            items={chapters.map(({ id, title }, i) => ({
              value: i,
              prefix: '0' + (i + 1),
              label: title,
              href: '#' + id,
            }))}
            onSelect={() => window.scrollTo(0, 0)}
          >
            <List size={19} /> Chapters
          </PopupMenu>
          <a
            className="github"
            href={repo}
            target="_blank"
            rel="noreferrer"
            aria-label="xitdb on GitHub"
          >
            <svg viewBox="0 0 24 24" width="21" fill="currentColor" aria-hidden="true">
              <path d="M12 .7a11.5 11.5 0 0 0-3.63 22.41c.58.11.79-.25.79-.56v-2.14c-3.21.7-3.89-1.36-3.89-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.11-.75.41-1.26.74-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.3 1.19-3.11-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05a4.49 4.49 0 0 1 1.19 3.11c0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.16c0 .31.21.68.8.56A11.5 11.5 0 0 0 12 .7Z" />
            </svg>
          </a>
          <button
            className="theme"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </div>
    </header>
  )
}

function DepthDemo() {
  const [size, setSize] = useState(4096)
  const height = arrayPath(0, size).length
  return (
    <figure className="depth">
      <figcaption>How tall is the tree?</figcaption>
      <div>
        {[16, 17, 256, 257, 4096, 4097, 1000000].map((n) => (
          <button key={n} aria-pressed={n === size} onClick={() => setSize(n)}>
            {n.toLocaleString('en-US')}
          </button>
        ))}
      </div>
      <div className="levels" aria-live="polite">
        {Array.from({ length: 5 }, (_, i) => (
          <i key={i} className={i < height ? 'on' : ''} />
        ))}
        <span>
          {size.toLocaleString('en-US')} entries · {height} {height === 1 ? 'level' : 'levels'}
        </span>
      </div>
    </figure>
  )
}

function NumberEntry({
  value,
  min,
  max,
  label,
  commit,
}: {
  value: number
  min: number
  max: number
  label: string
  commit: (n: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  function submit() {
    const n = Math.min(max, Math.max(min, Number(draft)))
    const next = draft === '' ? value : n
    setDraft(String(next))
    if (next !== value) commit(next)
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      value={draft}
      aria-label={label}
      maxLength={String(max).length}
      onChange={(event) => {
        if (/^\d*$/.test(event.target.value)) setDraft(event.target.value)
      }}
      onFocus={(event) => event.target.select()}
      onBlur={submit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') setDraft(String(value))
      }}
      style={{ width: String(max).length + 'ch' }}
    />
  )
}

function Lesson({ chapter }: { chapter: number }) {
  const topic = chapters[chapter]
  const { id, title, description } = topic
  const [index, setIndex] = useState<number>(topic.initial)
  const [history, setHistory] = useState(initialHistory)
  const [viewEnd, setViewEnd] = useState<number | null>(null)
  const end = viewEnd ?? history.length
  const versions = visibleVersions(history, end)
  const previous = history[end - 2]
  const value = id === 'sharing' ? history[end - 1].profile.age : index
  const [step, setStep] = useState(3)
  const [playing, setPlaying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [note, setNote] = useState('')
  const [resetCount, setResetCount] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const path = arrayPath(index, 4096)
  const min = id === 'transactions' ? 1 : 0
  const legend =
    'legend' in topic
      ? topic.legend
      : id === 'sharing'
        ? ['Previous', 'Shared', step === 1 ? 'Editing' : 'New']
        : ['Unvisited', 'Followed', 'Selected']
  const captions =
    'captions' in topic
      ? topic.captions(value)
      : id === 'array'
        ? [
            'Split the index into three groups of four bits.',
            ...path.map(({ slot, start, end, bits }) =>
              start === end
                ? bits + ' selects slot ' + slot + '. You’ve reached index ' + start + '.'
                : bits + ' selects slot ' + slot + ', covering indices ' + start + '–' + end + '.',
            ),
          ]
        : [
            'Version ' + previous.version + ' holds age ' + previous.profile.age + ' and three scores.',
            'Follow the path from the root to the age field.',
            'Copy the path and set the new age to ' + value + '.',
            versions.length === 2
              ? 'Both versions point to the same scores.'
              : 'All three versions point to the same scores.',
          ]
  function seek(next: number) {
    setPlaying(false)
    setNote('')
    setStep(next)
  }
  function change(next: number) {
    if (id !== 'sharing') setIndex(next)
    else setHistory((current) => commitAge(current, next))
    seek(3)
  }
  function browse(next: number) {
    setViewEnd(next === history.length ? null : next)
    seek(3)
  }
  function play() {
    setNote('')
    if (step === 3) setStep(0)
    setPlaying(!playing)
  }
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      setStep(step + 1)
      if (step === 2) setPlaying(false)
    }, 2150)
    return () => clearTimeout(timer)
  }, [playing, step])
  useEffect(() => {
    document.title = title + ' · xitdb University'
    window.scrollTo(0, 0)
  }, [title])
  useEffect(() => {
    if (!expanded) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
      if (e.key === 'Tab') {
        const controls = panel.current!.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),[tabindex="0"]',
        )
        const first = controls[0],
          last = controls[controls.length - 1]
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        }
      }
    }
    document.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', esc)
      document.body.style.overflow = ''
    }
  }, [expanded])

  const playButton = (
    <button className="primary" onClick={play}>
      {playing ? <Pause /> : <Play />}
      {playing ? 'Pause' : step === 0 || step === 3 ? 'Play animation' : 'Resume'}
    </button>
  )
  const reset = (
    <button
      className="reset"
      onClick={() => {
        if (id !== 'sharing') {
          setIndex(topic.initial)
          setResetCount((n) => n + 1)
          seek(0)
        } else {
          setHistory(initialHistory())
          setViewEnd(null)
          seek(3)
        }
      }}
    >
      <RotateCcw size={17} />
      Reset
    </button>
  )

  return (
    <main className="shell">
      <section className="lesson">
        <div className="intro">
          <div className="eyebrow">
            <i />
            Chapter 0{chapter + 1} <span>/ 0{chapters.length}</span>
          </div>
          <h1 className={id === 'transactions' ? 'single-word' : undefined}>
            {title.includes(' ') ? (
              <>
                {title.split(' ')[0]}
                <br /> {title.slice(title.indexOf(' ') + 1)}
              </>
            ) : (
              title
            )}
            <em>.</em>
          </h1>
          <p>{description}</p>
          <div className="edit">
            {topic.id === 'hash' ? (
              <KeyPicker value={value} change={change} />
            ) : viewEnd !== null ? (
              <button className="back-latest" onClick={() => browse(history.length)}>
                Edit latest version ({history.length}) <ArrowRight />
              </button>
            ) : (
              <>
                <code>{topic.field}</code>
                {id === 'sharing' && (
                  <>
                    <span>{previous.profile.age}</span>
                    <ArrowRight size={17} />
                  </>
                )}
                <div className="counter">
                  <button
                    aria-label="Decrease value"
                    disabled={value <= min}
                    onClick={() => change(value - 1)}
                  >
                    <Minus size={15} />
                  </button>
                  <NumberEntry
                    key={value}
                    value={value}
                    min={min}
                    max={topic.max}
                    label={topic.input}
                    commit={change}
                  />
                  <button
                    aria-label="Increase value"
                    disabled={value >= topic.max}
                    onClick={() => change(value + 1)}
                  >
                    <Plus size={15} />
                  </button>
                </div>
                {id !== 'sharing' && (
                  <input
                    aria-label={
                      id === 'array'
                        ? 'Array index'
                        : id === 'linked'
                          ? 'Insertion position'
                          : topic.input + ' slider'
                    }
                    type="range"
                    min={min}
                    max={topic.max}
                    value={value}
                    onChange={(e) => change(+e.target.value)}
                  />
                )}
              </>
            )}
          </div>
          <div className="actions">
            {playButton}
            {reset}
          </div>
        </div>
        <div className="stage-space">
          <div
            ref={panel}
            className={'panel' + (expanded ? ' expanded' : '')}
            role={expanded ? 'dialog' : 'region'}
            aria-label={title + ' interactive diagram'}
            aria-modal={expanded || undefined}
          >
            <div className="panel-top">
              <div className="legend">
                {legend.map((label) => (
                  <span key={label}>
                    <i />
                    {label}
                  </span>
                ))}
              </div>
              <button
                className="box"
                title={expanded ? 'Exit expanded view' : 'Expand diagram'}
                aria-label={expanded ? 'Exit expanded view' : 'Expand diagram'}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <Minimize /> : <Maximize />}
              </button>
            </div>
            <div className="scene">
              {'Diagram' in topic ? (
                <topic.Diagram index={value} step={step} change={change} />
              ) : id === 'array' ? (
                <Radix path={path} step={step} index={value} onSelect={change} />
              ) : (
                <Sharing
                  step={step}
                  versions={versions}
                  inspect={(msg) => {
                    setPlaying(false)
                    setNote(msg === note ? '' : msg)
                  }}
                  note={note}
                />
              )}
            </div>
            {id === 'sharing' && history.length > 3 && (
              <div className="history" role="group" aria-label="Snapshot history">
                <button
                  aria-label="Earlier versions"
                  disabled={end === 3}
                  onClick={() => browse(end - 1)}
                >
                  <ChevronLeft />
                </button>
                <span aria-live="polite">
                  Versions {versions[0].version}–{end} of {history.length}
                </span>
                <button
                  aria-label="Later versions"
                  disabled={end === history.length}
                  onClick={() => browse(end + 1)}
                >
                  <ChevronRight />
                </button>
                {viewEnd !== null && (
                  <button className="latest" onClick={() => browse(history.length)}>
                    Latest
                  </button>
                )}
              </div>
            )}
            {expanded && id === 'hash' && <KeyPicker value={value} change={change} />}
            {expanded && 'max' in topic && id !== 'sharing' && (
              <label className="expanded-index">
                {topic.field} {value}
                <input
                  type="range"
                  min={min}
                  max={topic.max}
                  value={value}
                  onChange={(e) => change(+e.target.value)}
                />
              </label>
            )}
            {expanded && (
              <div className="actions">
                {playButton}
                {reset}
              </div>
            )}
            <div className="steps">
              <button className="box" aria-label="Previous step" onClick={() => seek((step + 3) % 4)}>
                <ChevronLeft />
              </button>
              <div className="caption">
                <div className="ticks">
                  {captions.map((_, i) => (
                    <button
                      key={i}
                      aria-label={'Step ' + (i + 1)}
                      aria-current={step === i ? 'step' : undefined}
                      onClick={() => seek(i)}
                    />
                  ))}
                </div>
                <span aria-live="polite">
                  <span key={note || step}>{note || captions[step]}</span>
                </span>
              </div>
              <button className="box" aria-label="Next step" onClick={() => seek((step + 1) % 4)}>
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
      </section>
      <div className="rail">
        <a
          href="#details"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('details')?.scrollIntoView()
          }}
          className="jump"
        >
          <ArrowDown />
          Under the hood
        </a>
        <div className="neighbors">
          {chapter > 0 && (
            <a
              href={'#' + chapters[chapter - 1].id}
              aria-label={'Previous chapter · ' + chapters[chapter - 1].title}
            >
              <ArrowLeft />
              <small>Previous</small>
              {chapters[chapter - 1].title}
            </a>
          )}
          {chapter < chapters.length - 1 && (
            <a
              href={'#' + chapters[chapter + 1].id}
              aria-label={'Next chapter · ' + chapters[chapter + 1].title}
            >
              <small>Next</small>
              {chapters[chapter + 1].title}
              <ArrowRight />
            </a>
          )}
        </div>
      </div>
      <article id="details">
        {'Details' in topic ? (
          <topic.Details key={resetCount} index={value} change={change} />
        ) : id === 'array' ? (
          <>
            <h2>Four bits at a time</h2>
            <p>
              Imagine an array of 4,096 entries. A block holds 16 slots, so three levels cover the whole
              array (16 × 16 × 16). The index is a set of directions through those levels.
            </p>
            <p>
              For index <b>{value}</b>, the 12 bits are <code>{path.map((p) => p.bits).join(' ')}</code>
              . Starting at the root, visit slot {path[0].slot}, then slot {path[1].slot} in the next
              block, then slot {path[2].slot} in the leaf. The first two slots point to blocks. The last
              holds the entry.
            </p>
            <p>
              Each level narrows the search by a factor of 16. A lookup takes <b>O(log₁₆ n)</b> slot
              reads for n entries. Adding a 4,097th entry needs one more level, even for a lookup of
              index zero.
            </p>
            <DepthDemo key={resetCount} />
            <p>
              In the diagram above, move the index slider past 255. Watch which part of the path
              changes. You can also select a slot in any row to change those four bits.
            </p>
          </>
        ) : (
          <>
            <h2>What gets copied?</h2>
            <p>
              A version in xitdb is called a <em>moment</em>. An application can keep its moments in a
              history list. Each new transaction can start with a reference to the previous moment.
            </p>
            <p>
              Changing <code>profile.age</code> from {previous.profile.age} to {value} creates a new
              root and profile for version {end}. Version {previous.version} keeps its original age.
              Both roots point to the same scores. Select a block to see what it represents.
            </p>
            <p>
              The diagram shows logical values. On disk, a block contains multiple slots, and a small
              integer can live directly in one slot. The work to copy a path of depth <b>d</b> grows as{' '}
              <b>O(d)</b> for fixed-size blocks. Copying all <b>n</b> values would take <b>O(n)</b>.
            </p>
            <p>
              Old moments remain readable as the file grows. Compaction can reclaim space by writing the
              latest moment and everything reachable from it into a fresh file.
            </p>
          </>
        )}
        <div className="links">
          <a href={source + topic.lines} target="_blank" rel="noreferrer">
            Read the Zig source <ArrowUpRight />
          </a>
          <a href={repo + topic.example} target="_blank" rel="noreferrer">
            xitdb examples <ArrowUpRight />
          </a>
          <a href={topic.url} target="_blank" rel="noreferrer">
            {topic.reading} <ArrowUpRight />
          </a>
        </div>
      </article>
    </main>
  )
}

function App() {
  // Negative indexes are the two tools outside the chapters.
  const current = () =>
    location.hash === '#code' || location.hash.startsWith('#code/')
      ? -2
      : location.hash === '#visualizer'
        ? -1
        : Math.max(
            0,
            chapters.findIndex(({ id }) => location.hash === '#' + id),
          )
  const [chapter, setChapter] = useState(current)
  useEffect(() => {
    function navigate() {
      if (location.hash !== '#details') {
        setChapter(current())
        window.scrollTo(0, 0)
      }
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  return (
    <>
      <Header chapter={chapter} />
      {chapter === -2 ? (
        <Suspense fallback={<main aria-busy="true">Loading examples…</main>}>
          <CodePage />
        </Suspense>
      ) : chapter === -1 ? (
        <Visualizer />
      ) : (
        <Lesson chapter={chapter} key={chapter} />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
