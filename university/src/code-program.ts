import type { Database } from 'xitdb'
import { routeTo, type BlockNode, type DiskNode, type ListNode } from './disk-tree.ts'

type Binding = { step: number; name: string; target: string }

export type CodeLine = { text: string; step?: number }
export type Snapshot = {
  db: Database
  ends: number[]
  output: Partial<Record<string, number | string>>
}
export type Program = {
  language: string
  engine: string
  setup: string
  prose?: (string | undefined)[]
  bindings?: Binding[]
  checkpoints: number[]
  blocks: CodeLine[][]
  run: (step: number) => Snapshot
}
export type CodeLesson = {
  title: string
  intro: string
  sections: { title: string; prose: string }[]
  versions: string[]
  steps: { message: string; preview?: boolean; version?: number; path?: string }[]
  programs: Program[]
}

// Extract the actual compiled example, leaving out only the replay guards and
// instrumentation. Step numbers identify the same operations across languages.
export function listing(source: string) {
  const blocks: CodeLine[][] = []
  const bindings: Binding[] = []
  const setup: string[] = []
  const checkpoints = [0]
  for (const match of source.matchAll(
    /^([ \t]*)(?:\/\/|;;) (block|setup)\r?\n([\s\S]*?)^\1(?:\/\/|;;) end\s*$/gm,
  )) {
    const lines = match[3]
      .trimEnd()
      .split(/\r?\n/)
      .map((line) => line.slice(match[1].length))
      .filter(
        (line) => !/(?:\/\/|;;) hide$/.test(line) && !line.trimStart().startsWith('if (stop '),
      )
    const setupBlock = match[2] === 'setup'
    const code = lines.map((line): CodeLine => {
      const tag = line.match(/\s*(?:\/\/|;;) @(\d+)(?:-(\d+))?(?: (root|v[1-9]\d*(?:\.[\w-]+)*))?$/)
      if (!tag) return { text: line }
      const first = Number(tag[1])
      const end = Number(tag[2] ?? tag[1])
      if (first !== (setupBlock ? 0 : checkpoints.at(-1)! + 1) || end < first)
        throw new Error('Out-of-order example step ' + first)
      if (!setupBlock) checkpoints.push(end)
      const step = checkpoints.length - 1
      const text = line.slice(0, tag.index)
      // Only annotated declarations name a stored object. A slot or count is not a list.
      if (tag[3]) {
        const name =
          text.match(/^\s*(?:const|var|let|final \w+)\s+(\w+)\s*=/)?.[1] ??
          // In C++ the type sits between, and a constructor call can take the place of =.
          text.match(/^\s*(?:const )?[A-Z]\w* (\w+)(?: =|\()/)?.[1] ??
          text.match(/^\s*\(def\s+([\w-]+)\s/)?.[1]
        if (!name) throw new Error('Expected a declaration at step ' + step)
        const target = tag[3]
        bindings.push({ step, name, target })
      }
      return { text, step }
    })
    if (setupBlock) setup.push(...code.map((line) => line.text))
    else blocks.push(code)
  }
  return { setup: setup.join('\n'), blocks, bindings, checkpoints }
}

// History keeps shared lesson checkpoints. One expression can cover several
// checkpoints, so skip adjacent visits that would show the same expression.
export function playback(
  { checkpoints }: Pick<Program, 'checkpoints'>,
  { stops, index }: { stops: number[]; index: number },
) {
  const localStep = (i: number) => checkpoints.findIndex((end) => end >= stops[i])
  const step = localStep(index)
  function neighbor(direction: number) {
    for (let i = index + direction; i >= 0 && i < stops.length; i += direction) {
      if (localStep(i) !== step) return i
    }
  }
  return {
    step,
    last: checkpoints.length - 1,
    checkpoint: checkpoints[step],
    previous: neighbor(-1),
    next: neighbor(1),
  }
}

// Bindings and step highlights refer to a history entry followed by keys and indexes.
// An inline map value shares its box with the pair that stores it.
export function lessonPath(root: ListNode, path: string): DiskNode[] {
  if (path === 'root') return [root]
  const [version, ...keys] = path.split('.')
  const index = Number(version.slice(1)) - 1
  if (index < 0 || index >= root.count) throw new Error('Missing version in ' + path)
  const route = routeTo(root, index)
  for (const key of keys) {
    const node = route.at(-1)!
    if (node.kind === 'list' && Number(key) < node.count) {
      route.push(...routeTo(node, Number(key)).slice(1))
    } else if (node.kind === 'block' && node.owner === 'map') {
      const match = mapRoute(node, key)
      if (!match) throw new Error('Missing key in ' + path)
      route.push(...match)
    } else throw new Error('Invalid path ' + path)
  }
  return route
}

function mapRoute(block: BlockNode, key: string): DiskNode[] | undefined {
  for (const cell of block.cells) {
    if (cell?.kind === 'pair' && cell.key.text === key)
      return cell.value.kind === 'inline' ? [cell] : [cell, cell.value]
    if (cell?.kind === 'block') {
      const rest = mapRoute(cell, key)
      if (rest) return [cell, ...rest]
    }
  }
}

// Resolve against each replay's decoded objects. Their offsets can change after a commit.
export function variableNames(root: ListNode, step: number, bindings: Binding[] = []) {
  const names = new Map<DiskNode, string>()
  for (const binding of bindings) {
    if (binding.step > step) continue
    const node = lessonPath(root, binding.target).at(-1)
    if (!node) throw new Error('Missing history entry for ' + binding.name)
    const previous = names.get(node)
    names.set(node, previous ? previous + ', ' + binding.name : binding.name)
  }
  return names
}
