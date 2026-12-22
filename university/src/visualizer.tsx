import { PopupMenu } from './popup-menu'
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import {
  AlignLeft,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Info,
  Maximize,
  Minimize,
  Minus,
  PanelRight,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react'
import {
  itemsOf,
  labelOf,
  nodesIn,
  openSession,
  parsePath,
  routeTo,
  slotsOf,
  type Change,
  type DiskNode,
  type Json,
  type ListNode,
} from './disk-tree.ts'
import {
  bodyHeight,
  branchViews,
  explain,
  layoutTree,
  setPrefix,
  titleHeight,
  type Box,
  type Edge,
  type Layout,
  type NodeNames,
} from './tree-layout.ts'
import { printHistory, printValue, type Notation } from './value-text.ts'
import { draftTokens, examples, formatDraft } from './json-draft.ts'

const pretty = (json: Json) => JSON.stringify(json, null, 2)
const count = (n: number, noun: string) =>
  n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's')

// Enough for a few hundred keys. Past this the picture stops being readable.
const limit = 4000
const countValues = (json: Json): number =>
  json === null || typeof json !== 'object'
    ? 1
    : 1 + Object.values(json).reduce<number>((sum, item) => sum + countValues(item), 0)
const tooBig = (boxes: number) =>
  `That would need about ${boxes.toLocaleString('en-US')} boxes. The visualizer draws up to ${limit.toLocaleString('en-US')}. Try a smaller document, or reset.`

type Session = ReturnType<typeof openSession>
// The database, and everything the page shows about it.
type Picture = Diagram & { session: Session; changes: Change[] }
type Diagram = {
  // The history list, and the box each stored object is drawn as.
  root: ListNode
  boxOf: Map<DiskNode, number>
  layout: Layout
  names?: NodeNames
  path?: { version: number; nodes: DiskNode[] }
  fileSize: number
  objects: number
  // For each box, the transaction that wrote it. A value in a slot goes with its parent.
  writer: number[]
  // For each box, the first version it belongs to. For data that is its writer. A block of
  // the history list belongs to the first version it has a slot for.
  since: number[]
  // The history list's blocks by box, with the first version under each slot, or 0.
  // In a bottom block a slot is one version, and clicking it picks that version.
  slots: Map<number, { bottom: boolean; first: number[] }>
  // One entry per version. `reads` holds the boxes a read of that version can reach:
  // the history list down to its slot, then everything below its moment.
  // `wrote` holds the boxes of that version's moment that its own transaction wrote.
  versions: {
    label: string
    edited: boolean
    bytes: number
    objects: number
    fresh: number
    reads: Set<number>
    wrote: number[]
  }[]
}
function draw(session: Session, changes: Change[]): Picture | { error: string } {
  const root = session.tree()
  const count = nodesIn(root).length
  if (count > limit) return { error: tooBig(count) }
  const labels = changes.map((change) => ({
    label: labelOf(change),
    edited: change.fn !== 'commit',
  }))
  return { session, changes, ...makeDiagram(root, session.ends, labels) }
}

// Each engine supplies the decoded history and byte boundaries of its transactions.
export function makeDiagram(
  root: ListNode,
  ends: number[],
  labels: { label: string; edited: boolean }[],
  names?: NodeNames,
): Diagram {
  const layout = layoutTree(root, names)
  const { indexOf } = layout
  // Transaction n wrote the bytes between ends[n - 1] and ends[n].
  const writerOf = (offset: number) => ends.findIndex((end) => offset < end)
  const writer: number[] = []
  // A box always comes after the box it hangs from.
  for (const { node, parent } of layout.boxes)
    writer.push('offset' in node ? writerOf(node.offset) : writer[parent])
  const moments = itemsOf(root)
  // A document small enough to live in its history slot was written with that version.
  moments.forEach((moment, i) => {
    if (moment.kind === 'inline') writer[indexOf.get(moment)!] = i + 1
  })
  const slots = new Map(
    slotsOf(root).map(({ block, ...rest }) => [indexOf.get(block)!, rest] as const),
  )
  const since = writer.map((tx, box) => slots.get(box)?.first.find(Boolean) ?? tx)
  since[0] = 0 // the history list's header is there for every version
  const versions = moments.map((moment, i) => {
    const own = nodesIn(moment)
    // Count physical objects separately even when a header and its block share a box.
    const boxes = [...new Set(own.map((node) => indexOf.get(node)!))]
    const objects = own.filter((node) => 'offset' in node)
    return {
      ...labels[i],
      bytes: ends[i + 1] - ends[i],
      objects: objects.length,
      fresh: objects.filter(({ offset }) => offset >= ends[i] && offset < ends[i + 1]).length,
      reads: new Set([...routeTo(root, i).map((node) => indexOf.get(node)!), ...boxes]),
      wrote: boxes.filter((box) => writer[box] === i + 1),
    }
  })
  return {
    root,
    boxOf: indexOf,
    names,
    layout,
    fileSize: ends.at(-1)!,
    objects: [...indexOf.keys()].filter((node) => 'offset' in node).length,
    writer,
    since,
    slots,
    versions,
  }
}
// Sessions are cheap and every run writes the same bytes, so undoing is replaying.
function replay(changes: Change[]) {
  const session = openSession()
  for (const change of changes) session.apply(change)
  return draw(session, changes) as Picture
}

