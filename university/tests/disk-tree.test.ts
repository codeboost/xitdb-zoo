import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Hasher } from 'xitdb'
import { sha1 } from '../src/sha1.ts'
import {
  childrenOf,
  importJson,
  nodesIn,
  readDiskTree,
  type BlockNode,
  type Change,
  type DiskNode,
  type Json,
  itemsOf,
  jsonOf,
  labelOf,
  openSession,
  parsePath,
  routeTo,
  showPath,
  slotsOf,
} from '../src/disk-tree.ts'
import { branchViews, explain, layoutTree } from '../src/tree-layout.ts'

const readme: Json = {
  foo: 'foo',
  bar: 'bar',
  fruits: ['apple', 'pear', 'grape'],
  people: [
    { name: 'Alice', age: 25 },
    { name: 'Bob', age: 42 },
  ],
}

test('sha1 matches Node for every padding length', () => {
  for (let length = 0; length < 200; length++) {
    const data = Uint8Array.from({ length }, (_, i) => (i * 31 + length) & 255)
    assert.deepEqual(sha1(data), new Uint8Array(createHash('sha1').update(data).digest()))
  }
})

test('the browser hasher lays out the same file as xitdb’s own SHA-1 hasher', () => {
  assert.deepEqual(
    readDiskTree(importJson(readme)),
    readDiskTree(importJson(readme, new Hasher('SHA-1'))),
  )
})

// Rebuild the document from the decoded objects alone.
function toJson(node: DiskNode): Json {
  if (node.kind === 'inline' || node.kind === 'bytes') {
    if (node.kind === 'inline' && node.type === 'none') return null
    if (node.formatTag === 'bl') return node.text === 'true'
    return node.kind === 'inline' && node.type !== 'text' ? Number(node.text) : node.text
  }
  if (node.kind === 'list') {
    // A list block that is not the top of a list is a deeper level of this one.
    const items = (block: BlockNode): Json[] =>
      block.cells.flatMap((cell) =>
        !cell
          ? []
          : cell.kind === 'block' && cell.owner === 'list' && !cell.top
            ? items(cell)
            : [toJson(cell)],
      )
    return items(node.root)
  }
  if (node.kind === 'block') {
    const pairs = (block: DiskNode): [string, Json][] =>
      block.kind === 'pair'
        ? [[block.key.text, toJson(block.value)]]
        : block.kind === 'block'
          ? block.cells.flatMap((cell) => (cell ? pairs(cell) : []))
          : []
    return Object.fromEntries(pairs(node))
  }
  throw new Error('unexpected node')
}

test('decoding the bytes gives the document back', () => {
  const documents: Json[] = [
    readme,
    {},
    [],
    'a string that is longer than eight bytes',
    {
      nested: {
        deeper: {
          deepest: [1, -2, 3.5, true, false, null, 'short', 'a longer string'],
        },
      },
    },
    {
      'a key longer than eight bytes': 1,
      k: Array.from({ length: 40 }, (_, i) => i),
    },
    Array.from({ length: 300 }, (_, i) => ({ id: i })),
  ]
  for (const document of documents) {
    const root = readDiskTree(importJson(document))
    // The root is the history list, and its one moment is the document.
    assert.equal(root.kind, 'list')
    assert.deepEqual(toJson(root), [document])
  }
})

test('the README example is stored as the objects the format describes', () => {
  const db = importJson(readme)
  const nodes = nodesIn(readDiskTree(db))
  const count = (kind: DiskNode['kind']) => nodes.filter((node) => node.kind === kind).length
  // history, fruits, people
  assert.equal(count('list'), 3)
  // four top-level keys, then name and age for each person
  assert.equal(count('pair'), 8)
  // 'foo' and 'pear' fit in a slot. No string here is longer than eight bytes.
  assert.equal(count('bytes'), 0)
  const objects = nodes.filter((node) => 'offset' in node)
  // Objects never overlap, and all sit between the header and the commit trailer.
  const sorted = objects.toSorted((a, b) => a.offset - b.offset)
  for (const [i, node] of sorted.entries()) {
    assert.ok(node.offset >= 32)
    assert.ok(node.offset + node.size <= (sorted[i + 1]?.offset ?? db.core.length() - 25))
  }
  const [people] = nodes.filter((node) => node.kind === 'pair' && node.key.text === 'people')
  assert.equal(people.kind === 'pair' && people.hash.length, 40)
  assert.deepEqual(
    childrenOf(people).map((child) => [child.field, child.node.kind]),
    [[2, 'list']],
  )
})

