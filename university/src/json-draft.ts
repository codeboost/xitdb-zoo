import type { Json } from './disk-tree.ts'

export const examples: { name: string; json: Json; path: string; value: string }[] = [
  {
    name: 'README',
    path: 'people 0 age',
    value: '26',
    json: {
      foo: 'foo',
      bar: 'bar',
      fruits: ['apple', 'pear', 'grape'],
      people: [
        { name: 'Alice', age: 25 },
        { name: 'Bob', age: 42 },
      ],
    },
  },
  {
    name: 'Every type',
    path: 'int',
    value: '8',
    json: {
      text: 'short',
      long: 'longer than eight bytes',
      int: -7,
      float: 2.5,
      yes: true,
      nothing: null,
      list: [],
      map: {},
    },
  },
  { name: '40 items', json: Array.from({ length: 40 }, (_, i) => i * i), path: '3', value: '10' },
  {
    name: 'Nested',
    json: { a: { b: { c: [1, [2, [3, { d: 'deep' }]]] } } },
    path: 'a b c 1 1 1 d',
    value: '"deeper"',
  },
]

// Highlight a draft even while the user is in the middle of typing a string or value.
// Keep punctuation, whitespace and unrecognized text exactly where they were typed.
export function draftTokens(source: string) {
  const parts: { text: string; kind: 'plain' | 'key' | 'string' | 'number' | 'word' }[] = []
  const tokens =
    /"(?:\\[^\n]|[^"\\\n])*"?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g
  let end = 0
  for (const match of source.matchAll(tokens)) {
    if (match.index > end) parts.push({ text: source.slice(end, match.index), kind: 'plain' })
    const text = match[0]
    end = match.index + text.length
    const kind = text.startsWith('"')
      ? /^\s*:/.test(source.slice(end))
        ? 'key'
        : 'string'
      : match[1]
        ? 'word'
        : 'number'
    parts.push({ text, kind })
  }
  if (end < source.length) parts.push({ text: source.slice(end), kind: 'plain' })
  return parts
}

// Validate with the same parser as Commit, then change whitespace only. Serializing the
// parsed value would round large integers, drop duplicate keys and reorder numeric keys.
export function formatDraft(source: string): string {
  JSON.parse(source)
  let depth = 0
  const newline = () => '\n' + '  '.repeat(depth)
  return source.replace(/"(?:\\.|[^"\\])*"|\s+|\[\s*\]|\{\s*\}|[\[\]{},:]/g, (token) => {
    switch (token) {
      case '[':
      case '{':
        depth++
        return token + newline()
      case ']':
      case '}':
        depth--
        return newline() + token
      case ',':
        return ',' + newline()
      case ':':
        return ': '
      default:
        return token.startsWith('"') ? token : token.replace(/\s/g, '')
    }
  })
}
