// Prints what the database stores as text, using tokens a page
// can colour. Each token remembers the stored object it came from.
import { itemsOf, pairsOf, type DiskNode, type ListNode } from './disk-tree.ts'

// `typed` names each structure, as in Map{"a": ArrayList[1, 2]}. Map is a xitdb HashMap.
// `edn` is what a Clojure reader would print: {"a" [1 2]}. A hash set is Set{1, 2} or #{1 2}.
// `json` uses arrays for sets, string keys for keywords, and no comments.
export type Notation = 'typed' | 'edn' | 'json'
export type Token = {
  text: string
  kind: 'map' | 'list' | 'key' | 'string' | 'number' | 'word' | 'punct' | 'comment' | 'space'
  // The stored object this text stands for. A value held in a pair's slot goes with the pair.
  node?: DiskNode
  // On a comment that introduces a version in the history list.
  version?: number
}
type Entry = { lead: Token[]; value: DiskNode; owner: DiskNode }
type Shape = { tone: 'map' | 'list'; open: string; close: string; gap: string; entries: Entry[] }

function printer(notation: Notation, columns: number) {
  const typed = notation === 'typed'
  const edn = notation === 'edn'
  const json = notation === 'json'
  const lines: Token[][] = [[]]
  const push = (...tokens: Token[]) => void lines[lines.length - 1].push(...tokens)
  const newline = (indent: number) =>
    void lines.push(indent ? [{ text: ' '.repeat(indent), kind: 'space' }] : [])
  const comment = (text: string, version?: number): Token => ({
    text: (typed ? '// ' : '; ') + text,
    kind: 'comment',
    version,
  })
  const shapes = new Map<DiskNode, Shape | null>()
  const widths = new Map<DiskNode, number>()

  function shapeOf(node: DiskNode) {
    let shape = shapes.get(node)
    if (shape !== undefined) return shape
    shape = null
    if (node.kind === 'block' && node.owner === 'set')
      shape = {
        tone: json ? 'list' : 'map',
        open: json ? '[' : typed ? 'Set{' : '#{',
        close: json ? ']' : '}',
        gap: edn ? ' ' : ', ',
        // A member lives in its pair's key slot.
        entries: pairsOf(node).map((pair) => ({ lead: [], value: pair.key, owner: pair })),
      }
    else if (node.kind === 'block')
      shape = {
        tone: 'map',
        open: typed ? 'Map{' : '{',
        close: '}',
        gap: ', ',
        entries: pairsOf(node).map((pair) => ({
          lead: [
            {
              text:
                !json && pair.key.formatTag === 'kw'
                  ? ':' + pair.key.text
                  : JSON.stringify(pair.key.text),
              kind: 'key',
              node: pair,
            },
            { text: edn ? ' ' : ': ', kind: 'punct' },
          ],
          value: pair.value,
          owner: pair.value.kind === 'inline' ? pair : pair.value,
        })),
      }
    else if (node.kind === 'list')
      shape = {
        tone: 'list',
        open: typed ? 'ArrayList[' : '[',
        close: ']',
        gap: edn ? ' ' : ', ',
        entries: itemsOf(node).map((item) => ({ lead: [], value: item, owner: item })),
      }
    shapes.set(node, shape)
    return shape
  }
  function scalar(node: DiskNode, owner: DiskNode): Token {
    if (node.kind !== 'inline' && node.kind !== 'bytes')
      return { text: json ? 'null' : '?', kind: 'word', node: owner }
    if (node.kind === 'inline' && node.type === 'none')
      return { text: edn ? 'nil' : 'null', kind: 'word', node: owner }
    if (
      json &&
      node.kind === 'inline' &&
      node.type === 'float' &&
      !Number.isFinite(Number(node.text))
    )
      return { text: 'null', kind: 'word', node: owner }
    if (node.formatTag === 'bl') return { text: node.text, kind: 'word', node: owner }
    return node.kind === 'inline' && node.type !== 'text'
      ? { text: node.text, kind: 'number', node: owner }
      : { text: JSON.stringify(node.text), kind: 'string', node: owner }
  }
  const leadWidth = (entry: Entry) => entry.lead.reduce((sum, token) => sum + token.text.length, 0)
  // How wide a value is when it is printed on one line.
  function width(node: DiskNode): number {
    let known = widths.get(node)
    if (known !== undefined) return known
    const shape = shapeOf(node)
    known = !shape
      ? scalar(node, node).text.length
      : shape.entries.reduce(
          (sum, entry) => sum + leadWidth(entry) + width(entry.value),
          shape.open.length + shape.close.length + shape.gap.length * (shape.entries.length - 1),
        )
    widths.set(node, known)
    return known
  }
  function flat(node: DiskNode, owner: DiskNode) {
    const shape = shapeOf(node)
    if (!shape) return push(scalar(node, owner))
    push({ text: shape.open, kind: shape.tone, node })
    shape.entries.forEach((entry, i) => {
      if (i) push({ text: shape.gap, kind: 'punct' })
      push(...entry.lead)
      flat(entry.value, entry.owner)
    })
    push({ text: shape.close, kind: shape.tone, node })
  }
  // `indent` is where the current line starts, `column` where this value starts on it,
  // and `reserve` the room to keep after it for a comma or closing brackets.
  function write(node: DiskNode, owner: DiskNode, indent: number, column: number, reserve: number) {
    const shape = shapeOf(node)
    if (!shape || !shape.entries.length || column + width(node) + reserve <= columns)
      return flat(node, owner)
    // Typed notation breaks like JSON. EDN hangs entries under the first, as Clojure prints.
    const inner = edn ? column + 1 : indent + 2
    push({ text: shape.open, kind: shape.tone, node })
    shape.entries.forEach((entry, i) => {
      const last = i === shape.entries.length - 1
      if (!edn || i) newline(inner)
      push(...entry.lead)
      const after = edn ? (last ? 1 + reserve : 0) : last ? 0 : 1
      write(entry.value, entry.owner, inner, inner + leadWidth(entry), after)
      if (!edn && !last) push({ text: ',', kind: 'punct' })
    })
    if (!edn) newline(indent)
    push({ text: shape.close, kind: shape.tone, node })
  }
  return { typed, lines, push, newline, comment, flat, write }
}

