// Turns the decoded objects into boxes and connectors, parents above children.
import {
  childrenOf,
  itemsOf,
  nodesIn,
  type BlockNode,
  type DiskNode,
  type Step,
} from './disk-tree.ts'

// Green marks hash map structure, orange array list structure, grey the document's own data.
export type Tone = 'map' | 'list' | 'data' | 'empty'
export type Field = { slot: number; text: string; x: number; w: number; tone: Tone }
export type NodeNames = ReadonlyMap<DiskNode, string>
export type Box = {
  name?: string
  node: DiskNode
  // A list can hold its top block in the same visual node.
  block?: BlockNode
  shape?: 'map' | 'set' | 'list'
  title: string
  x: number
  y: number
  w: number
  fields: Field[]
  // Drawn dashed: a value that lives in its parent's slot, not in bytes of its own.
  inSlot: boolean
  tone: Tone
  // The box it was placed under, by index. The top box has -1.
  parent: number
}
// A pointer from one box's field to another box. `shared` marks a pointer to an object
// that an earlier version already pointed to, which is placed under that earlier parent.
export type Edge = {
  field: number
  from: number
  to: number
  shared: boolean
  x1: number
  y1: number
  x2: number
  y2: number
  tone: Tone
}

// The diagram uses a monospaced face, so text widths follow from character counts.
const char = 7.25
const titleChar = 6.65
const cell = 17
const side = 17
export const setPrefix = 20
const gap = 2
export const titleHeight = 18
export const bodyHeight = 28
const rowGap = 34
const columnGap = 16
const hex = (n: number) => n.toString(16).toUpperCase()
const clip = (text: string, max: number) =>
  text.length > max ? text.slice(0, max - 1) + '…' : text
const quoted = (text: string) => '"' + clip(text, 28) + '"'

function shown(node: DiskNode) {
  if (node.kind === 'inline' && node.formatTag === 'kw') return ':' + node.text
  if (node.kind === 'inline')
    return node.type === 'text' && !node.formatTag ? quoted(node.text) : node.text
  if (node.kind === 'block') return node.owner === 'set' ? 'set ↓' : 'map ↓'
  return node.kind === 'list' ? 'list ↓' : node.kind + ' ↓'
}

// A set is drawn in the map's colour: it is the same structure.
const toneOf = (block: BlockNode): Tone => (block.owner === 'list' ? 'list' : 'map')

function slots(block: BlockNode): [string, Tone][] {
  return block.cells.map((slot, i) => [hex(i), slot ? toneOf(block) : 'empty'])
}

function describe(
  node: DiskNode,
  block?: BlockNode,
): {
  shape?: Box['shape']
  title: string
  tone: Tone
  fields: [string, Tone][]
} {
  switch (node.kind) {
    case 'list':
      return {
        title: 'ArrayList · ' + node.count + (node.count === 1 ? ' item' : ' items'),
        tone: 'list',
        shape: 'list',
        fields: block ? slots(block) : [['shared block ↓', 'list']],
      }
    case 'block':
      return {
        title: node.top
          ? { map: 'HashMap', set: 'HashSet', list: 'list block' }[node.owner]
          : 'index block',
        shape: node.top && node.owner !== 'list' ? node.owner : undefined,
        tone: toneOf(node),
        fields: slots(node),
      }
    case 'pair': {
      const key: [string, Tone] = [node.key.kind === 'inline' ? shown(node.key) : 'key ↓', 'map']
      return {
        title: node.owner === 'set' ? 'member' : 'pair',
        tone: 'map',
        fields: node.owner === 'set' ? [key] : [key, [shown(node.value), 'data']],
      }
    }
    case 'bytes':
      return {
        title: 'bytes · ' + node.length + ' B',
        tone: 'data',
        fields: [
          [
            node.formatTag ? clip(node.text, 28) + ' · ' + node.formatTag : quoted(node.text),
            'data',
          ],
        ],
      }
    case 'inline':
      return {
        title:
          (node.type === 'text' ? 'short bytes' : node.type) +
          (node.formatTag ? ' · ' + node.formatTag : ''),
        tone: 'data',
        fields: [[shown(node), 'data']],
      }
    case 'unknown':
      return {
        title: 'tag ' + node.tag,
        tone: 'data',
        fields: [['?', 'data']],
      }
  }
}

