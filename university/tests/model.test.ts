import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  hashLookup,
  fruitMap,
  growingMap,
  keyHash,
  maxKeys,
  opening,
  transfer,
  sortedKeys,
  sortedRank,
  fruits,
  fullLeaf,
  insertInFullLeaf,
  locateRank,
  arrayPath,
  commitAge,
  initialHistory,
  visibleVersions,
} from '../src/model.ts'
import { blocksIn, pairsIn, shortHash } from '../src/lab.ts'

test('changing age preserves the old value and reuses the scores', () => {
  const [a, b] = initialHistory()
  assert.notEqual(a, b)
  assert.notEqual(a.profile, b.profile)
  assert.equal(a.profile.age, 25)
  assert.equal(b.profile.age, 26)
  assert.equal(a.scores, b.scores)
})

test('incrementing and decrementing creates new paths even when an age repeats', () => {
  const start = initialHistory()
  const incremented = commitAge(start, 27)
  const history = commitAge(incremented, 26)
  assert.deepEqual(
    history.map((v) => [v.version, v.profile.age]),
    [
      [1, 25],
      [2, 26],
      [3, 27],
      [4, 26],
    ],
  )
  assert.equal(start.length, 2)
  assert.equal(incremented.length, 3)
  assert.equal(history[1], start[1])
  assert.equal(new Set(history.map((v) => v.profile)).size, 4)
  assert.equal(new Set(history.map((v) => v.scores)).size, 1)
  assert.equal(commitAge(history, 26), history)
})

test('browsing history leaves all snapshots available for the next commit', () => {
  const history = [27, 28, 29, 30].reduce(commitAge, initialHistory())
  assert.deepEqual(
    visibleVersions(history, 3).map((v) => v.profile.age),
    [25, 26, 27],
  )
  assert.deepEqual(
    visibleVersions(history, 6).map((v) => v.profile.age),
    [28, 29, 30],
  )
  assert.equal(commitAge(history, 31).at(-1)?.version, 7)
})

test('height changes after a full block', () => {
  for (const [size, height] of [
    [16, 1],
    [17, 2],
    [256, 2],
    [257, 3],
    [4096, 3],
    [4097, 4],
  ])
    assert.equal(arrayPath(0, size).length, height)
  assert.throws(() => arrayPath(16, 16))
  assert.throws(() => arrayPath(-1, 16))
})

test('every slot path reaches the requested index, including leading zeroes', () => {
  for (let i = 0; i < 4096; i++) {
    const path = arrayPath(i, 4096)
    assert.equal(
      path.reduce((v, x) => v * 16 + x.slot, 0),
      i,
    )
    assert.equal(path.at(-1)?.start, i)
    assert.ok(path.every((x) => x.start <= i && i <= x.end && x.bits.length === 4))
  }
})

test('hash lookup starts at the low nibble, then checks the full hash', () => {
  assert.deepEqual(hashLookup(0x1235), { slots: [5, 3], entry: fruits[0] })
  assert.deepEqual(hashLookup(0x6ab5), { slots: [5, 11], entry: fruits[1] })
  assert.deepEqual(hashLookup(0x401d), { slots: [13], entry: fruits[2] })
  assert.deepEqual(hashLookup(0x2175), { slots: [5, 7], entry: undefined })
  assert.deepEqual(hashLookup(0x9935), { slots: [5, 3], entry: undefined })
  assert.deepEqual(hashLookup(0x0000), { slots: [0], entry: undefined })
})

test('the fruit map is the tree the engine wrote, and fits the two-row diagram', () => {
  const shape = (block: typeof fruitMap): unknown =>
    Object.fromEntries(
      block.slots.flatMap((cell, slot) =>
        cell ? [[slot, cell.kind === 'block' ? shape(cell) : [cell.key, cell.hash, cell.value]]] : [],
      ),
    )
  assert.deepEqual(shape(fruitMap), {
    5: { 3: ['pear', 0x1235, 12], 11: ['plum', 0x6ab5, 8] },
    13: ['lime', 0x401d, 5],
  })
})

test('putting kiwi fills the slot its lookup found empty', () => {
  const map = growingMap()
  // The root and the child on kiwi's route are copied. No other block exists yet.
  assert.partialDeepStrictEqual(map.put('kiwi', 3), {
    status: 'added',
    hash: 0x2175,
    slots: [5, 7],
    written: 2,
    reused: 0,
  })
  // Pairs are listed block by block: the root's lime, then the child's three.
  assert.deepEqual(
    pairsIn(map.tree()).map((pair) => pair.key),
    ['lime', 'pear', 'kiwi', 'plum'],
  )
  // The lesson's own map is a separate database.
  assert.equal(pairsIn(fruitMap).length, 3)
})