test('a list puts its count and top slots together, leaving deeper blocks visible', () => {
  const root = readDiskTree(importJson(Array.from({ length: 17 }, (_, i) => i)))
  assert.ok(root.kind === 'list')
  const { boxes, edges, indexOf } = layoutTree(root, new Map([[root, 'history']]))
  const header = boxes[0]
  assert.equal(header.name, 'history')
  assert.equal(header.shape, 'list')
  assert.equal(header.block, root.root)
  assert.equal(indexOf.get(root.root), 0)
  assert.equal(header.fields.length, 16)
  assert.match(header.title, /ArrayList.*1 item/)
  const list = boxes[1]
  assert.equal(list.shape, 'list')
  assert.match(list.title, /17 items/)
  assert.equal(list.fields.length, 16)
  assert.deepEqual(
    edges.filter((e) => e.from === 1).map((e) => e.field),
    [0, 1],
  )
  assert.equal(boxes.filter((box) => box.title === 'index block').length, 2)
  assert.ok(explain(root).heading.includes('offset ' + root.offset))
  assert.ok(explain(root.root).heading.includes('offset ' + root.root.offset))
})

test('the canvas omits offsets and hashes and pointers still leave the right pair field', () => {
  const { boxes, edges } = layoutTree(readDiskTree(importJson({ 'long key name': 'a long value' })))
  assert.ok(boxes.every((box) => !box.title.includes('@')))
  assert.ok(boxes.some((box) => box.shape === 'map' && box.title === 'HashMap'))
  const index = boxes.findIndex((box) => box.node.kind === 'pair')
  const { node, fields, x } = boxes[index]
  assert.ok(node.kind === 'pair')
  assert.deepEqual(
    fields.map((field) => field.text),
    ['key ↓', 'bytes ↓'],
  )
  const pointers = edges.filter((edge) => edge.from === index)
  assert.deepEqual(
    pointers.map((edge) => edge.field),
    [1, 2],
  )
  assert.deepEqual(
    pointers.map((edge) => edge.x1),
    fields.map((field) => x + field.x + field.w / 2),
  )
  assert.ok(explain(node).facts.some((fact) => fact.includes(node.hash)))
})

test('a list block with two headers keeps a single shared identity', () => {
  const root = readDiskTree(importJson([]))
  assert.ok(root.kind === 'list')
  const [list] = itemsOf(root)
  assert.ok(list.kind === 'list')
  const copy = { ...list, offset: 10000 }
  root.root.cells[1] = copy
  root.count++
  const { boxes, edges } = layoutTree(root)
  const block = boxes.findIndex((box) => box.node === list.root)
  assert.ok(block >= 0)
  assert.deepEqual(
    edges.filter((e) => e.to === block).map((e) => e.shared),
    [false, true],
  )
})

test('the layout covers every object with no overlaps and one connector per visible child', () => {
  const document: Json = {
    ...(readme as object),
    big: Array.from({ length: 40 }, (_, i) => 'item number ' + i),
  }
  const root = readDiskTree(importJson(document))
  const { boxes, edges, width, height } = layoutTree(root)
  assert.deepEqual(
    boxes.flatMap((box) => (box.block ? [box.node, box.block] : [box.node])),
    nodesIn(root),
  )
  assert.equal(edges.length, boxes.length - 1)
  const rows = Map.groupBy(boxes, (box) => box.y)
  for (const row of rows.values()) {
    const sorted = row.toSorted((a, b) => a.x - b.x)
    for (const [i, box] of sorted.entries()) {
      assert.ok(box.x >= 0 && box.x + box.w <= width + 0.5)
      if (i) assert.ok(sorted[i - 1].x + sorted[i - 1].w < box.x)
      // Fields stay inside their box, left to right.
      assert.ok(box.fields.every((field) => field.x >= 0 && field.x + field.w <= box.w + 0.5))
    }
  }
  assert.ok(boxes.every((box) => box.y < height))
  // Every connector runs downwards from a parent's field to the middle of a child's top.
  for (const edge of edges) {
    assert.ok(edge.y2 > edge.y1)
    assert.ok(boxes.some((box) => box.y === edge.y2 && box.x + box.w / 2 === edge.x2))
  }
  // Connectors leave a row in the same left-to-right order as they arrive, so none cross.
  for (const y of new Set(edges.map((edge) => edge.y1))) {
    const row = edges.filter((edge) => edge.y1 === y).toSorted((a, b) => a.x1 - b.x1)
    assert.ok(row.every((edge, i) => !i || row[i - 1].x2 < edge.x2))
  }
})