// One value, under an optional comment line.
export function printValue(node: DiskNode, notation: Notation, columns = 80, note = '') {
  const page = printer(notation, columns)
  if (note && notation !== 'json') {
    page.push(page.comment(note))
    page.newline(0)
  }
  page.write(node, node, 0, 0, 0)
  return page.lines
}

// The history list has a comment above each version in notations that allow comments.
export function printHistory(
  list: ListNode,
  notes: string[],
  notation: Notation,
  columns = 80,
  name?: string,
) {
  if (notation === 'json') return printValue(list, notation, columns)
  const page = printer(notation, columns)
  if (name) {
    page.push(page.comment(name))
    page.newline(0)
  }
  const moments = itemsOf(list)
  if (!moments.length) {
    page.flat(list, list)
    page.push({ text: ' ', kind: 'space' }, page.comment('the history list has no versions yet'))
    return page.lines
  }
  const inner = page.typed ? 2 : 1
  page.push({ text: page.typed ? 'ArrayList[' : '[', kind: 'list', node: list })
  moments.forEach((moment, i) => {
    const last = i === moments.length - 1
    page.newline(inner)
    page.push(page.comment(`version ${i + 1} · ${notes[i] ?? ''}`, i + 1))
    page.newline(inner)
    page.write(moment, moment, inner, inner, page.typed && !last ? 1 : 0)
    if (page.typed && !last) page.push({ text: ',', kind: 'punct' })
  })
  page.newline(0)
  page.push({ text: ']', kind: 'list', node: list })
  return page.lines
}

export const textOf = (lines: Token[][]) =>
  lines.map((line) => line.map((token) => token.text).join('')).join('\n')