type View = { k: number; x: number; y: number }
const maxZoom = 4
const margin = 24
function zoomAt(view: View, factor: number, px: number, py: number, minZoom: number): View {
  const k = Math.min(maxZoom, Math.max(minZoom, view.k * factor))
  return {
    k,
    x: px - ((px - view.x) * k) / view.k,
    y: py - ((py - view.y) * k) / view.k,
  }
}
function fitView(layout: Layout, width: number, height: number): View {
  const k = Math.min(
    1.25,
    Math.max(1, width - 2 * margin) / layout.width,
    Math.max(1, height - 2 * margin) / layout.height,
  )
  return {
    k,
    x: (width - layout.width * k) / 2,
    y: (height - layout.height * k) / 2,
  }
}
// Frames a few boxes, such as the ones a transaction wrote. If they are too spread out
// to read when they all fit, it shows their top rows at a readable size instead.
function focusView(boxes: Layout['boxes'], width: number, height: number, readable = 0.5): View {
  const left = Math.min(...boxes.map((box) => box.x))
  const right = Math.max(...boxes.map((box) => box.x + box.w))
  const top = Math.min(...boxes.map((box) => box.y))
  const bottom = Math.max(...boxes.map((box) => box.y)) + titleHeight + bodyHeight
  const k = Math.max(
    readable,
    Math.min(1, (width - 2 * margin) / (right - left), (height - 2 * margin) / (bottom - top)),
  )
  const wide = (right - left) * k > width - 2 * margin
  const tall = (bottom - top) * k > height - 2 * margin
  // Boxes come in reading order, so the first one is the top of what was asked for.
  const middle = wide ? boxes[0].x + boxes[0].w / 2 : (left + right) / 2
  return {
    k,
    x: width / 2 - middle * k,
    y: tall ? margin - top * k : (height - (top + bottom) * k) / 2,
  }
}

function connector({ x1, y1, x2, y2 }: Edge) {
  const bend = (y1 + y2) / 2
  return `M${x1} ${y1}C${x1} ${bend} ${x2} ${bend} ${x2} ${y2}`
}

// The same contour takes the transaction fill and the selection outline. Draw
// the two sides again in the collection colour so they also read in All versions.
function NodeFrame({ shape, w }: Pick<Box, 'shape' | 'w'>) {
  const bottom = titleHeight + bodyHeight + 5
  if (!shape)
    return <rect className="hit" x={-5} y={-3} width={w + 10} height={bottom + 3} rx={8} />

  const inset = shape === 'set' ? setPrefix : 0
  const height = bottom + 3
  const square = shape === 'list'
  const start = square ? 14 : 16
  // Trace the left side down, then the right side back up.
  function side(d: 1 | -1) {
    if (square) return `h${-12 * d} v${height * d} h${12 * d}`
    const step = (height / 6) * d
    return `q${-8 * d} 0 ${-8 * d} ${step} v${step} q0 ${step} ${-8 * d} ${step}
            q${8 * d} 0 ${8 * d} ${step} v${step} q0 ${step} ${8 * d} ${step}`
  }
  const open = `M${inset + start} -3 ${side(1)}`
  const right = side(-1)
  const close = `M${w - start} ${bottom} ${right}`
  return (
    <>
      <path className="hit" d={`${open} H${w - start} ${right} Z`} />
      <path className={'delimiter ' + shape} d={open + ' ' + close} />
      {shape === 'set' && (
        <>
          <rect y={-3} width={setPrefix} height={height} fill="transparent" />
          <path className="delimiter set" d="M7 14L3 34 M15 14L11 34 M2 20H17 M1 28H16" />
        </>
      )}
    </>
  )
}

// Redrawn only when the tree, the selection or the version changes, not on every pan or zoom.
const TreeArt = memo(function TreeArt({
  picture: { layout: full, writer, since, slots, versions, boxOf, path },
  branch,
  selected,
  version,
}: {
  picture: Diagram
  branch?: ReturnType<typeof branchViews>[number]
  selected: number
  version: number
}) {
  const layout = branch?.layout ?? full
  // Edges use local indexes. Selection, version colors and the inspector use file indexes.
  const id = (local: number) => boxOf.get(layout.boxes[local].node)!
  // With a version picked, the diagram shows the file as that version left it:
  // whatever a later transaction wrote fades.
  const reads = versions[version - 1]?.reads
  const later = (first: number) => (reads && first > version ? ' dim' : '')
  // Follow actual pointers, including those to boxes laid out under an earlier version.
  const edgeDim = ({ from, to }: Edge) => later(Math.max(since[id(from)], since[id(to)]))
  const outgoing = selected < 0 ? [] : layout.edges.filter((edge) => id(edge.from) === selected)
  const route = selected === -1 && path?.version === version ? path.nodes : []
  const traced = !route.length
    ? []
    : layout.edges.filter(({ from, to, field }) => {
        // Restoring an old document can put the same pointer in two history slots.
        const history = slots.get(id(from))
        if (history?.bottom && history.first[field] !== version) return false
        const source = layout.boxes[from]
        const index = route.indexOf(source.block ?? source.node)
        return index >= 0 && route[index + 1] === layout.boxes[to].node
      })
  const children = new Set(outgoing.map((edge) => edge.to))
  // Only the latest write enters. Browsing older versions mustn't replay the animation.
  // Skip per-box animations for large imports.
  const wrote = versions.at(-1)?.wrote ?? []
  const arriving = new Set(wrote.length <= 200 ? wrote : [])
  const firstRow = branch ? 0 : (full.boxes[wrote[0]]?.y ?? 0)
  // Stagger the first few rows, then reveal the rest together.
  const delay = (y: number) => Math.min(120, (y - firstRow) * 0.4) + 'ms'
  // Of what the version reads, its own transaction wrote some and the rest is shared.
  const part = (box: number) =>
    !reads?.has(box)
      ? ''
      : writer[box] === version
        ? ' fresh'
        : writer[box] < version && since[box]
          ? ' shared'
          : ''
  return (
    <>
      {layout.edges.map((edge, i) => (
        <path key={i} className={'edge ' + edge.tone + edgeDim(edge)} d={connector(edge)} />
      ))}
      {[...outgoing, ...traced].map((edge) => (
        <path
          key={`${edge.from}-${edge.field}`}
          className={'edge trace' + edgeDim(edge)}
          d={connector(edge)}
          pathLength={1}
        />
      ))}
      {layout.boxes.map((box, local) => {
        const i = id(local)
        const history = slots.get(i)
        const name = box.name ?? (i === 0 ? 'history' : undefined)
        const entering = arriving.has(i)
        return (
          <g
            key={'offset' in box.node ? box.node.offset : 'slot-' + i}
            data-box={i}
            className={
              'node' +
              (box.shape ? ' collection' : '') +
              (box.inSlot ? ' in-slot' : '') +
              (i === selected ? ' selected' : '') +
              (route.includes(box.node) ? ' on-route' : '') +
              (route.at(-1) === box.node ? ' destination' : '') +
              (children.has(local) ? ' child' : '') +
              (entering ? ' entering' : '') +
              part(i) +
              later(since[i])
            }
            style={entering ? { animationDelay: delay(box.y) } : undefined}
            transform={`translate(${box.x} ${box.y})`}
          >
            <NodeFrame shape={box.shape} w={box.w} />
            <text
              className="node-title"
              x={(box.w + (box.shape === 'set' ? setPrefix : 0)) / 2}
              y={11}
            >
              {name && <tspan className="node-name">{name} </tspan>}
              {box.title}
            </text>
            {box.fields.map((field) => {
              // A used slot at the bottom of the history list is one version. It is a button.
              const first = history?.first[field.slot] ?? 0
              const pick = history?.bottom ? first : 0
              const jump = branch?.jumps.get(box.node)?.get(field.slot)
              return (
                <g
                  key={field.slot}
                  data-version={pick || undefined}
                  data-branch={jump}
                  className={
                    'field ' +
                    field.tone +
                    (pick ? ' pick' : '') +
                    (jump !== undefined ? ' jump' : '') +
                    (pick && pick === version ? ' active' : '') +
                    later(first)
                  }
                >
                  {pick > 0 && <title>{`Version ${pick}: ${versions[pick - 1].label}`}</title>}
                  {jump !== undefined && <title>Go to branch {jump + 1}</title>}
                  <rect x={field.x} y={titleHeight} width={field.w} height={bodyHeight} rx={5} />
                  <text x={field.x + field.w / 2} y={titleHeight + bodyHeight / 2 + 4.5}>
                    {field.text}
                  </text>
                </g>
              )
            })}
          </g>
        )
      })}
    </>
  )
})

