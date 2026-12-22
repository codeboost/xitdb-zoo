// The values the matrix stores, and the text form that the runner and the drivers share.
//
//   u5  i-5  f<16 hex digits>        an unsigned integer, a signed one, the bits of a double
//   b<hex>  t<4 hex digits>:<hex>    bytes, and bytes with a two-byte format tag
//   r<length>                        that many letters, a to z over and over
//   nil
//   [v,v]  l[v,v]                    array list, linked array list
//   {k=v,k=v}  c{…}  o{…}            hash map, counted hash map, sorted map. Keys are hex.
//   #{v,v}  c#{…}  o#{…}             the same three as sets
//
// Drivers also print these, when they read:
//
//   n5  m{…}  m#{…}                  an integer, a map or a set of a kind the API doesn’t tell
//   h<length>:<sha1>                 more than 64 bytes
//   !<message>                       a value that could not be read
import { createHash } from 'node:crypto'

export type Collection = { kind: string; items: Value[] } | { kind: string; entries: Map<string, Value> }
export type Value = string | Collection

const hex = (bytes: Uint8Array | string) => Buffer.from(bytes as string).toString('hex')

export const u = (n: bigint | number) => 'u' + n
export const i = (n: bigint | number) => 'i' + n
export function f(n: number) {
  const bytes = Buffer.alloc(8)
  bytes.writeDoubleBE(n)
  return 'f' + hex(bytes)
}
export const text = (s: string) => 'b' + hex(s)
export const bytes = (...values: number[]) => 'b' + hex(Uint8Array.from(values))
export const tagged = (tag: string, s: string) => 't' + hex(tag) + ':' + hex(s)
export const letters = (length: number) => 'r' + length
export const nil = 'nil'
export const list = (items: Value[]): Value => ({ kind: '[', items })
export const linked = (items: Value[]): Value => ({ kind: 'l[', items })
const maps = (kind: string) => (entries: Record<string, Value> | [string, Value][]): Value => ({
  kind,
  entries: new Map(
    (Array.isArray(entries) ? entries : Object.entries(entries)).map(([k, v]) => [hex(k), v]),
  ),
})
const sets = (kind: string) => (members: string[]): Value => ({ kind, items: members.map(text) })
export const map = maps('{')
export const counted = maps('c{')
export const sorted = maps('o{')
export const set = sets('#{')
export const countedSet = sets('c#{')
export const sortedSet = sets('o#{')

export function print(value: Value): string {
  if (typeof value === 'string') return value
  const parts =
    'items' in value
      ? value.items.map(print)
      : [...value.entries].map(([key, each]) => key + '=' + print(each))
  return value.kind + parts.join() + (value.kind.endsWith('[') ? ']' : '}')
}

export function parse(source: string): Value {
  let at = 0
  function value(): Value {
    const start = at
    while (at < source.length && !'[{,]}='.includes(source[at])) at++
    if (source[at] !== '[' && source[at] !== '{') return source.slice(start, at)
    const kind = source.slice(start, ++at)
    const items: Value[] = []
    const entries = new Map<string, Value>()
    const keyed = kind.endsWith('{') && !kind.includes('#')
    while (source[at] !== ']' && source[at] !== '}') {
      if (at >= source.length) throw new Error('A value ends too early')
      if (source[at] === ',') at++
      const item = value()
      if (!keyed) items.push(item)
      else {
        at++
        // A key can show up twice in a damaged map. Keep both, so that it gets noticed.
        entries.set(entries.has(item as string) ? item + '’' : (item as string), value())
      }
    }
    at++
    return keyed ? { kind, entries } : { kind, items }
  }
  const result = value()
  if (at !== source.length) throw new Error('Unexpected text after a value')
  return result
}

const sha1 = (bytes: Uint8Array) => createHash('sha1').update(bytes).digest('hex')
// Long bytes are compared by their hash.
function digest(value: string) {
  if (value[0] !== 'r' && value[0] !== 'b') return value
  const content =
    value[0] === 'r'
      ? Buffer.from(Uint8Array.from({ length: Number(value.slice(1)) }, (_, i) => 97 + (i % 26)))
      : Buffer.from(value.slice(1), 'hex')
  return content.length > 64 ? `h${content.length}:${sha1(content)}` : 'b' + content.toString('hex')
}