// A subtree, measured from the left edge of its own top box. `left` and `right` are its
// outline: the leftmost and rightmost edge on each row below, starting with the top box's row.
type Sub = {
  box: Box
  children: { field: number; sub: Sub; dx: number }[]
  left: number[]
  right: number[]
}

type Link = { from: Box; field: number; to: DiskNode }

// Versions share objects, so the file is not a tree. Each object is placed under the
// first pointer that reaches it, oldest version first. Later pointers become `links`.
function measure(
  node: DiskNode,
  placed: Set<DiskNode>,
  links: Link[],
  shared: Set<BlockNode>,
  names?: NodeNames,
): Sub {
  const block = node.kind === 'list' && !shared.has(node.root) ? node.root : undefined
  const { title, tone, shape, fields: texts } = describe(node, block)
  const widths = texts.map(([text]) =>
    block || node.kind === 'block' ? cell : Math.max(30, Math.ceil(text.length * char) + 16),
  )
  const inner = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1)
  const name = names?.get(node)
  const nameWidth = name ? name.length * 8 + 10 : 0
  const prefix = shape === 'set' ? setPrefix : 0
  const w =
    Math.max(inner, Math.ceil(title.length * (shape ? char : titleChar) + nameWidth)) +
    (shape ? side * 2 : 0) +
    prefix
  let x = (w + prefix - inner) / 2
  const fields = texts.map(([text, fieldTone], i) => {
    // Pair slot zero contains the hash, available in Inspect only.
    const slot = node.kind === 'pair' ? i + 1 : i
    const field = { slot, text, x, w: widths[i], tone: fieldTone }
    x += widths[i] + gap
    return field
  })
  const box: Box = {
    node,
    block,
    shape,
    name,
    title,
    x: 0,
    y: 0,
    w,
    fields,
    inSlot: node.kind === 'inline',
    tone,
    parent: -1,
  }
  const subs: { field: number; sub: Sub }[] = []
  for (const child of childrenOf(block ?? node)) {
    if (placed.has(child.node)) links.push({ from: box, field: child.field, to: child.node })
    else {
      placed.add(child.node)
      subs.push({ field: child.field, sub: measure(child.node, placed, links, shared, names) })
    }
  }
  return arrange(box, subs)
}

function arrange(box: Box, subs: { field: number; sub: Sub }[]): Sub {
  const { w } = box
  if (!subs.length) return { box, children: [], left: [0], right: [w] }

  // Slide each child as far left as the outline of its earlier siblings allows.
  // Subtrees of different depths tuck under one another instead of standing side by side.
  const left: number[] = []
  const right: number[] = []
  const offsets = subs.map(({ sub }) => {
    let offset = 0
    for (let row = 0; row < sub.left.length && row < right.length; row++)
      offset = Math.max(offset, right[row] + columnGap - sub.left[row])
    for (let row = 0; row < sub.left.length; row++) {
      left[row] ??= offset + sub.left[row]
      right[row] = offset + sub.right[row]
    }
    return offset
  })
  // Centre the box over its first and last child.
  const last = subs.length - 1
  const middle = (offsets[0] + subs[0].sub.box.w / 2 + offsets[last] + subs[last].sub.box.w / 2) / 2
  const origin = middle - w / 2
  return {
    box,
    children: subs.map((child, i) => ({ ...child, dx: offsets[i] - origin })),
    left: [0, ...left.map((edge) => edge - origin)],
    right: [w, ...right.map((edge) => edge - origin)],
  }
}

// A shared header can still absorb its block. A block reached separately from
// more than one parent needs its own node so all pointers have a destination.
function measureTree(root: DiskNode, links: Link[], names?: NodeNames) {
  const seen = new Set<BlockNode>()
  const shared = new Set<BlockNode>()
  function track(node: DiskNode | null) {
    if (node?.kind !== 'block' || node.owner !== 'list') return
    if (seen.has(node)) shared.add(node)
    seen.add(node)
  }
  for (const parent of nodesIn(root)) {
    if (parent.kind === 'list') track(parent.root)
    if (parent.kind === 'block' && parent.owner === 'list') parent.cells.forEach(track)
  }
  return measure(root, new Set([root]), links, shared, names)
}

export function layoutTree(root: DiskNode, names?: NodeNames) {
  const links: Link[] = []
  const sub = measureTree(root, links, names)
  return placeTree(sub, links)
}