test('wide branches keep records together and every off-page pointer is navigable', () => {
  const session = openSession()
  session.apply({
    fn: 'commit',
    value: {
      people: Array.from({ length: 100 }, (_, age) => ({ name: 'Bob ' + age, age, member: true })),
    },
  })
  const root = itemsOf(session.tree())[0]
  const pages = branchViews(root, 960)
  assert.equal(pages.length, 50)
  const seen = new Set<DiskNode>()
  for (const [i, { layout, jumps, label }] of pages.entries()) {
    assert.ok(layout.width <= 960)
    assert.equal(layout.boxes[0].node, root)
    assert.equal(label, `people / ${2 * i}–${2 * i + 1}`)
    assert.equal(layout.boxes.filter((box) => box.shape === 'map').length, 3)
    const visible = new Set(layout.boxes.map(({ node }) => node))
    for (const { node, block } of layout.boxes) {
      seen.add(node)
      if (block) seen.add(block)
      for (const { node: child, field } of childrenOf(block ?? node)) {
        const jump = jumps.get(node)?.get(field)
        if (visible.has(child)) {
          assert.equal(jump, undefined)
          assert.ok(
            layout.edges.some(
              ({ from, to }) => layout.boxes[from].node === node && layout.boxes[to].node === child,
            ),
          )
        } else {
          assert.ok(jump !== undefined && jump !== i)
          assert.ok(pages[jump].layout.boxes.some(({ node }) => node === child))
        }
      }
    }
    for (const edge of layout.edges) {
      const dest = layout.boxes[edge.to]
      assert.equal(dest.y, edge.y2)
      assert.equal(dest.x + dest.w / 2, edge.x2)
      assert.ok(edge.y1 < edge.y2)
    }
  }
  assert.deepEqual(seen, new Set(nodesIn(root)))
})

test('branch navigation keeps small trees intact and follows shared data after an edit', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: Array.from({ length: 100 }, (_, i) => i) })
  session.apply({ fn: 'assoc-in', path: [97], value: 1000 })
  const [before, after] = itemsOf(session.tree())
  assert.equal(before.kind, 'list')
  assert.equal(after.kind, 'list')
  assert.deepEqual(branchViews(after, 10000), [])
  const pages = branchViews(after, 960)
  assert.equal(pages[0].label, '0–15')
  assert.equal(pages.at(-1)!.label, '96–99')
  const shared = itemsOf(before)[0]
  const updated = itemsOf(after)[97]
  assert.ok(pages[0].layout.boxes.some(({ node }) => node === shared))
  assert.ok(pages.at(-1)!.layout.boxes.some(({ node }) => node === updated))
  assert.equal(pages.at(-1)!.jumps.get(after)?.get(0), 0)
})

test('a selected pair says what each of its slots holds', () => {
  const nodes = nodesIn(
    readDiskTree(
      importJson({ ok: true, age: 25, gone: null, tags: ['a'], note: 'longer than eight' }),
    ),
  )
  const facts = (key: string) =>
    explain(nodes.find((node) => node.kind === 'pair' && node.key.text === key)!).facts.slice(1)
  assert.deepEqual(facts('ok'), [
    'Key slot: the short bytes "ok", held in the slot.',
    'Value slot: true, held in the slot as short bytes with the format tag bl.',
  ])
  assert.equal(facts('age')[1], 'Value slot: the int 25, held in the slot.')
  assert.equal(facts('gone')[1], 'Value slot: empty, which is how null is imported.')
  assert.match(facts('tags')[1], /^Value slot: a pointer to the ArrayList at offset \d+\.$/)
  assert.match(facts('note')[1], /^Value slot: a pointer to the byte array at offset \d+\.$/)
})

const offsetOf = (node: DiskNode) => ('offset' in node ? node.offset : -1)

