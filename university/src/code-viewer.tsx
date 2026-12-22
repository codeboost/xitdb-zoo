import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import {
  lessonPath,
  playback,
  variableNames,
  type CodeLesson,
  type CodeLine,
} from './code-program.ts'
import { PopupMenu } from './popup-menu'
import { readDiskTree } from './disk-tree.ts'
import { DatabaseView, makeDiagram } from './visualizer.tsx'

// Inline the marks so the same viewer works in the standalone HTML file.
const languageIcons = import.meta.glob<string>('./language-icons/*.svg', {
  eager: true,
  query: '?inline',
  import: 'default',
})

function languageIcon(name: string) {
  const src = languageIcons['./language-icons/' + name.toLowerCase() + '.svg']
  return src ? (
    <img className="language-icon" data-language={name} src={src} alt="" />
  ) : (
    <CodeXml className="language-icon" aria-hidden="true" />
  )
}

// Highlight only the tokens used in these small, read-only examples.
const keywords = new Set([
  'const',
  'var',
  'try',
  'new',
  'struct',
  'fn',
  'pub',
  'void',
  'null',
  'import',
  'def',
  'require',
  'conj',
  'throw',
  'catch',
  'if',
  'return',
  'error',
  'let',
  'when',
  'defn',
])
function syntax(line: string) {
  return line.split(/("[^"]*"|'[^']*'|[@:]?\w+(?:[\/-]\w+)*!?)/g).map((token, i, parts) => {
    if (i % 2 === 0) return token
    const kind = /^['"]/.test(token)
      ? 'string'
      : keywords.has(token) || token.startsWith(':')
        ? 'keyword'
        : /^\d/.test(token)
          ? 'number'
          : /^[A-Z@]/.test(token)
            ? 'type'
            : parts[i + 1]?.startsWith('(') || parts[i - 1]?.endsWith('(')
              ? 'call'
              : ''
    return kind ? (
      <span key={i} className={kind}>
        {token}
      </span>
    ) : (
      token
    )
  })
}

function CodeBlock({
  lines,
  title,
  step,
  visit,
}: {
  lines: CodeLine[]
  title: string
  step: number
  visit: (step: number) => void
}) {
  const stops = lines.flatMap((line) => (line.step ? [line.step] : []))
  const last = stops.at(-1)!
  const grouped = stops.length === 1 && lines.length > 1
  const Source = grouped ? 'button' : 'div'
  return (
    <div className={'sample' + (stops.includes(step) ? ' active' : '')}>
      <button
        className="sample-bar"
        onClick={() => visit(last)}
        title="Run through the end of this block"
      >
        <CodeXml /> {title}
        <span className="run-block">
          <Play /> Run block
        </span>
      </button>
      <Source
        className="sample-source"
        aria-current={grouped && step === last ? 'step' : undefined}
        onClick={grouped ? () => visit(last) : undefined}
      >
        {lines.map(({ text, step: to }, i) => {
          const content = (
            <>
              <span className="line-no" aria-hidden="true">
                {i + 1}
              </span>
              <code>{syntax(text)}</code>
            </>
          )
          return to && !grouped ? (
            <button
              key={i}
              className="sample-line"
              aria-current={step === to ? 'step' : undefined}
              title={'Run through line ' + (i + 1)}
              onClick={() => visit(to)}
            >
              {content}
            </button>
          ) : (
            <span key={i} className="sample-line">
              {content}
            </span>
          )
        })}
      </Source>
    </div>
  )
}