function placeTree(sub: Sub, links: Link[]) {
  const boxes: Box[] = []
  const edges: Edge[] = []
  const indexOf = new Map<DiskNode, number>()
  function connect(from: Box, field: number, to: Box, shared: boolean) {
    const out = from.fields.find((f) => f.slot === field)!
    edges.push({
      field,
      from: indexOf.get(from.node)!,
      to: indexOf.get(to.node)!,
      shared,
      x1: from.x + out.x + out.w / 2,
      y1: from.y + titleHeight + bodyHeight,
      x2: to.x + to.w / 2,
      y2: to.y,
      tone: to.tone,
    })
  }
  function place(sub: Sub, x: number, level: number, parent: number) {
    // Branch views can share an ancestor but place it differently on each page.
    const box = { ...sub.box }
    box.x = x
    box.y = level * (titleHeight + bodyHeight + rowGap)
    box.parent = parent
    const index = boxes.push(box) - 1
    indexOf.set(box.node, index)
    if (box.block) indexOf.set(box.block, index)
    for (const { field, sub: child, dx } of sub.children) {
      const placed = place(child, x + dx, level + 1, index)
      connect(box, field, placed, false)
    }
    return box
  }
  const edge = Math.min(...sub.left)
  place(sub, -edge, 0, -1)
  for (const { from, field, to } of links)
    connect(boxes[indexOf.get(from.node)!], field, boxes[indexOf.get(to)!], true)
  return {
    boxes,
    indexOf,
    edges,
    width: Math.max(...sub.right) - edge,
    height: sub.left.length * (titleHeight + bodyHeight + rowGap) - rowGap,
  }
}
export type Layout = ReturnType<typeof layoutTree>

// Keep complete subtrees together. Only split a branch that is itself too wide,
// repeating its ancestors so every pointer still starts at the correct slot.
function split(sub: Sub, width: number): Sub[] {
  const fits = (tree: Sub) => Math.max(...tree.right) - Math.min(...tree.left) <= width
  if (fits(sub) || !sub.children.length) return [sub]
  const pages: Sub[] = []
  let group: Sub['children'] = []
  for (const child of sub.children) {
    for (const part of split(child.sub, width)) {
      const next = { ...child, sub: part }
      if (
        group.length &&
        (group.at(-1)!.field === child.field || !fits(arrange(sub.box, [...group, next])))
      ) {
        pages.push(arrange(sub.box, group))
        group = []
      }
      group.push(next)
    }
  }
  pages.push(arrange(sub.box, group))
  return pages
}

// Name a page by the path its leaves have in common, or the range of list items.
function branchLabel({ boxes }: Layout, indexes: Map<DiskNode, number>) {
  function path(index: number) {
    const steps: Step[] = []
    for (let i = index; i >= 0; i = boxes[i].parent) {
      const { node } = boxes[i]
      if (node.kind === 'pair') steps.push(clip(node.key.text, 36))
      if (indexes.has(node)) steps.push(indexes.get(node)!)
    }
    return steps.reverse()
  }
  const first = path(boxes.findIndex(({ node, block }) => !childrenOf(block ?? node).length))
  const last = path(boxes.length - 1)
  let common = 0
  while (common < first.length && first[common] === last[common]) common++
  const label = first.slice(0, common)
  if (typeof first[common] === 'number' && typeof last[common] === 'number')
    label.push(first[common] + '–' + last[common])
  else if (!common && first.length && last.length) label.push(first[0] + ' … ' + last[0])
  return label.join(' / ')
}

// A single version contains a tree. Sharing between versions is shown in the full diagram.
export function branchViews(root: DiskNode, width: number, threshold = width, names?: NodeNames) {
  const links: Link[] = []
  const tree = measureTree(root, links, names)
  if (Math.max(...tree.right) - Math.min(...tree.left) <= threshold) return []
  if (links.length) return [] // Never omit a shared pointer within a document.
  const pages = split(tree, Math.max(width, 16 * cell + 15 * gap + side * 2 + setPrefix)).map(
    (part) => placeTree(part, []),
  )
  const first = new Map<DiskNode, number>()
  const indexes = new Map<DiskNode, number>()
  pages.forEach(({ boxes }, i) => {
    for (const { node } of boxes) {
      if (first.has(node)) continue
      first.set(node, i)
      if (node.kind === 'list') itemsOf(node).forEach((item, index) => indexes.set(item, index))
    }
  })
  return pages.map((layout, i) => {
    const jumps = new Map<DiskNode, Map<number, number>>()
    for (const { node, block } of layout.boxes) {
      for (const { node: child, field } of childrenOf(block ?? node)) {
        if (layout.indexOf.has(child)) continue
        if (!jumps.has(node)) jumps.set(node, new Map())
        jumps.get(node)!.set(field, first.get(child)!)
      }
    }
    return { layout, jumps, label: branchLabel(layout, indexes) || 'Branch ' + (i + 1) }
  })
}