test('assoc-in copies the path to the value and shares everything else', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: readme })
  session.apply({ fn: 'assoc-in', path: ['people', 0, 'age'], value: 26 })
  assert.deepEqual(session.document(), {
    ...(readme as object),
    people: [
      { name: 'Alice', age: 26 },
      { name: 'Bob', age: 42 },
    ],
  })
  const [before, after] = itemsOf(session.tree())
  // Version 1 is untouched.
  assert.deepEqual(jsonOf(before), readme)
  const old = new Set(nodesIn(before))
  const objects = nodesIn(after).filter((node) => 'offset' in node)
  const fresh = objects.filter((node) => offsetOf(node) >= session.ends[1])
  // The top block, two index blocks, the people pair, its list header and block,
  // Alice's map block and her age pair. Nothing else.
  assert.deepEqual(
    fresh.map((node) => node.kind),
    ['block', 'block', 'block', 'pair', 'list', 'block', 'block', 'pair'],
  )
  // Whatever the transaction did not write is the very object version 1 points to.
  const reused = objects.filter((node) => offsetOf(node) < session.ends[1])
  assert.equal(reused.length, 9)
  assert.ok(reused.every((node) => old.has(node)))
  assert.ok(fresh.every((node) => !old.has(node)))
  const person = (moment: DiskNode, index: number) =>
    itemsOf(nodesIn(moment).find((node) => node.kind === 'list')!)[index]
  assert.equal(person(after, 1), person(before, 1))
  assert.notEqual(person(after, 0), person(before, 0))
})

test('each function is one transaction on the latest version', () => {
  const session = openSession()
  // An empty database is still a history list, with no moments.
  assert.equal(session.tree().count, 0)
  assert.equal(session.document(), undefined)
  session.apply({ fn: 'commit', value: { n: 1, tags: ['a'], gone: true } })
  session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  session.apply({ fn: 'update-in', path: ['n'], with: 'dec' })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'conj', arg: { deep: [1] } })
  session.apply({ fn: 'dissoc-in', path: ['gone'] })
  session.apply({ fn: 'assoc-in', path: ['made', 'on', 'the way'], value: null })
  session.apply({ fn: 'assoc-in', path: ['tags', 2], value: 'appended' })
  session.apply({ fn: 'assoc-in', path: ['tags', 0], value: ['was', 'a'] })
  assert.deepEqual(session.document(), {
    n: 2,
    tags: [['was', 'a'], { deep: [1] }, 'appended'],
    made: { on: { 'the way': null } },
  })
  // Every earlier version still reads as it was committed.
  assert.deepEqual(
    itemsOf(session.tree()).map((moment) => (jsonOf(moment) as { n: number }).n),
    [1, 2, 3, 2, 2, 2, 2, 2, 2],
  )
  assert.equal(session.ends.length, 10)
  assert.ok(session.ends.every((end, i) => !i || end > session.ends[i - 1]))
  assert.equal(session.ends.at(-1), session.db.core.length())
  // A whole new document shares nothing with the one before.
  session.apply({ fn: 'commit', value: 7 })
  session.apply({ fn: 'update-in', path: [], with: 'inc' })
  assert.equal(session.document(), 8)
})

test('a change that does not fit the document is refused and writes nothing', () => {
  const session = openSession()
  const refuse = (change: Parameters<typeof session.apply>[0], message: RegExp) => {
    const size = session.db.core.length()
    assert.throws(() => session.apply(change), message)
    assert.equal(session.db.core.length(), size)
  }
  refuse({ fn: 'update-in', path: ['n'], with: 'inc' }, /database is empty/)
  session.apply({ fn: 'commit', value: readme })
  refuse(
    { fn: 'update-in', path: ['foo'], with: 'inc' },
    /inc needs a number, and \[foo\] is a string/,
  )
  refuse({ fn: 'update-in', path: ['nope'], with: 'inc' }, /The document has no key "nope"/)
  refuse(
    { fn: 'update-in', path: ['foo'], with: 'conj', arg: 1 },
    /conj appends to a list or adds to a set/,
  )
  refuse({ fn: 'update-in', path: ['fruits'], with: 'conj' }, /conj needs a value/)
  refuse(
    { fn: 'assoc-in', path: ['fruits', 9], value: 1 },
    /\[fruits\] has 3 items, so there is no index 9. Use 3 to append/,
  )
  refuse({ fn: 'assoc-in', path: ['fruits', 'x'], value: 1 }, /must be an index, not "x"/)
  refuse(
    { fn: 'assoc-in', path: ['foo', 'x'], value: 1 },
    /\[foo\] is a string, so the keypath cannot go further/,
  )
  refuse({ fn: 'dissoc-in', path: [] }, /needs a keypath/)
  refuse({ fn: 'dissoc-in', path: ['fruits', 0] }, /cannot drop one item/)
  refuse({ fn: 'dissoc-in', path: ['people', 0, 'email'] }, /\[people 0\] has no key "email"/)
  assert.deepEqual(session.document(), readme)
  assert.equal(session.ends.length, 2)
})