// The same database as text: one version's value, or the whole history list.
const ValueText = memo(function ValueText({
  picture: { root, boxOf, writer, versions, names, path },
  version,
  notation,
  columns,
  selected,
}: {
  picture: Diagram
  version: number
  notation: Notation
  columns: number
  selected: number
}) {
  const lines = useMemo(() => {
    const shown = versions[version - 1]
    const moments = itemsOf(root)
    const note = (i: number) =>
      [names?.get(moments[i]), versions[i].label].filter(Boolean).join(' · ')
    return shown
      ? printValue(
          moments[version - 1],
          notation,
          columns,
          `version ${version} of ${versions.length} · ${note(version - 1)}`,
        )
      : printHistory(
          root,
          versions.map((_, i) => note(i)),
          notation,
          columns,
          names?.get(root),
        )
  }, [root, version, notation, columns, versions, names])
  // What the picked transaction wrote is marked, unless it wrote all of it.
  const shown = versions[version - 1]
  const marks = shown && shown.fresh < shown.objects
  return (
    <>
      {lines.map((line, i) => (
        <span key={i}>
          {line.map((token, j) => {
            const box = token.node ? boxOf.get(token.node) : undefined
            const plain = token.kind === 'space' || token.kind === 'punct'
            return plain ? (
              token.text
            ) : (
              <span
                key={j}
                data-box={box}
                data-version={token.version}
                className={
                  token.kind +
                  (marks && box !== undefined && writer[box] === version ? ' fresh' : '') +
                  (box !== undefined && box === selected ? ' selected' : '') +
                  (selected === -1 &&
                  token.node &&
                  path?.version === version &&
                  path.nodes.includes(token.node)
                    ? ' on-route'
                    : '')
                }
              >
                {token.text}
              </span>
            )
          })}
          {'\n'}
        </span>
      ))}
    </>
  )
})

function NodeDetails({
  picture,
  selected,
  mode,
}: {
  picture: Diagram
  selected: number
  mode: 'tree' | 'value'
}) {
  const box = picture.layout.boxes[selected]
  if (!box)
    return (
      <p>
        {mode === 'tree'
          ? 'Select a node to highlight its children and see which versions read it. Select a history slot to visit that version.'
          : 'Select a value to see how it is stored. Keys appear in hash order. Select a version’s comment to visit that version.'}
      </p>
    )
  const { heading, facts } = explain(box.node)
  const block = box.block && explain(box.block)
  const writer = picture.writer[selected]
  const readers = picture.versions.flatMap(({ reads }, i) => (reads.has(selected) ? [i + 1] : []))
  return (
    <>
      <strong>
        {box.name && <>{box.name} · </>}
        {heading}
      </strong>
      {facts.map((fact) => (
        <p key={fact}>{fact}</p>
      ))}
      {block && (
        <>
          <strong>{block.heading}</strong>
          {block.facts.map((fact) => (
            <p key={fact}>{fact}</p>
          ))}
        </>
      )}
      <p className="viz-origin">
        {writer ? `Written by transaction ${writer}.` : 'Written when the database was created.'}{' '}
        {readers.length === picture.versions.length
          ? readers.length > 1 && 'Every version reads it.'
          : readers.length > 0 &&
            `Read by version${readers.length > 1 ? 's' : ''} ${readers.join(', ')}.`}
      </p>
    </>
  )
}