test('each put follows its hash, writes only its route and shares every other block', () => {
  const map = growingMap()
  for (const [n, key] of ['fig', 'date', 'mango', 'grape', 'melon', 'peach', 'kiwi'].entries()) {
    const before = new Set(blocksIn(map.tree()).map((block) => block.offset))
    const put = map.put(key, n)
    assert.equal(put.status, 'added')
    if (put.status !== 'added') continue
    const blocks = blocksIn(map.tree())
    // The route is the hash's digits from the right, for as many levels as the engine needed.
    assert.deepEqual(
      put.slots,
      put.slots.map((_, level) => (keyHash(key) >>> (4 * level)) & 15),
    )
    const fresh = blocks.filter((block) => block.offset >= map.since())
    assert.equal(put.written, fresh.length)
    assert.equal(put.written + put.reused, blocks.length)
    assert.ok(fresh.length >= put.slots.length)
    assert.ok(blocks.every((block) => block.offset >= map.since() || before.has(block.offset)))
    assert.ok(put.appended > 0)
    assert.equal(pairsIn(map.tree()).find((pair) => pair.key === key)?.value, n)
  }
  assert.equal(pairsIn(map.tree()).length, 10)
})

test('a put replaces a value, refuses a clashing hash and stops when the lesson map is full', () => {
  const map = growingMap()
  assert.equal(map.put('pear', 40).status, 'replaced')
  assert.equal(pairsIn(map.tree()).find((pair) => pair.key === 'pear')?.value, 40)
  assert.equal(pairsIn(map.tree()).length, 3)

  let twin = 0
  while (shortHash('k' + twin) !== 0x1235) twin++
  const size = map.since()
  assert.deepEqual(map.put('k' + twin, 1), {
    status: 'clash',
    key: 'k' + twin,
    hash: 0x1235,
    other: 'pear',
  })
  assert.equal(map.since(), size)
  assert.equal(pairsIn(map.tree()).length, 3)

  for (let n = 3; n < maxKeys; n++) assert.equal(map.put('key' + n, n).status, 'added')
  assert.equal(map.put('more', 1).status, 'full')
  assert.equal(map.put('key3', 9).status, 'replaced')
  assert.throws(() => map.put('', 1))
  assert.throws(() => map.put('ninechars', 1))
  assert.throws(() => map.put('fig', 100))
})

test('insertion splits a full leaf, preserves order and supports rank lookups on both sides', () => {
  for (let index = 0; index <= 16; index++) {
    const { items, leaves, counts } = insertInFullLeaf(index)
    assert.deepEqual(counts, [8, 9])
    assert.equal(items[index], 'X')
    assert.equal(
      leaves
        .flat()
        .filter((x) => x !== 'X')
        .join(''),
      'ABCDEFGHIJKLMNOP',
    )
    for (let rank = 0; rank < 17; rank++) {
      const { child, slot } = locateRank(counts, rank)
      assert.equal(leaves[child][slot], items[rank])
    }
    assert.throws(() => locateRank(counts, 17))
  }
  assert.equal(fullLeaf.join(''), 'ABCDEFGHIJKLMNOP')
  assert.throws(() => insertInFullLeaf(-1))
  assert.throws(() => insertInFullLeaf(17))
})

test('sorted rank agrees with counting smaller keys across separators and gaps', () => {
  for (let n = 0; n <= 52; n++) {
    const { key, found, rank, skipped, local, child } = sortedRank(n)
    assert.equal(rank, sortedKeys.filter((k) => k < key).length)
    assert.equal(found, sortedKeys.includes(key))
    assert.equal(skipped + local, rank)
    assert.equal(child, n < 18 ? 0 : n < 34 ? 1 : 2)
  }
  assert.equal(sortedRank(17).rank, sortedRank(18).rank)
  assert.equal(sortedRank(51).rank, 25)
})

test('the provisional credit is never published on its own', () => {
  for (let amount = 1; amount <= 150; amount++) {
    const { success, credited, draft, after } = transfer(opening, amount)
    assert.equal(credited.bob, 50 + amount)
    assert.equal(credited.alice, 100)
    assert.equal(success, amount <= 100)
    assert.equal(after, success ? draft : opening)
    assert.equal(after.alice + after.bob, 150)
    assert.equal(after.bob, success ? 50 + amount : 50)
  }
  const paid = transfer(opening, 100)
  assert.deepEqual(paid.after, { alice: 0, bob: 150 })
  assert.deepEqual(transfer(paid.after, 100, 'bob').after, opening)
  assert.equal(transfer(paid.after, 1).after, paid.after)
  assert.throws(() => transfer(opening, 0))
  assert.throws(() => transfer(opening, -1))
})