test('keypaths can be typed three ways', () => {
  const path = ['people', 0, 'age']
  assert.deepEqual(parsePath('[:people 0 :age]'), path)
  assert.deepEqual(parsePath('people 0 age'), path)
  assert.deepEqual(parsePath('["people", 0, "age"]'), path)
  assert.deepEqual(parsePath('  '), [])
  assert.deepEqual(parsePath('[]'), [])
  assert.deepEqual(parsePath('"two words" "7" :k'), ['two words', '7', 'k'])
  assert.equal(showPath(path), '[people 0 age]')
  // Whatever showPath prints, parsePath reads back.
  for (const odd of [
    ['two words', '7', 'k', 3],
    [':colon', 'a,b', 'q"q', '[x]', ''],
  ])
    assert.deepEqual(parsePath(showPath(odd)), odd)
  assert.equal(
    labelOf({ fn: 'update-in', path: ['tags'], with: 'conj', arg: 'x' }),
    'update-in [tags] conj "x"',
  )
  assert.equal(labelOf({ fn: 'dissoc-in', path: ['a', 1] }), 'dissoc-in [a 1]')
})

test('the history list grows a level after sixteen versions and still reaches each one', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: { n: 0 } })
  for (let i = 0; i < 17; i++) session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  const tree = session.tree()
  assert.equal(tree.count, 18)
  const moments = itemsOf(tree)
  assert.deepEqual(
    moments.map(jsonOf),
    Array.from({ length: 18 }, (_, n) => ({ n })),
  )
  for (const index of [0, 15, 16, 17]) {
    const route = routeTo(tree, index)
    assert.equal(route.length, 4)
    assert.equal(route.at(-1), moments[index])
    // Each step of the route is pointed to by the one before.
    for (const [i, node] of route.entries())
      if (i) assert.ok(childrenOf(route[i - 1]).some((child) => child.node === node))
  }
})

test('a shared object is one box, with a pointer from each version that reaches it', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: readme })
  session.apply({ fn: 'assoc-in', path: ['people', 0, 'age'], value: 26 })
  session.apply({ fn: 'update-in', path: ['fruits'], with: 'conj', arg: 'a longer fruit name' })
  const root = session.tree()
  const nodes = nodesIn(root)
  const offsets = nodes.filter((node) => 'offset' in node).map(offsetOf)
  assert.equal(new Set(offsets).size, offsets.length)
  const { boxes, edges } = layoutTree(root)
  const internal = boxes.filter((box) => box.block).length
  assert.equal(boxes.length + internal, nodes.length)
  // Every stored pointer is either visible or internal to one ArrayList.
  assert.equal(
    edges.length + internal,
    nodes.reduce((sum, node) => sum + childrenOf(node).length, 0),
  )
  const shared = edges.filter((edge) => edge.shared)
  assert.ok(shared.length > 0)
  for (const edge of edges) {
    assert.ok(
      childrenOf(boxes[edge.from].block ?? boxes[edge.from].node).some(
        (child) => child.node === boxes[edge.to].node,
      ),
    )
    // Sharing never changes how deep an object sits, so every pointer drops exactly one row.
    assert.equal(boxes[edge.to].y - boxes[edge.from].y, boxes[1].y - boxes[0].y)
    if (!edge.shared) assert.equal(boxes[edge.to].parent, edge.from)
    // A shared pointer goes to an object some earlier transaction wrote.
    else assert.ok(offsetOf(boxes[edge.to].node) < offsetOf(boxes[edge.from].node))
  }
  assert.equal(edges.length - shared.length, boxes.length - 1)
})

test('each used slot at the bottom of the history list is one version', () => {
  const session = openSession()
  assert.deepEqual(
    slotsOf(session.tree()).map(({ bottom, first }) => [bottom, first.filter(Boolean)]),
    [[true, []]],
  )
  session.apply({ fn: 'commit', value: { n: 0 } })
  for (let i = 0; i < 17; i++) session.apply({ fn: 'update-in', path: ['n'], with: 'inc' })
  const tree = session.tree()
  const blocks = slotsOf(tree)
  // Eighteen versions need a top block over two bottom blocks.
  assert.deepEqual(
    blocks.map(({ bottom, first }) => [bottom, first.filter(Boolean)]),
    [
      [false, [1, 17]],
      [true, Array.from({ length: 16 }, (_, i) => i + 1)],
      [true, [17, 18]],
    ],
  )
  // The slot numbered n holds version n.
  const moments = itemsOf(tree)
  for (const { block, bottom, first } of blocks)
    if (bottom)
      first.forEach((version, slot) => {
        if (version) assert.equal(block.cells[slot], moments[version - 1])
        else assert.equal(block.cells[slot], null)
      })
})