// One lesson describes the prose and steps. Each language supplies a listing
// and a runner that can reproduce the database at the same logical step.
export function CodeViewer({
  lesson,
  language: chosen,
  onLanguageChange,
  picker,
  footer,
}: {
  lesson: CodeLesson
  language?: number
  onLanguageChange?: (language: number) => void
  picker?: ReactNode
  footer?: ReactNode
}) {
  const [localLanguage, setLocalLanguage] = useState(0)
  const language = chosen ?? localLanguage
  const setLanguage = onLanguageChange ?? setLocalLanguage
  const [trail, setTrail] = useState({ stops: [0], index: 0 })
  const [playing, setPlaying] = useState(false)
  const reader = useRef<HTMLDivElement>(null)
  const program = lesson.programs[language]
  const { step, last, checkpoint, previous, next } = playback(program, trail)
  const current = lesson.steps[checkpoint]
  const frame = useMemo(() => {
    try {
      const { db, ends, output } = program.run(step)
      const root = readDiskTree(db)
      if (root.kind !== 'list') throw new Error('Expected a history list.')
      const labels = lesson.versions.map((label) => ({ label, edited: false }))
      const names = variableNames(root, step, program.bindings)
      const picture = makeDiagram(root, ends, labels, names)
      if (current.path)
        picture.path = {
          version: current.version ?? root.count,
          nodes: lessonPath(root, current.path),
        }
      return { picture, output }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [program, step, lesson])

  function visit(to: number, automatic = false) {
    if (!automatic) setPlaying(false)
    if (to < 0 || to > last || to === step) return
    setTrail(({ stops, index }) => ({
      stops: [...stops.slice(0, index + 1), program.checkpoints[to]],
      index: index + 1,
    }))
  }
  function revisit(index: number | undefined) {
    if (index === undefined) return
    setPlaying(false)
    setTrail((t) => ({ ...t, index }))
  }
  useEffect(() => {
    if (!playing) return
    if (step === last || !frame.picture) return setPlaying(false)
    const timer = window.setTimeout(() => visit(step + 1, true), 1350)
    return () => window.clearTimeout(timer)
  }, [step, playing, frame])
  useEffect(() => {
    const pane = reader.current!
    const active = pane.querySelector('[aria-current="step"]')
    if (!active) {
      pane.scrollTop = 0
      return
    }
    const reveal = () => {
      const row = active.getBoundingClientRect()
      const area = pane.getBoundingClientRect()
      if (row.top < area.top + 10 || row.bottom > area.bottom - 10) {
        const space = Math.max(10, (area.height - row.height) * 0.45)
        pane.scrollTop += row.top - area.top - space
      }
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(pane)
    reveal()
    return () => observer.disconnect()
  }, [step, language])

  const playLabel = playing ? 'Pause' : step === last ? 'Replay' : 'Play'
  const controls = (
    <div className="execution">
      <div aria-live="polite" className="execution-result">
        {current.preview && <span className="preview">Preview</span>}
        <p>{current.message}</p>
        {frame.output &&
          Object.entries(frame.output).map(([name, value]) => (
            <code key={name}>
              {name} = {value}
            </code>
          ))}
      </div>
      <div className="execution-buttons">
        <button
          className="box"
          title="Restart"
          aria-label="Restart"
          disabled={!step && !playing}
          onClick={() => visit(0)}
        >
          <RotateCcw />
        </button>
        <button
          className="box"
          title="Back in history"
          aria-label="Back in history"
          disabled={previous === undefined}
          onClick={() => revisit(previous)}
        >
          <ArrowLeft />
        </button>
        <button
          className="box"
          title="Forward in history"
          aria-label="Forward in history"
          disabled={next === undefined}
          onClick={() => revisit(next)}
        >
          <ArrowRight />
        </button>
        <div className="execution-track">
          <span>
            <span>Step </span>
            {step}/{last}
          </span>
          <input
            type="range"
            min="0"
            max={last}
            value={step}
            aria-label="Execution step"
            aria-valuetext={`Step ${step} of ${last}`}
            onChange={(event) => visit(Number(event.target.value))}
          />
        </div>
        <button
          className="box previous"
          title="Previous line"
          aria-label="Previous line"
          disabled={!step}
          onClick={() => visit(step - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="box next"
          title="Next line"
          aria-label="Step to next line"
          disabled={step === last}
          onClick={() => visit(step + 1)}
        >
          <span>Step</span>
          <ChevronRight />
        </button>
        <button
          className="primary"
          aria-label={playLabel}
          title={playLabel}
          onClick={() => {
            if (step === last) visit(0)
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause /> : <Play />}
          <span>{playLabel}</span>
        </button>
      </div>
    </div>
  )
  return (
    <div className="viz code-viewer">
      <div className="code-column">
        <div className="language-bar">
          {picker ?? (
            <span className="eyebrow">
              <i />
              Language
            </span>
          )}
          <PopupMenu
            className="language-picker"
            label="Programming language"
            align="end"
            value={language}
            onSelect={setLanguage}
            items={lesson.programs.map(({ language: name }, i) => ({
              value: i,
              label: name,
              icon: languageIcon(name),
            }))}
          />
        </div>
        <div className="code-reader" ref={reader}>
          <h1>
            {lesson.title}
            <em>.</em>
          </h1>
          <p>{lesson.intro}</p>
          <details className="sample-setup">
            <summary>Database setup</summary>
            <pre>
              {program.setup.split('\n').map((line, i) => (
                <code key={i}>
                  {syntax(line)}
                  {'\n'}
                </code>
              ))}
            </pre>
          </details>
          {lesson.sections.map(({ title, prose }, i) => (
            <section className="example-section" key={title}>
              <h2>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {title}
              </h2>
              <p>{program.prose?.[i] ?? prose}</p>
              <CodeBlock
                lines={program.blocks[i]}
                title={program.engine}
                step={step}
                visit={visit}
              />
            </section>
          ))}
          {footer}
        </div>
      </div>
      {frame.picture ? (
        <DatabaseView
          picture={frame.picture}
          initialVersion={current.version}
          playback={controls}
          engine={program.engine}
        />
      ) : (
        <p role="alert">
          Couldn’t run {program.language}. {frame.error}
        </p>
      )}
    </div>
  )
}
