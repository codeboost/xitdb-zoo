import { useEffect, useMemo, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'
import { pointOf } from './animals.ts'
import {
  childrenOf,
  itemsOf,
  nodesIn,
  type DiskNode,
  type ListNode,
} from '../university/src/disk-tree.ts'
import { lessonPath } from '../university/src/code-program.ts'
import type { LiveFile } from './live-file.ts'
import { Sculpture } from './sculpture.tsx'
import { Timeline, VersionLine } from './timeline.tsx'

const number = (n: number) => n.toLocaleString('en-US')
type Stored = Extract<DiskNode, { offset: number }>
const stored = (node: DiskNode): node is Stored => 'offset' in node
const isPosition = (text: string) => /^\d+,\d+,\d+$/.test(text)

// The block positions stored in an object or anywhere below it.
function positionsIn(node: DiskNode): string[] {
  if (node.kind === 'pair' && isPosition(node.key.text)) return [node.key.text]
  if (node.kind === 'pair' || node.kind === 'block')
    return childrenOf(node).flatMap((child) => positionsIn(child.node))
  return []
}

function describe(node: Stored) {
  const size = number(node.size) + ' bytes'
  if (node.kind === 'pair')
    return isPosition(node.key.text)
      ? `The block at ${node.key.text}. ${size}: a hash, a position and a color.`
      : `The “${node.key.text}” entry of a version. ${size}.`
  if (node.kind === 'list') return `The start of the history list. ${size}.`
  if (node.kind === 'block' && node.owner === 'list')
    return `Part of the history: up to 16 pointers to versions. ${size}.`
  if (node.kind === 'block') return `An index block: 16 slots that lead to entries. ${size}.`
  return `Text that was too long to fit in a slot. ${size}.`
}

const rows = 78

export function FileMap({
  file,
  at,
  seek,
}: {
  file: LiveFile
  at: number
  seek: (at: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [pointed, setPointed] = useState<{ node?: Stored; key?: string; old?: boolean }>({})
  const tree = file.tree()
  const total = file.size
  const { all, used, copies } = useMemo(() => {
    const all = nodesIn(tree).filter(stored)
    const versions = itemsOf(tree).map((version) => nodesIn(version).filter(stored))
    return {
      all,
      used: versions.map((nodes) => new Set(nodes)),
      copies: versions.map((nodes) => nodes.reduce((sum, { size }) => sum + size, 0)),
    }
  }, [tree])
  const { start, end, change } = file.versions[at]
  const { blocks, animal } = file.at(at)
  const mine = used[at]
  const shared = [...mine].filter(({ offset }) => offset < start)
  const sharedBytes = shared.reduce((sum, { size }) => sum + size, 0)
  const full = copies.reduce((sum, size) => sum + size, 0)

  // Point at a block of the animal to see the objects a read passes on its way there.
  const route = useMemo(() => {
    if (!pointed.key || !blocks.has(pointed.key)) return []
    return lessonPath(tree as ListNode, `v${at + 1}.blocks.${pointed.key}`).filter(stored)
  }, [pointed.key, tree, at])
  const lit = useMemo(
    () =>
      pointed.node && mine.has(pointed.node) ? positionsIn(pointed.node) : [],
    [pointed.node, mine],
  )
  const marked = pointed.key ? route : pointed.node ? [pointed.node] : []
  const perRow = Math.max(300, Math.ceil(total / rows))

  useEffect(() => {
    const element = canvas.current!
    function draw() {
      const ratio = Math.min(3, devicePixelRatio || 1)
      const { clientWidth: width, clientHeight: height } = element
      element.width = width * ratio
      element.height = height * ratio
      const c = element.getContext('2d')!
      c.scale(ratio, ratio)
      const style = getComputedStyle(element)
      const colors = Object.fromEntries(
        ['fresh', 'shared', 'other', 'later', 'old', 'mark'].map((name) => [
          name,
          style.getPropertyValue('--map-' + name),
        ]),
      )
      const x = width / perRow
      const y = height / rows
      const fill = (node: Stored, color: string, gap: number) => {
        c.fillStyle = color
        // An object can run past the end of a row and continue on the next.
        let from = node.offset
        const to = node.offset + node.size
        while (from < to) {
          const row = Math.floor(from / perRow)
          const stop = Math.min(to, (row + 1) * perRow)
          const left = (from - row * perRow) * x
          const last = stop === to ? gap : 0
          c.fillRect(left, row * y + gap / 2, Math.max(1, (stop - from) * x - last), y - gap)
          from = stop
        }
      }
      // Whatever no version reaches today: the file's header, and the history list as it was
      // before each later version.
      const last = total - Math.floor(total / perRow) * perRow
      c.fillStyle = colors.old
      for (let row = 0; row < Math.ceil(total / perRow); row++)
        c.fillRect(0, row * y + 0.5, ((row + 1) * perRow > total ? last : perRow) * x, y - 1)
      for (const node of all)
        fill(
          node,
          mine.has(node)
            ? node.offset >= start
              ? colors.fresh
              : colors.shared
            : node.offset >= end
              ? colors.later
              : colors.other,
          1,
        )
      for (const node of marked) fill(node, colors.mark, 0)
    }
    draw()
    const resize = new ResizeObserver(draw)
    resize.observe(element)
    const theme = new MutationObserver(draw)
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      theme.disconnect()
    }
  }, [all, mine, start, end, marked, perRow, total])

  function pull(key: string) {
    setPointed({})
    file.edit(at, new Map([[key, null]]))
    seek(file.count - 1)
  }
  // The highest block, which is always in plain sight.
  const highest = [...blocks.keys()].reduce(
    (best, key) => (pointOf(key).z > pointOf(best).z ? key : best),
    '0,0,-1',
  )
  const readBytes = route.reduce((sum, { size }) => sum + size, 0)
  const note = pointed.key
    ? route.length
      ? `To read this block, xitdb visits ${route.length} objects: ${number(readBytes)} of the file’s ${number(total)} bytes.`
      : ''
    : pointed.node
      ? describe(pointed.node)
      : pointed.old
        ? 'The file’s header, or the history list as it was before a later version. Nothing gets erased, not even this.'
        : 'Point at a block of the animal, or at any part of the file.'
  return (
    <section className="split map-section">
      <div className="split-words">
        <h2>Old versions cost next to nothing</h2>
        <p>
          This is the file on the right, from its first byte to its last. “{change}” wrote{' '}
          {number(end - start)} bytes
          {sharedBytes * 5 > end - start
            ? ` and reused ${number(sharedBytes)} bytes that were already there.`
            : '. It touched nearly every block, so there was little to reuse. Most changes are smaller: pull out a single block and compare.'}
        </p>
        <p>
          A new version copies only the path to what changed and points at the rest. That’s how{' '}
          {file.count} versions fit in {number(total)} bytes. Saving a full copy each time would have
          taken {number(full)}.
        </p>
        <button className="secondary" disabled={blocks.size < 2} onClick={() => pull(highest)}>
          <Eraser /> Pull out one block
        </button>
        <div className="map-animal">
          <Sculpture
            blocks={blocks}
            tool="remove"
            onRemove={pull}
            lit={lit}
            label={`The ${animal} in version ${at + 1}`}
            onPoint={(key) => setPointed(key ? { key } : {})}
          />
        </div>
      </div>
      <figure className="file-map">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`The ${number(total)} bytes of the file. Version ${at + 1} wrote ${number(end - start)} of them and shares ${number(sharedBytes)}.`}
          onPointerMove={(event) => {
            const box = canvas.current!.getBoundingClientRect()
            const row = Math.floor(((event.clientY - box.top) / box.height) * rows)
            const offset = (row + (event.clientX - box.left) / box.width) * perRow
            const node = all.find((each) => offset >= each.offset && offset < each.offset + each.size)
            const old = !node && offset < total
            if (node !== pointed.node || old !== !!pointed.old || pointed.key)
              setPointed({ node, old })
          }}
          onPointerLeave={() => setPointed({})}
        />
        <p className="map-note">{note}</p>
        <figcaption>
          <ul className="map-legend">
            <li className="fresh">Written by this version</li>
            <li className="shared">Shared with earlier versions</li>
            <li className="other">Used by other versions</li>
            <li className="old">Earlier history lists</li>
          </ul>
        </figcaption>
        <Timeline versions={file.versions} at={at} onSeek={seek} />
        <VersionLine versions={file.versions} at={at} />
      </figure>
    </section>
  )
}