const names: Record<string, string> = {
  '[': 'an array list',
  'l[': 'a linked array list',
  '{': 'a hash map',
  'c{': 'a counted hash map',
  'o{': 'a sorted map',
  'm{': 'a map',
  '#{': 'a hash set',
  'c#{': 'a counted hash set',
  'o#{': 'a sorted set',
  'm#{': 'a set',
}
function describe(value: Value): string {
  if (typeof value !== 'string') return names[value.kind] ?? value.kind
  const body = value.slice(1)
  if (value === 'nil') return 'nil'
  if (value[0] === 'f') return String(Buffer.from(body, 'hex').readDoubleBE())
  if (value[0] === 'h') return body.split(':')[0] + ' other bytes'
  if (value[0] === 't') {
    const [tag, bytes] = body.split(':')
    return `${describe('b' + bytes)} with the tag “${Buffer.from(tag, 'hex')}”`
  }
  if (value[0] === 'b') {
    const text = Buffer.from(body, 'hex').toString()
    return Buffer.from(text).toString('hex') === body && !/[\0-\x1f]/.test(text)
      ? `“${text}”`
      : body.length > 32
        ? body.length / 2 + ' bytes of binary data'
        : 'the bytes ' + (body.match(/../g) ?? []).join(' ')
  }
  return body
}
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

// Says in words what is different about the value that was read, or returns null.
export function difference(expected: Value, actual: Value, where = 'the document'): string | null {
  const wrong = (is: string, should: string) => `${where} should be ${should}, but reads as ${is}.`
  if (typeof actual === 'string' && actual[0] === '!') {
    const failure = actual.slice(1)
    if (failure === 'found only by listing')
      return `${where} is there when you list everything, but looking it up doesn’t find it.`
    if (failure.startsWith('count says')) return `${where} has a wrong count: ${failure.slice(11)}.`
    return `reading ${where} stops with “${failure}”.`
  }
  if (typeof expected === 'string' || typeof actual === 'string') {
    if (typeof expected === 'string' && typeof actual === 'string') {
      const should = digest(expected)
      const same = actual[0] === 'n' && actual !== 'nil' ? 'n' + should.slice(1) : should
      if (same === actual) return null
      // The same number, so say what else is different about it.
      if (/^[ui]/.test(should) && /^[ui]/.test(actual) && should.slice(1) === actual.slice(1)) {
        const kind = (value: string) => (value[0] === 'u' ? 'an unsigned ' : 'a signed ') + value.slice(1)
        return wrong(kind(actual), kind(should))
      }
      return wrong(describe(actual), describe(should))
    }
    return wrong(describe(actual), describe(expected))
  }
  const vague = actual.kind[0] === 'm'
  const plain = (kind: string) => kind.replace(/^c/, '')
  if (vague ? 'm' + plain(expected.kind) !== actual.kind : expected.kind !== actual.kind)
    return wrong(describe(actual), describe(expected))
  const inside = where === 'the document' ? '' : where + ', '
  if ('entries' in expected && 'entries' in actual) {
    const keys = (value: typeof expected) =>
      expected.kind === 'o{' && value === actual
        ? [...value.entries.keys()]
        : [...value.entries.keys()].sort(order)
    const should = keys(expected)
    const is = keys(actual)
    const name = (key: string) => inside + 'key ' + describe('b' + key)
    for (const key of should) if (!actual.entries.has(key)) return `${name(key)} is missing.`
    for (const key of is)
      if (!expected.entries.has(key))
        return key.endsWith('’')
          ? `${name(key.slice(0, -1))} is there twice.`
          : `${name(key)} should not be there.`
    if (should.join() !== is.join()) return `${where} is not in key order.`
    for (const key of should) {
      const found = difference(expected.entries.get(key)!, actual.entries.get(key)!, name(key))
      if (found) return found
    }
    return null
  }
  if (!('items' in expected) || !('items' in actual)) return wrong('something else', 'a collection')
  const isSet = expected.kind.includes('#')
  let should = expected.items
  let is = actual.items
  if (isSet) {
    should = [...should].sort((a, b) => order(a as string, b as string))
    if (expected.kind !== 'o#{') is = [...is].sort((a, b) => order(a as string, b as string))
  }
  if (should.length !== is.length)
    return `${where} should have ${should.length} items, but has ${is.length}.`
  for (const [n, item] of should.entries()) {
    const found = difference(item, is[n], isSet ? inside + 'a member' : `${inside}item ${n}`)
    if (found) return found
  }
  return null
}