const bytes = (n: number) => n.toLocaleString('en-US') + (n === 1 ? ' byte' : ' bytes')

// What one 9-byte slot holds: a small value itself, or the offset of something bigger.
function inSlot(node: DiskNode) {
  if (node.kind === 'inline')
    return node.type === 'none'
      ? 'empty, which is how null is imported'
      : node.type !== 'text'
        ? 'the ' + node.type + ' ' + node.text + ', held in the slot'
        : node.formatTag
          ? node.text + ', held in the slot as short bytes with the format tag ' + node.formatTag
          : 'the short bytes ' + quoted(node.text) + ', held in the slot'
  const target =
    node.kind === 'list'
      ? 'ArrayList'
      : node.kind !== 'block'
        ? 'byte array'
        : node.owner === 'set'
          ? 'HashSet'
          : 'HashMap'
  return 'offset' in node ? 'a pointer to the ' + target + ' at offset ' + node.offset : 'unknown'
}

// What a selected box stores, in plain sentences.
export function explain(node: DiskNode): { heading: string; facts: string[] } {
  const at = 'offset' in node ? bytes(node.size) + ' at offset ' + node.offset : ''
  switch (node.kind) {
    case 'list':
      return {
        heading: 'ArrayList header · ' + at,
        facts: [
          'Stores the item count, ' +
            node.count +
            ', and the offset of the top block, ' +
            node.root.offset +
            '.',
          'A slot with the array-list tag points here.',
        ],
      }
    case 'block': {
      const used = node.cells.filter(Boolean).length
      const name = !node.top
        ? 'Index block'
        : { map: 'HashMap', set: 'HashSet', list: 'ArrayList' }[node.owner] + ' top block'
      return {
        heading: name + ' · ' + at,
        facts: [
          '16 slots of 9 bytes each. ' + used + (used === 1 ? ' is' : ' are') + ' in use.',
          node.owner === 'map'
            ? 'Four bits of a key’s hash choose the slot. A slot holds a pair or points to a deeper block.'
            : node.owner === 'set'
              ? 'A set is stored as a hash map. Four bits of a member’s hash choose the slot. A slot holds a pair or points to a deeper block.'
              : 'Four bits of an item’s index choose the slot. A slot holds an item or points to a deeper block.',
        ],
      }
    }
    case 'pair':
      return {
        heading:
          (node.owner === 'set'
            ? 'Set member, stored as a key-value pair · '
            : 'Key-value pair · ') + at,
        facts:
          node.owner === 'set'
            ? [
                'Hash ' + node.hash + '.',
                'Key slot, which holds the member: ' + inSlot(node.key) + '.',
                'Value slot: empty. A set only uses the keys.',
              ]
            : [
                'Hash ' + node.hash + '.',
                'Key slot: ' + inSlot(node.key) + '.',
                'Value slot: ' + inSlot(node.value) + '.',
              ],
      }
    case 'bytes':
      return {
        heading: 'Byte array · ' + at,
        facts: [
          'An 8-byte length, then ' +
            bytes(node.length) +
            ' of data' +
            (node.formatTag ? ', then the 2-byte format tag ' + node.formatTag + '.' : '.'),
          clip(node.text, 300),
        ],
      }
    case 'inline':
      return {
        heading:
          (node.type === 'none'
            ? 'Empty slot'
            : node.type === 'text'
              ? 'Short bytes'
              : node.type === 'float'
                ? 'Float'
                : 'Integer') + ' · stored inside the parent’s slot',
        facts: [
          node.type === 'none'
            ? 'JSON null is imported as a slot with no tag and no value.'
            : node.formatTag === 'bl'
              ? 'xitdb has no boolean type. The importer stores ' +
                node.text +
                ' as bytes with the format tag bl.'
              : node.type === 'text'
                ? 'Up to 8 bytes fit in the slot’s value: ' + quoted(node.text) + '.'
                : 'The slot’s 8-byte value is the number ' + node.text + '.',
          'It takes no bytes of its own in the file.',
        ],
      }
    case 'unknown':
      return {
        heading: 'Tag ' + node.tag,
        facts: ['The visualizer does not decode this type.'],
      }
  }
}
