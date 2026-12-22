// What the matrix stores and changes. Each case is written by every language, read by every
// language, then changed by every language and read again by all of them.
import {
  bytes, counted, countedSet, f, i, letters, linked, list, map, nil, print, set, sorted,
  sortedSet, tagged, text, u, type Collection, type Value,
} from './values.ts'

export type Path = (string | number)[]
export type Operation =
  // Set a map entry, a list item, or with an empty path the whole document.
  | ['put', Path, Value]
  // Append to a list, or add a member to a set.
  | ['add', Path, Value]
  | ['insert', Path, number, Value]
  // Remove a map entry or a list item.
  | ['remove', Path]
  | ['drop', Path, Value] // a member of a set
  | ['keep', Path, number, number] // only this many items from here
  | ['join', Path, Path] // the second list goes behind the first
  | ['copy', Path, Path] // the value at the first path, also at the second
  | ['undo', number] // a transaction of its own
  | ['compact'] // into a new file
export type Transaction = Operation[]
export type Case = {
  id: string
  group: 'Values' | 'Collections' | 'Whole files'
  title: string
  about: string
  create: Transaction[]
  change: Transaction[]
  // Only this language writes the case.
  only?: 'Clojure'
}

const numbers = (n: number, make: (n: number) => Value) =>
  Array.from({ length: n }, (_, n) => make(n))
const keys = (n: number, make: (n: number) => Value = (n) => i(n)): [string, Value][] => [
  ...Array.from({ length: n }, (_, n): [string, Value] => ['key ' + n, make(n)]),
  ['țară', text('Moldova')],
  ['🦎', text('gecko')],
]
const words = (n: number) => Array.from({ length: n }, (_, i) => 'member ' + i)
const write = (value: Value): Transaction[] => [[['put', [], value]]]