test('set turns a list into a hash set, stored as a map with empty value slots', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: { tags: ['a', 'b', 'a', 1, true, null], n: 1 } })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'set' })
  // Members come back in hash order and the repeated one is stored once.
  const stored = session.document() as { tags: Set<unknown>; n: number }
  assert.deepEqual(stored.tags, new Set(['a', 'b', 1, true, null]))
  assert.equal(stored.n, 1)

  const moment = itemsOf(session.tree()).at(-1)!
  const set = nodesIn(moment).find((node) => node.kind === 'block' && node.owner === 'set')!
  assert.ok(set.kind === 'block' && set.top)
  const pairs = nodesIn(set).filter((node) => node.kind === 'pair')
  assert.equal(pairs.length, 5)
  for (const pair of pairs) {
    assert.ok(pair.kind === 'pair' && pair.owner === 'set')
    assert.deepEqual(pair.value, { kind: 'inline', type: 'none', text: 'none' })
  }
  // The tree names it a set, though its blocks and pairs are a map's.
  assert.equal(explain(set).heading.startsWith('HashSet top block'), true)
  assert.match(explain(pairs[0]).facts.at(-1)!, /A set only uses the keys/)
  const { boxes } = layoutTree(session.tree())
  assert.ok(boxes.some((box) => box.shape === 'set' && box.title === 'HashSet'))
  const members = boxes.filter((box) => box.title === 'member')
  assert.equal(members.length, pairs.length)
  assert.ok(members.every((box) => box.fields.length === 1))
})

test('conj adds a member to a set and disj removes one', () => {
  const session = openSession()
  session.apply({ fn: 'commit', value: { tags: ['a', 'b'] } })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'set' })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'conj', arg: 'c' })
  assert.deepEqual(session.document(), { tags: new Set(['a', 'b', 'c']) })
  session.apply({ fn: 'update-in', path: ['tags'], with: 'disj', arg: 'a' })
  assert.deepEqual(session.document(), { tags: new Set(['b', 'c']) })
  // Each change was one transaction, and older versions still read their own set.
  const versions = itemsOf(session.tree()).map(jsonOf)
  assert.deepEqual(versions, [
    { tags: ['a', 'b'] },
    { tags: new Set(['a', 'b']) },
    { tags: new Set(['a', 'b', 'c']) },
    { tags: new Set(['b', 'c']) },
  ])

  const size = session.db.core.length()
  const refuse = (change: Change, message: RegExp) => {
    assert.throws(() => session.apply(change), message)
    assert.equal(session.db.core.length(), size)
  }
  refuse({ fn: 'update-in', path: ['tags'], with: 'set' }, /\[tags\] is already a set/)
  refuse({ fn: 'update-in', path: ['tags'], with: 'conj', arg: 'b' }, /already has the member "b"/)
  refuse({ fn: 'update-in', path: ['tags'], with: 'disj', arg: 'z' }, /has no member "z"/)
  refuse({ fn: 'update-in', path: ['tags'], with: 'conj', arg: [1] }, /keeps set members to/)
  refuse({ fn: 'update-in', path: ['tags'], with: 'disj' }, /disj needs a value/)
  refuse({ fn: 'update-in', path: ['tags'], with: 'inc' }, /\[tags\] is a set/)
  refuse({ fn: 'assoc-in', path: ['tags', 'b'], value: 1 }, /\[tags\] is a set, so the keypath/)
  refuse({ fn: 'dissoc-in', path: ['tags', 'b'] }, /Use update-in with disj/)
  session.apply({ fn: 'assoc-in', path: ['tags'], value: [[1], 2] })
  const now = session.db.core.length()
  assert.throws(
    () => session.apply({ fn: 'update-in', path: ['tags'], with: 'set' }),
    /\[tags\] holds a list/,
  )
  assert.throws(
    () => session.apply({ fn: 'update-in', path: ['tags'], with: 'disj', arg: 2 }),
    /disj removes a member from a set, and \[tags\] is a list/,
  )
  assert.equal(session.db.core.length(), now)
})