const DraftText = memo(function DraftText({ source }: { source: string }) {
  return (
    <>
      {draftTokens(source).map(({ text, kind }, i) =>
        kind === 'plain' ? (
          text
        ) : (
          <span className={kind} key={i}>
            {text}
          </span>
        ),
      )}
      {/* Give a trailing newline the same empty line as the textarea. */}
      {source.endsWith('\n') && '\u200b'}
    </>
  )
})

const operations = ['assoc-in', 'update-in', 'dissoc-in'] as const
const functions = ['inc', 'dec', 'conj', 'disj', 'set'] as const
const namedItem = <T extends string>(value: T) => ({ value, label: value })

export function Visualizer() {
  const [source, setSource] = useState(() => pretty(examples[0].json))
  const emptyDraft = !source.trim()
  const [picture, setPicture] = useState(() => replay([{ fn: 'commit', value: examples[0].json }]))
  const [fn, setFn] = useState<(typeof operations)[number]>('assoc-in')
  const [path, setPath] = useState(examples[0].path)
  const [how, setHow] = useState<(typeof functions)[number]>('inc')
  const [arg, setArg] = useState(examples[0].value)
  const [error, setError] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const highlight = useRef<HTMLPreElement>(null)
  const help = useRef<HTMLDialogElement>(null)
  const { versions } = picture
  function show(next: Picture) {
    setPicture(next)
    setError('')
  }
  function loadExample(example: (typeof examples)[number]) {
    setSource(pretty(example.json))
    editor.current!.scrollTo(0, 0)
    setFn('assoc-in')
    setPath(example.path)
    setHow('inc')
    setArg(example.value)
    show(replay([{ fn: 'commit', value: example.json }]))
  }
  // Runs one transaction. A change the document cannot take leaves the database as it was.
  function act(change: Change): boolean {
    const { session, changes } = picture
    try {
      if ('value' in change && countValues(change.value) > limit)
        throw new Error(tooBig(countValues(change.value)))
      session.apply(change)
    } catch (problem) {
      // The engine rolls a failed transaction back. If the file moved anyway, start over.
      if (session.db.core.length() !== session.ends.at(-1)) setPicture(replay(changes))
      setError((problem as Error).message)
      return false
    }
    const next = draw(session, [...changes, change])
    if ('error' in next) {
      setPicture(replay(changes))
      setError(next.error)
      return false
    }
    show(next)
    return true
  }
  function json(text: string, what: string, hint = ''): Json {
    try {
      return JSON.parse(text)
    } catch (problem) {
      throw new Error(`${what} must be JSON. ${(problem as Error).message}.${hint}`)
    }
  }
  const quotes = ' Strings need double quotes, like "Alice".'
  function format() {
    try {
      setSource(formatDraft(source))
      setError('')
    } catch (problem) {
      setError('The document must be JSON. ' + (problem as Error).message)
    }
    editor.current!.focus()
  }
  function commit() {
    if (emptyDraft) return
    try {
      if (act({ fn: 'commit', value: json(source, 'The document') })) {
        setSource('')
        editor.current!.focus()
      }
    } catch (problem) {
      setError((problem as Error).message)
    }
  }
  function apply(event: FormEvent) {
    event.preventDefault()
    try {
      const keypath = parsePath(path)
      if (fn === 'assoc-in') act({ fn, path: keypath, value: json(arg, 'The value', quotes) })
      else if (fn === 'dissoc-in') act({ fn, path: keypath })
      else if (how !== 'conj' && how !== 'disj') act({ fn, path: keypath, with: how })
      else act({ fn, path: keypath, with: how, arg: json(arg, 'The value', quotes) })
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  useEffect(() => {
    document.title = 'Tree visualizer · xitdb University'
  }, [])
  const needsValue = fn === 'assoc-in' || (fn === 'update-in' && (how === 'conj' || how === 'disj'))
  return (
    <main className="shell viz" aria-label="Tree visualizer">
      <div className="viz-head">
        <form
          className="viz-input"
          onSubmit={(event) => {
            event.preventDefault()
            commit()
          }}
        >
          <div className="viz-toolbar">
            <label htmlFor="viz-json">JSON</label>
            <PopupMenu
              label="Start over with an example"
              title="Start over with an example"
              heading="Start over with…"
              items={examples.map(({ name }, i) => ({ value: i, label: name }))}
              onSelect={(i) => loadExample(examples[i])}
            >
              Examples
            </PopupMenu>
            <button
              type="button"
              disabled={emptyDraft}
              onClick={format}
              title="Format JSON without committing"
            >
              <AlignLeft /> Format
            </button>
            <button
              type="button"
              aria-label="Visualizer help"
              title="Visualizer help"
              onClick={() => help.current!.showModal()}
            >
              <CircleHelp />
            </button>
          </div>
          <div className="viz-editor">
            <pre ref={highlight} aria-hidden="true">
              <DraftText source={source} />
            </pre>
            <textarea
              ref={editor}
              id="viz-json"
              aria-label="JSON document"
              placeholder="Enter JSON…"
              value={source}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-describedby="viz-status"
              onChange={(event) => setSource(event.target.value)}
              onScroll={({ currentTarget }) => {
                highlight.current!.scrollTop = currentTarget.scrollTop
                highlight.current!.scrollLeft = currentTarget.scrollLeft
              }}
              onKeyDown={(event) => {
                if (
                  !event.nativeEvent.isComposing &&
                  event.key === 'Enter' &&
                  (event.metaKey || event.ctrlKey)
                ) {
                  event.preventDefault()
                  commit()
                }
              }}
            />
          </div>
          <div className="viz-row">
            <button
              className="primary"
              disabled={emptyDraft}
              title="Add this document as a new version (⌘ or Ctrl + Enter)"
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              Commit
              <kbd aria-hidden="true">
                {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} ↵
              </kbd>
            </button>
            <button
              type="button"
              className="reset"
              title="Empty the database and keep the JSON draft"
              disabled={!versions.length}
              onClick={() => show(replay([]))}
            >
              <RotateCcw />
              Reset
            </button>
          </div>
        </form>
        <form className="viz-fn" onSubmit={apply}>
          <div className="viz-row">
            <label htmlFor="viz-fn">Change latest version</label>
            <span>{versions.length ? 'v' + versions.length : 'No versions'}</span>
          </div>
          <fieldset className="viz-call" disabled={!versions.length}>
            <PopupMenu
              id="viz-fn"
              label="Change latest version"
              value={fn}
              items={operations.map(namedItem)}
              onSelect={setFn}
            />
            <input
              className="keypath"
              aria-label="Keypath"
              title="Keypath, for example people 0 age"
              placeholder="Keypath"
              value={path}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => setPath(event.target.value)}
            />
            {fn === 'update-in' && (
              <PopupMenu
                label="Function to apply"
                value={how}
                items={functions.map(namedItem)}
                onSelect={setHow}
              />
            )}
            {needsValue && (
              <input
                className={fn === 'assoc-in' ? 'wide' : undefined}
                aria-label="Value, as JSON"
                title="Value as JSON"
                placeholder='26 or "text"'
                value={arg}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                onChange={(event) => setArg(event.target.value)}
              />
            )}
            <button className="send">Apply</button>
          </fieldset>
        </form>
        <p id="viz-status" role="status" className={error ? 'viz-error' : undefined}>
          {error ||
            [
              count(versions.length, 'version'),
              count(picture.objects, 'object'),
              count(picture.fileSize, 'byte'),
            ].join(' · ')}
        </p>
        <dialog ref={help} className="viz-help" aria-labelledby="viz-help-title">
          <div className="viz-row">
            <h1 id="viz-help-title">Tree visualizer</h1>
            <button className="box" aria-label="Close help" onClick={() => help.current!.close()}>
              <X />
            </button>
          </div>
          <p>
            Commit JSON to create a version and clear the editor. Each change you apply to the
            latest version adds another. The tree shows the bytes written by the TypeScript engine.
          </p>
          <p>
            Use a keypath like <code>people 0 age</code> or <code>[:people 0 :age]</code>. Enter
            values as JSON, including double quotes around strings. Reset clears history and keeps
            your draft. Choosing an example replaces both.
          </p>
          <p>
            Drag to pan, scroll or pinch to zoom, and press <kbd>0</kbd> to fit the tree. Use the
            version menu or select a history slot to visit a version. Click the info button for the
            legend and transaction details. Open <strong>Inspect</strong> to see how a selected node
            or value is stored.
          </p>
          <p>
            Wide documents open in <strong>Branches</strong>. Click a dashed slot to follow its
            pointer, choose a path from the menu, or use Page Up and Page Down on the diagram.{' '}
            <strong>Full tree</strong> shows the file across all versions.
          </p>
          <dl className="viz-types">
            <dt>object</dt>
            <dd>HashMap, placed by the SHA-1 of each key</dd>
            <dt>array</dt>
            <dd>ArrayList</dd>
            <dt>string</dt>
            <dd>bytes, inside the slot up to 8 bytes</dd>
            <dt>number</dt>
            <dd>int, or float if it has a fraction</dd>
            <dt>true, false</dt>
            <dd>
              bytes with the format tag <code>bl</code>
            </dd>
            <dt>null</dt>
            <dd>an empty slot</dd>
          </dl>
        </dialog>
      </div>
      <DatabaseView picture={picture} />
    </main>
  )
}

// Keep the legend and transaction details off the canvas until requested.
function ViewInfo({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (event: Event) => {
      if (!trigger.current?.parentElement?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  return (
    <div className="viz-info">
      <button
        ref={trigger}
        title="Legend and details"
        aria-label="Legend and details"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <Info />
      </button>
      {open && (
        <aside id={id} className="viz-popover" aria-label="Legend and details" tabIndex={0}>
          <strong>Legend</strong>
          {children}
        </aside>
      )}
    </div>
  )
}

export function DatabaseView({
  picture,
  initialVersion = picture.versions.length,
  playback,
  engine,
}: {
  picture: Diagram
  initialVersion?: number
  playback?: ReactNode
  engine?: string
}) {
  // The version whose reads are lit, counted from 1. Zero shows every version alike.
  const [version, setVersion] = useState(initialVersion)
  const [inspecting, setInspecting] = useState(false)
  const inspectButton = useRef<HTMLButtonElement>(null)
  const [selected, setSelected] = useState(-1)
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  // The diagram of the file, or the value it stores as text.
  const [mode, setMode] = useState<'tree' | 'value'>('tree')
  const [notation, setNotation] = useState<Notation>('typed')
  // How many characters fit on a line of the value view.
  const [columns, setColumns] = useState(80)
  const text = useRef<HTMLPreElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const press = useRef<{
    x: number
    y: number
    box: number
    pick: number
    jump?: number
    moved: boolean
  } | null>(null)
  // Set when a version is picked in the diagram itself, where the view should stay put.
  const stay = useRef(false)
  // The diagram can take over the whole page.
  const [expanded, setExpanded] = useState(false)
  const size = useRef({ width: 0, height: 0 })
  const [canvasWidth, setCanvasWidth] = useState(0)
  const [whole, setWhole] = useState(false)
  const [anchor, setAnchor] = useState<DiskNode | null>(null)
  const { layout: full, versions } = picture
  const shown = versions[version - 1]
  useLayoutEffect(() => {
    setVersion(initialVersion)
    setAnchor(picture.path?.nodes.at(-1) ?? null)
    setWhole(false)
    setSelected(-1)
  }, [picture, initialVersion])
  const versionOptions = useMemo(
    () => [
      { value: 0, label: 'All versions' },
      ...versions.map(({ label }, i) => ({ value: i + 1, prefix: 'v' + (i + 1), label })),
    ],
    [versions],
  )
  const branches = useMemo(() => {
    // Keep ordinary examples in one piece. Leave enough room to read a branch at 88%.
    const threshold = Math.max(1600, canvasWidth * 1.65)
    if (!shown || !canvasWidth || full.width <= threshold) return []
    const root = itemsOf(picture.root)[version - 1]
    return branchViews(root, (canvasWidth - 2 * margin) / 0.88, threshold, picture.names)
  }, [picture, version, canvasWidth])
  const branchOptions = useMemo(
    () =>
      branches.map(({ label }, i) => ({
        value: i,
        prefix: i + 1 + ' of ' + branches.length,
        label,
      })),
    [branches],
  )
  // Follow the same object through a resize, even when sibling groups change size.
  const page = useMemo(() => {
    if (!branches.length) return 0
    const lastWrite = shown.wrote.at(-1)
    const target =
      anchor ?? (shown.edited && lastWrite !== undefined ? full.boxes[lastWrite].node : null)
    return target
      ? Math.max(
          0,
          branches.findIndex(({ layout }) => layout.boxes.some(({ node }) => node === target)),
        )
      : 0
  }, [branches, anchor])
  const branch = whole ? undefined : branches[page]
  const layout = branch?.layout ?? full
  // Keep the usual 2% zoom floor unless the full tree needs a smaller scale.
  const minZoom = Math.min(0.02, Math.max(1, canvasWidth - 2 * margin) / layout.width)
  function goToBranch(index: number) {
    const next = branches[index]
    if (!next) return
    setAnchor(next.layout.boxes.at(-1)!.node)
    setSelected(-1)
  }
  function chooseVersion(index: number) {
    if (index === version) return
    if (branch) setSelected(-1)
    setAnchor(null)
    setVersion(index)
  }

  // Until the reader moves the tree, it stays framed as the canvas changes size.
  const framing = useRef<typeof fitView | null>(fitView)
  function frame(how = framing.current) {
    framing.current = how
    const { width, height } = svg.current!.getBoundingClientRect()
    if (how && width && height) setView(how(layout, width, height))
  }
  function steer(update: (current: View) => View) {
    framing.current = null
    setView(update)
  }
  function zoom(factor: number) {
    const { width, height } = svg.current!.getBoundingClientRect()
    steer((current) => zoomAt(current, factor, width / 2, height / 2, minZoom))
  }
  useLayoutEffect(() => {
    // Picking a version moves the view to what its transaction wrote.
    if (branch) frame((tree, width, height) => focusView(tree.boxes, width, height, 0.8))
    else if (stay.current) framing.current = null
    else if (picture.path?.version === version && picture.path.nodes.length > 1) {
      const path = picture.path.nodes
      frame((tree, width, height) => {
        const fit = fitView(tree, width, height)
        if (fit.k >= 0.72) return fit
        // Keep the destination in view when the full path is taller than the panel.
        const boxes = path.map((node) => full.boxes[picture.boxOf.get(node)!]).reverse()
        const view = focusView(boxes, width, height, 0.72)
        const bottom = boxes[0].y + titleHeight + bodyHeight
        view.y = Math.min(view.y, height - margin - bottom * view.k)
        return view
      })
    } else if (branches.length || playback) frame(fitView)
    else if (versions.length === 1)
      frame((tree, width, height) => focusView(tree.boxes, width, height))
    else {
      const focus = [...(shown?.wrote.length ? shown.wrote : (shown?.reads ?? []))]
        .sort((a, b) => a - b)
        .map((box) => full.boxes[box])
      frame(focus.length ? (_, width, height) => focusView(focus, width, height) : fitView)
    }
    stay.current = false
    const width = svg.current!.getBoundingClientRect().width
    if (width) setCanvasWidth(width)
    const watcher = new ResizeObserver(() => {
      const before = size.current
      const { width, height } = svg.current!.getBoundingClientRect()
      if (!width) return // hidden while the value view is up
      setCanvasWidth(width)
      size.current = { width, height }
      if (framing.current) frame()
      // A view the reader set keeps its middle in the middle when the canvas grows or shrinks.
      else if (before.width)
        setView((current) => ({
          ...current,
          x: current.x + (width - before.width) / 2,
          y: current.y + (height - before.height) / 2,
        }))
    })
    watcher.observe(svg.current!)
    return () => watcher.disconnect()
  }, [picture, version, layout])
  useEffect(() => {
    if (mode !== 'value') return
    const element = text.current!
    const probe = element.querySelector('.probe')!
    const measure = () => {
      const style = getComputedStyle(element)
      const room =
        element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const character = probe.getBoundingClientRect().width / 20
      if (character) setColumns(Math.max(28, Math.min(100, Math.floor(room / character))))
    }
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [mode])
  useEffect(() => {
    if (!expanded) return
    const leave = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', leave)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', leave)
      document.body.style.overflow = ''
    }
  }, [expanded])
  useEffect(() => {
    // React's own wheel listener is passive and could not stop the page from scrolling.
    const element = svg.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const lines = event.deltaMode === 1 ? 16 : 1
      // A trackpad pinch arrives as a wheel event with ctrlKey set and small deltas.
      const factor = Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0015))
      steer((current) =>
        zoomAt(current, factor, event.clientX - rect.left, event.clientY - rect.top, minZoom),
      )
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [minZoom])

  function down(event: PointerEvent<SVGSVGElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })
    if (pointers.current.size === 1) {
      const target = event.target as Element
      const box = target.closest('[data-box]')?.getAttribute('data-box')
      const jump = target.closest('[data-branch]')?.getAttribute('data-branch')
      press.current = {
        x: event.clientX,
        y: event.clientY,
        box: box ? +box : -1,
        pick: +(target.closest('[data-version]')?.getAttribute('data-version') ?? 0),
        jump: jump == null ? undefined : +jump,
        moved: false,
      }
    }
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const before = pointers.current.get(event.pointerId)
    if (!before) return
    const now = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, now)
    const start = press.current
    if (pointers.current.size === 1 && start) {
      // A press that barely moves is a click on a box, not a drag.
      if (!start.moved && Math.hypot(now.x - start.x, now.y - start.y) < 4) return
      const from = start.moved ? before : start
      start.moved = true
      setDragging(true)
      steer((current) => ({
        ...current,
        x: current.x + now.x - from.x,
        y: current.y + now.y - from.y,
      }))
    } else if (pointers.current.size === 2) {
      // Two fingers: the spread between them zooms, around the point between them.
      if (start) start.moved = true
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)![1]
      const rect = event.currentTarget.getBoundingClientRect()
      const spread = Math.hypot(now.x - other.x, now.y - other.y)
      const factor = spread / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y))
      steer((current) => {
        const next = zoomAt(
          current,
          factor,
          (now.x + other.x) / 2 - rect.left,
          (now.y + other.y) / 2 - rect.top,
          minZoom,
        )
        return {
          ...next,
          x: next.x + (now.x - before.x) / 2,
          y: next.y + (now.y - before.y) / 2,
        }
      })
    }
  }
  function up(event: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size) return
    if (event.type === 'pointerup' && press.current && !press.current.moved) {
      const { pick, box, jump } = press.current
      if (jump !== undefined) goToBranch(jump)
      else if (!pick) {
        setSelected(box)
        // Only anchor to a node unique to this page. Ancestors can appear on many pages.
        if (branch && box >= 0) {
          const node = full.boxes[box].node
          if (
            !branches[page - 1]?.layout.boxes.some((b) => b.node === node) &&
            !branches[page + 1]?.layout.boxes.some((b) => b.node === node)
          )
            setAnchor(node)
        }
      } else if (pick !== version) {
        stay.current = true
        chooseVersion(pick)
      }
    }
    press.current = null
    setDragging(false)
  }
  function pickText(event: MouseEvent<HTMLPreElement>) {
    if (!getSelection()?.isCollapsed) return // the reader was selecting text to copy
    const target = event.target as Element
    const pick = target.closest('[data-version]')?.getAttribute('data-version')
    const box = target.closest('[data-box]')?.getAttribute('data-box')
    if (pick) chooseVersion(+pick)
    else {
      setSelected(box && +box !== selected ? +box : -1)
      if (box) setAnchor(full.boxes[+box].node)
    }
  }
  function keys(event: KeyboardEvent) {
    const pan = {
      ArrowLeft: [60, 0],
      ArrowRight: [-60, 0],
      ArrowUp: [0, 60],
      ArrowDown: [0, -60],
    }[event.key]
    if (pan)
      steer((current) => ({
        ...current,
        x: current.x + pan[0],
        y: current.y + pan[1],
      }))
    else if (event.key === '+' || event.key === '=') zoom(1.25)
    else if (event.key === '-') zoom(0.8)
    else if (event.key === '0') frame(fitView)
    else if (branch && event.key === 'PageDown') goToBranch(page + 1)
    else if (branch && event.key === 'PageUp') goToBranch(page - 1)
    else if (event.key === 'Escape') setSelected(-1)
    else return
    event.preventDefault()
  }

  const scale = view.k < 0.01 ? '<1%' : Math.round(view.k * 100) + '%'
  const fit = branch ? 'Fit this branch' : 'Fit the whole diagram'
  return (
    <div
      className={'panel viz-panel' + (expanded ? ' expanded' : '')}
      role={expanded ? 'dialog' : 'region'}
      aria-label="The database file as a diagram"
      aria-modal={expanded || undefined}
    >
      <div className="viz-bar">
        <div className="viz-switch" role="group" aria-label="View">
          <button aria-pressed={mode === 'tree'} onClick={() => setMode('tree')}>
            Tree
          </button>
          <button aria-pressed={mode === 'value'} onClick={() => setMode('value')}>
            Value
          </button>
        </div>
        {versions.length > 0 && (
          <PopupMenu
            className="viz-choice"
            label="Version to highlight"
            title={shown?.label ?? 'All versions'}
            value={shown ? version : 0}
            onSelect={chooseVersion}
            items={versionOptions}
          >
            <span aria-hidden="true">
              {shown ? (
                <>
                  <span className="wide-label">Version </span>
                  <span className="short-label">v</span>
                  {version}
                </>
              ) : (
                <>
                  All<span className="wide-label"> versions</span>
                </>
              )}
            </span>
          </PopupMenu>
        )}
        <div className="viz-tools">
          {mode === 'tree' ? (
            <>
              <div className="viz-zoom">
                <button aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}>
                  <Minus />
                </button>
                <output aria-label="Zoom level">{scale}</output>
                <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}>
                  <Plus />
                </button>
                <button title={fit} onClick={() => frame(fitView)}>
                  Fit
                </button>
              </div>
              <PopupMenu<'fit' | number>
                className="viz-choice compact-zoom"
                label="Zoom"
                title="Zoom"
                items={[
                  { value: 'fit', label: fit },
                  { value: 1.25, label: 'Zoom in' },
                  { value: 0.8, label: 'Zoom out' },
                ]}
                onSelect={(value) => (value === 'fit' ? frame(fitView) : zoom(value))}
              >
                {scale}
              </PopupMenu>
            </>
          ) : (
            <PopupMenu
              className="viz-choice"
              label="Value notation"
              title="Value notation"
              value={notation}
              onSelect={setNotation}
              items={[
                { value: 'typed', label: 'Typed' },
                { value: 'edn', label: 'EDN' },
                { value: 'json', label: 'JSON' },
              ]}
            />
          )}
          <button
            ref={inspectButton}
            className="inspect"
            aria-label="Inspect"
            aria-expanded={inspecting}
            aria-controls={inspecting ? 'viz-inspector' : undefined}
            title="Show or hide node details"
            onClick={() => setInspecting(!inspecting)}
          >
            <PanelRight />
            <span>Inspect</span>
          </button>
          <ViewInfo>
            <div className="viz-legend">
              {mode === 'tree' ? (
                <>
                  <span>
                    <code>{'{}'}</code> Hash map
                  </span>
                  <span>
                    <code className="list">[]</code> Array list
                  </span>
                  <span>
                    <code>{'#{}'}</code> Hash set
                  </span>
                </>
              ) : (
                <>
                  <span className="map">
                    <i />
                    Hash map or set
                  </span>
                  <span className="list">
                    <i />
                    Array list
                  </span>
                </>
              )}
              {mode === 'tree' && (
                <>
                  <span className="data">
                    <i />
                    Data
                  </span>
                  <span className="in-slot">
                    <i />
                    Lives in a slot
                  </span>
                  {branch && (
                    <span className="jump">
                      <i />
                      Jump to branch
                    </span>
                  )}
                </>
              )}
              {shown && (mode === 'tree' || shown.fresh < shown.objects) && (
                <span className="fresh">
                  <i />
                  Written by transaction {version}
                </span>
              )}
              {mode === 'tree' && shown && shown.fresh < shown.objects && (
                <span className="shared">
                  <i />
                  Shared by version {version}
                </span>
              )}
            </div>
            <p>
              {shown ? (
                <>
                  Version {version} · <code>{shown.label}</code>
                  <br />
                  {count(shown.bytes, 'byte')} added · {count(shown.fresh, 'new object')} ·{' '}
                  {shown.objects - shown.fresh} shared
                  {mode === 'tree' && !branch && version < versions.length && (
                    <>
                      <br />
                      Later versions are faded.
                    </>
                  )}
                </>
              ) : versions.length ? (
                <>
                  All {count(versions.length, 'version')}.{' '}
                  {mode === 'tree'
                    ? 'Shared objects appear once.'
                    : 'The history list contains every version.'}
                </>
              ) : (
                'The history list is empty.'
              )}
            </p>
            <small>
              {engine ?? 'In memory'} · {count(picture.fileSize, 'byte')}
            </small>
          </ViewInfo>
          <button
            aria-pressed={expanded}
            aria-label={expanded ? 'Exit full screen' : 'Fill the page with this view'}
            title={expanded ? 'Back to the page (Esc)' : 'Fill the page with this view'}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {mode === 'tree' && branches.length > 0 && (
        <div className="viz-branches" role="group" aria-label="Tree navigation">
          <div className="viz-switch">
            <button
              aria-pressed={!whole}
              onClick={() => {
                if (whole && selected !== -1) {
                  if (shown.reads.has(selected) && !picture.slots.has(selected) && selected !== 0)
                    setAnchor(full.boxes[selected].node)
                  else setSelected(-1)
                }
                setWhole(false)
              }}
            >
              Branches
            </button>
            <button aria-pressed={whole} onClick={() => setWhole(true)}>
              Full tree
            </button>
          </div>
          {branch && (
            <>
              <button
                className="box"
                aria-label="Previous branch"
                disabled={!page}
                title="Previous branch (Page Up)"
                onClick={() => goToBranch(page - 1)}
              >
                <ChevronLeft />
              </button>
              <PopupMenu
                label="Go to branch"
                className="branch-picker"
                value={page}
                onSelect={goToBranch}
                items={branchOptions}
              >
                <span>
                  {branchOptions[page].prefix} · {branch.label}
                </span>
              </PopupMenu>
              <button
                className="box"
                aria-label="Next branch"
                disabled={page === branches.length - 1}
                title="Next branch (Page Down)"
                onClick={() => goToBranch(page + 1)}
              >
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      )}
      <div className="viz-stage">
        <svg
          ref={svg}
          className={'viz-canvas' + (dragging ? ' dragging' : '')}
          style={mode === 'tree' ? undefined : { display: 'none' }}
          tabIndex={0}
          role="application"
          aria-label={`${branch ? 'Branch ' + (page + 1) + ' of ' + branches.length : 'The file'} as ${count(layout.boxes.length, 'node')}. Arrow keys move it, plus and minus zoom, zero fits it.`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={keys}
        >
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <TreeArt picture={picture} branch={branch} selected={selected} version={version} />
          </g>
        </svg>
        {mode === 'value' && (
          <pre
            ref={text}
            className="viz-value"
            tabIndex={0}
            aria-label="The stored value as text"
            onClick={pickText}
          >
            <span className="probe" aria-hidden="true" />
            <ValueText
              picture={picture}
              version={version}
              notation={notation}
              columns={columns}
              selected={selected}
            />
          </pre>
        )}
        {inspecting && (
          <aside id="viz-inspector" aria-label="Node inspector" aria-live="polite">
            <div className="viz-row">
              <span>Node details</span>
              <button
                aria-label="Close inspector"
                onClick={() => {
                  setInspecting(false)
                  inspectButton.current!.focus()
                }}
              >
                <X />
              </button>
            </div>
            <div className="viz-detail" key={selected}>
              <NodeDetails picture={picture} selected={selected} mode={mode} />
            </div>
          </aside>
        )}
      </div>
      {playback}
    </div>
  )
}