export const cases: Case[] = [
  {
    id: 'integers',
    group: 'Values',
    title: 'Integers',
    about: 'Signed integers that a double can hold.',
    create: write(sorted({ zero: i(0), age: i(42), below: i(-7), far: i(-(2n ** 53n)) })),
    change: [[['put', ['age'], i(43)], ['put', ['new'], i(1)]]],
  },
  {
    id: 'unsigned',
    group: 'Values',
    title: 'Unsigned integers',
    about: 'Unsigned integers that a double can hold. The change adds a signed one next to them.',
    create: write(sorted({ zero: u(0), age: u(42) })),
    change: [[['put', ['new'], i(1)]]],
  },
  {
    id: 'unsigned-update',
    group: 'Values',
    title: 'Updating an unsigned integer',
    about: 'The change replaces an unsigned integer. It has to stay unsigned, or the program that wrote it can’t read it any more.',
    create: write(sorted({ zero: u(0), age: u(42) })),
    change: [[['put', ['age'], u(43)]]],
  },
  {
    id: 'signed-64',
    group: 'Values',
    title: 'Signed 64-bit integers',
    about: 'The smallest and largest signed integers, and one just past what a double can hold. The change adds a small one.',
    create: write(sorted({ min: i(-(2n ** 63n)), max: i(2n ** 63n - 1n), odd: i(2n ** 53n + 1n) })),
    change: [[['put', ['new'], i(1)]]],
  },
  {
    id: 'unsigned-64',
    group: 'Values',
    title: 'Unsigned 64-bit integers',
    about: 'Unsigned integers that need the 64th bit. The change adds a small number next to them.',
    create: write(sorted({ max: u(2n ** 64n - 1n), half: u(2n ** 63n) })),
    change: [[['put', ['new'], i(1)]]],
  },
  {
    id: 'floats',
    group: 'Values',
    title: 'Floats',
    about: 'Doubles, bit for bit. They include negative zero and infinity.',
    create: write(list([1.5, -0.1, 1e300, 5e-324, -0, Infinity].map(f))),
    change: [[['put', [1], f(0.2)], ['add', [], f(Math.PI)]]],
  },
  {
    id: 'text',
    group: 'Values',
    title: 'Text',
    about: 'Text around the 8 bytes that fit in a slot, and keys and values in many scripts.',
    create: write(
      sorted({
        empty: text(''),
        eight: text('12345678'),
        nine: text('123456789'),
        long: text('Nothing is overwritten. '.repeat(20)),
        țară: text('Ștefan, mănâncă și tu'),
        страна: text('Ёжик в тумане'),
        '🦎': text('a gecko 🦎 and 日本語'),
      }),
    ),
    change: [
      [['put', ['țară'], text('Moldova 🇲🇩')], ['put', ['🐙'], text('октопус')], ['remove', ['nine']]],
    ],
  },
  {
    id: 'large',
    group: 'Values',
    title: 'A large value',
    about: 'One megabyte of text under a single key.',
    create: write(sorted({ large: letters(1_000_000), small: text('x') })),
    change: [[['put', ['small'], text('y')], ['put', ['second'], letters(100_000)]]],
  },
  {
    id: 'binary',
    group: 'Values',
    title: 'Binary data',
    about: 'Bytes that are not text, with zeros in them. The change adds text next to them.',
    create: write(sorted({ short: bytes(0, 255, 0), long: bytes(...Array.from({ length: 60 }, (_, i) => i * 4)) })),
    change: [[['put', ['new'], text('text')]]],
  },
  {
    id: 'tags',
    group: 'Values',
    title: 'Format tags',
    about: 'Bytes with a two-byte tag of your own that says how to read them. The change adds text next to them.',
    create: write(sorted({ short: tagged('zz', 'abc'), long: tagged('zz', 'a value of a type of my own') })),
    change: [[['put', ['new'], text('text')]]],
  },
  {
    id: 'booleans',
    group: 'Values',
    title: 'Booleans',
    about: 'xitdb has no boolean type. Clojure and C++ agree on tagged bytes, and the others can read those.',
    create: write(sorted({ yes: tagged('bl', '#t'), no: tagged('bl', '#f') })),
    change: [[['put', ['yes'], tagged('bl', '#f')], ['put', ['new'], tagged('bl', '#t')]]],
  },
  {
    id: 'nil',
    group: 'Values',
    title: 'Empty slots',
    about: 'Nothing, stored as an item of a list and under a key.',
    create: write(sorted({ gone: nil, list: list([i(1), nil, i(3)]) })),
    change: [[['put', ['list', 0], nil], ['put', ['gone'], i(1)]]],
  },
  {
    id: 'array-list',
    group: 'Collections',
    title: 'Array list',
    about: '300 items, deep enough for three levels of index blocks.',
    create: write(list(numbers(300, (n) => text('item ' + n)))),
    change: [[['put', [0], text('first')], ['put', [299], text('last')], ['add', [], text('more')]]],
  },
  {
    id: 'linked-list',
    group: 'Collections',
    title: 'Linked array list',
    about: '100 items. The change replaces one and removes one.',
    create: write(linked(numbers(100, (n) => text('item ' + n)))),
    change: [[['put', [50], text('middle')], ['remove', [10]]]],
  },
  {
    id: 'linked-edit',
    group: 'Collections',
    title: 'Linked list, cut and join',
    about: 'Appending, inserting in the middle, keeping a range and joining two lists.',
    create: write(sorted({ a: linked(numbers(80, (n) => i(n))), b: linked(numbers(40, (n) => i(-n))) })),
    change: [[['add', ['a'], text('more')], ['insert', ['a'], 40, text('new')], ['keep', ['a'], 5, 60], ['join', ['a'], ['b']]]],
  },
  ...(
    [
      ['hash-map', 'Hash map', map],
      ['counted-map', 'Counted hash map', counted],
      ['sorted-map', 'Sorted map', sorted],
    ] as const
  ).map(([id, title, make]): Case => ({
    id,
    group: 'Collections',
    title,
    about: '202 keys, each looked up as well as listed. The change replaces, adds and removes some.',
    create: write(make(keys(200))),
    change: [
      [['put', ['key 7'], text('seven')], ['put', ['another'], i(1)], ['remove', ['key 150']]],
    ],
  })),
  ...(
    [
      ['hash-set', 'Hash set', set],
      ['counted-set', 'Counted hash set', countedSet],
      ['sorted-set', 'Sorted set', sortedSet],
    ] as const
  ).map(([id, title, make]): Case => ({
    id,
    group: 'Collections',
    title,
    about: '100 members. The change adds one and removes one.',
    create: write(make(words(100))),
    change: [[['add', [], text('another')], ['drop', [], text('member 50')]]],
  })),
  {
    id: 'nested',
    group: 'Collections',
    title: 'Nested documents',
    about: 'Lists in sorted maps in lists. The change reaches four levels down.',
    create: write(
      list([
        sorted({
          people: list([
            sorted({ name: text('Alice'), age: i(25), tags: sortedSet(['admin', 'staff']) }),
            sorted({ name: text('Bob'), age: i(42), notes: linked([text('likes geckos')]) }),
          ]),
        }),
      ]),
    ),
    change: [
      [
        ['put', [0, 'people', 0, 'age'], i(26)],
        ['add', [0, 'people', 0, 'tags'], text('owner')],
        ['put', [0, 'people', 1, 'address'], sorted({ city: text('Barcelona') })],
      ],
    ],
  },
  {
    id: 'history',
    group: 'Whole files',
    title: 'History and undo',
    about: '20 versions, all read back. The change makes an old one the newest, then builds on it.',
    create: Array.from({ length: 20 }, (_, n): Transaction =>
      n ? [['add', [], i(n)]] : [['put', [], list([i(0)])]],
    ),
    change: [[['undo', 4]], [['add', [], text('after undo')]]],
  },
  {
    id: 'clone',
    group: 'Whole files',
    title: 'Clone, then edit',
    about: 'A list stored under a second key without copying it. Editing the clone must leave the original alone.',
    create: [
      [['put', [], sorted({ big: list(numbers(40, (n) => i(n))) })]],
      [['copy', ['big'], ['all']], ['add', ['all'], text('extra')]],
    ],
    change: [[['put', ['all', 0], text('changed')], ['copy', ['all'], ['third']], ['add', ['third'], i(1)]]],
  },
  {
    id: 'compact',
    group: 'Whole files',
    title: 'Compaction',
    about: 'The change copies the newest version into a new file.',
    create: [
      [['put', [], sorted({ list: list(numbers(40, (n) => i(n))), text: text('a longer piece of text') })]],
      [['put', ['list', 3], text('three')]],
    ],
    change: [[['compact']]],
  },
  {
    id: 'clojure-keys',
    group: 'Whole files',
    title: 'Clojure’s default mode',
    about:
      'A file with keyword keys, as xitdb-clj creates unless you pass {:mode :compat}. It hashes keys in its own way, so the documentation says that other languages can’t look them up.',
    only: 'Clojure',
    create: write(counted({ name: text('Alice'), age: i(25) })),
    change: [[['put', ['age'], i(26)]]],
  },
]

const hexKey = (part: string) => Buffer.from(part).toString('hex')
export const printPath = (path: Path) =>
  '/' + path.map((part) => (typeof part === 'string' ? 'k' + hexKey(part) : part)).join('/')

// Runs transactions on plain JavaScript values. This is what the drivers have to match.
export function replay(versions: Value[], transactions: Transaction[]): Value[] {
  versions = [...versions]
  for (const transaction of transactions) {
    const [kind, first] = transaction[0]
    if (kind === 'undo') {
      versions.push(versions[first as number])
      continue
    }
    if (kind === 'compact') {
      versions = [versions.at(-1)!]
      continue
    }
    const box: { kind: string; items: Value[] } = {
      kind: '[',
      items: [structuredClone(versions.at(-1) ?? nil)],
    }
    const find = (path: Path) => {
      let value: Value = box.items[0]
      for (const part of path) {
        const inside: Collection = value as Collection
        value =
          'entries' in inside
            ? inside.entries.get(hexKey(part as string))!
            : inside.items[part as number]
      }
      return value as Collection
    }
    const store = (path: Path, value: Value) => {
      const last = path.at(-1)
      if (last === undefined) box.items[0] = value
      else {
        const parent = find(path.slice(0, -1))
        if ('entries' in parent) parent.entries.set(hexKey(last as string), value)
        else parent.items[last as number] = value
      }
    }
    const items = (path: Path) => (find(path) as { items: Value[] }).items
    for (const op of transaction) {
      if (op[0] === 'put') store(op[1], structuredClone(op[2]))
      else if (op[0] === 'add') items(op[1]).push(op[2])
      else if (op[0] === 'insert') items(op[1]).splice(op[2], 0, op[3])
      else if (op[0] === 'keep') {
        const all = items(op[1])
        all.splice(0, all.length, ...all.slice(op[2], op[2] + op[3]))
      } else if (op[0] === 'join') items(op[1]).push(...structuredClone(items(op[2])))
      else if (op[0] === 'copy') store(op[2], structuredClone(find(op[1])))
      else if (op[0] === 'drop') items(op[1]).splice(items(op[1]).indexOf(op[2]), 1)
      else if (op[0] === 'remove') {
        const parent = find(op[1].slice(0, -1))
        const last = op[1].at(-1)!
        if ('entries' in parent) parent.entries.delete(hexKey(last as string))
        else parent.items.splice(last as number, 1)
      } else throw new Error(op[0] + ' has to be a transaction of its own')
    }
    versions.push(box.items[0])
  }
  return versions
}

// The lines a driver reads for these transactions, between `job` and `end`.
export function script(file: string, transactions: Transaction[], target: string, mode = '') {
  const lines = [('open ' + file + ' ' + mode).trim()]
  for (const transaction of transactions) {
    const [op] = transaction
    if (op[0] === 'undo') lines.push('undo ' + op[1])
    else if (op[0] === 'compact') lines.push('compact ' + target)
    else {
      lines.push('begin')
      for (const [name, ...args] of transaction)
        lines.push(
          [
            name,
            ...args.map((arg) =>
              typeof arg === 'number' ? arg : isPath(arg) ? printPath(arg) : print(arg as Value),
            ),
          ].join(' '),
        )
      lines.push('commit')
    }
  }
  return lines
}
const isPath = (arg: unknown): arg is Path => Array.isArray(arg)
