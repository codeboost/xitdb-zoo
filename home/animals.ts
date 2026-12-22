// Five animals built from blocks. Each block is one entry in a xitdb map: "x,y,z" → color.
// x runs towards the viewer's right, y towards their left and z up. Heads point along x.
export type Blocks = Map<string, string>
export type Point = { x: number; y: number; z: number }

export const keyOf = ({ x, y, z }: Point) => x + ',' + y + ',' + z
export function pointOf(key: string): Point {
  const [x, y, z] = key.split(',').map(Number)
  return { x, y, z }
}

// Every animal stands on a square of this many cells, below this height.
export const field = 16
export const ceiling = 14

function sculptor() {
  const blocks: Blocks = new Map()
  const put = (x: number, y: number, z: number, color: string) =>
    void blocks.set(keyOf({ x, y, z }), color)
  // Animals are the same on both sides. The middle row is y = 7.
  const both = (x: number, side: number, z: number, color: string) => {
    put(x, 7 - side, z, color)
    put(x, 7 + side, z, color)
  }
  return {
    blocks,
    put,
    both,
    clear: (x: number, side: number, z: number) => {
      blocks.delete(keyOf({ x, y: 7 - side, z }))
      blocks.delete(keyOf({ x, y: 7 + side, z }))
    },
    box(xs: [number, number], side: number, zs: [number, number], color: string) {
      for (let x = xs[0]; x <= xs[1]; x++)
        for (let z = zs[0]; z <= zs[1]; z++)
          for (let s = 0; s <= side; s++) both(x, s, z, color)
    },
    // Leaves out the inside, which nobody would see.
    hollow() {
      const inside = [...blocks.keys()].filter((key) => {
        const { x, y, z } = pointOf(key)
        return [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ].every(([a, b, c]) => blocks.has(keyOf({ x: x + a, y: y + b, z: z + c })))
      })
      for (const key of inside) blocks.delete(key)
      return blocks
    },
  }
}

const ink = '#2b2d2a'
const white = '#fdfcf4'

function gecko() {
  const { both, put, box, hollow } = sculptor()
  const skin = '#f7802f'
  const spot = '#d9480f'
  const belly = '#ffd08a'
  // Body, a little narrower at the hips.
  box([4, 9], 1, [1, 1], belly)
  box([4, 9], 1, [2, 3], skin)
  for (const x of [5, 7, 9]) put(x, 7, 3, spot)
  both(6, 1, 3, spot)
  both(8, 1, 3, spot)
  // Head with big eyes on the corners.
  box([10, 13], 2, [2, 4], skin)
  box([10, 13], 2, [2, 2], belly)
  box([10, 12], 1, [5, 5], skin)
  both(12, 2, 5, white)
  both(13, 2, 5, ink)
  both(12, 2, 6, skin)
  both(13, 2, 6, skin)
  both(13, 1, 4, spot)
  // Splayed legs and round toes.
  for (const x of [4, 9]) {
    both(x, 2, 1, skin)
    both(x, 3, 1, skin)
    both(x, 3, 0, skin)
    both(x, 4, 0, belly)
    both(x + 1, 4, 0, belly)
    both(x + 1, 3, 0, belly)
  }
  // The tail curls up behind.
  const tail: [number, number, number][] = [
    [3, 7, 2],
    [2, 7, 2],
    [1, 7, 2],
    [0, 7, 3],
    [0, 7, 4],
    [0, 7, 5],
    [1, 7, 6],
    [2, 7, 6],
    [3, 7, 5],
  ]
  tail.forEach(([x, y, z], i) => put(x, y, z, i % 3 === 1 ? spot : skin))
  put(3, 7, 3, skin)
  put(2, 7, 3, spot)
  return hollow()
}

function macaw() {
  const { both, put, box, hollow } = sculptor()
  const blue = '#3178c6'
  const deep = '#235a97'
  const gold = '#ffc62e'
  // Tail feathers behind the perch, then the body.
  for (let i = 0; i < 5; i++) {
    put(5 - Math.floor(i / 2), 7, 4 - i, i % 2 ? gold : deep)
    both(5 - Math.floor(i / 2), 1, 4 - i, blue)
  }
  box([6, 9], 1, [3, 7], blue)
  box([9, 9], 1, [3, 7], gold)
  box([6, 9], 0, [2, 2], blue)
  // Folded wings.
  for (let z = 3; z <= 7; z++)
    for (let x = 5; x <= 8; x++) if (x + z >= 9) both(x, 2, z, z < 5 ? deep : blue)
  both(5, 2, 3, deep)
  both(6, 2, 7, gold)
  both(7, 2, 7, gold)
  // Head, white cheeks, hooked beak and a crest.
  box([6, 9], 1, [8, 11], blue)
  both(8, 2, 9, white)
  both(9, 2, 9, white)
  both(8, 2, 10, white)
  both(9, 2, 10, ink)
  both(7, 2, 10, blue)
  both(7, 2, 9, blue)
  both(9, 1, 8, gold)
  put(9, 7, 8, gold)
  for (const [x, z] of [
    [10, 10],
    [11, 10],
    [10, 9],
    [11, 9],
    [11, 8],
  ])
    put(x, 7, z, ink)
  both(10, 1, 10, ink)
  both(10, 1, 9, ink)
  put(7, 7, 12, blue)
  put(6, 7, 12, blue)
  put(6, 7, 13, gold)
  // Feet.
  both(8, 1, 1, ink)
  both(8, 1, 0, ink)
  both(9, 1, 0, ink)
  both(8, 1, 2, blue)
  return hollow()
}

function rhino() {
  const { both, put, box, clear, hollow } = sculptor()
  const hide = '#8d99a6'
  const fold = '#6b7785'
  const horn = '#f6ecd2'
  // Four heavy legs.
  for (const x of [2, 3, 7, 8])
    for (let z = 0; z <= 1; z++) {
      both(x, 1, z, hide)
      both(x, 2, z, hide)
    }
  both(3, 2, 0, horn)
  both(8, 2, 0, horn)
  // A barrel in plates of armor.
  box([1, 9], 2, [2, 6], hide)
  box([2, 8], 3, [3, 5], hide)
  box([3, 7], 1, [7, 7], hide)
  for (let z = 2; z <= 6; z++) {
    both(4, z > 2 && z < 6 ? 3 : 2, z, fold)
    both(7, z > 2 && z < 6 ? 3 : 2, z, fold)
  }
  for (const x of [4, 7]) for (let s = 0; s < 2; s++) both(x, s, 7, fold)
  clear(1, 2, 6)
  clear(1, 2, 2)
  put(0, 7, 5, fold)
  put(0, 7, 4, fold)
  // A low, long head. The horns do the talking.
  box([10, 12], 1, [3, 6], hide)
  box([10, 11], 2, [3, 5], hide)
  box([13, 14], 1, [3, 4], hide)
  put(13, 7, 5, horn)
  put(14, 7, 5, horn)
  put(14, 7, 6, horn)
  put(14, 7, 7, horn)
  put(12, 7, 7, horn)
  both(14, 1, 4, fold)
  both(12, 1, 5, ink)
  both(10, 2, 6, fold)
  both(10, 2, 7, fold)
  return hollow()
}

function tortoise() {
  const { both, put, box, hollow } = sculptor()
  const shell = '#4f9d3a'
  const seam = '#2f7031'
  const skin = '#a9d977'
  const rim = '#5881d8'
  // The shell is a dome of three rings.
  const rings: [number, number][] = [
    [4.7, 2],
    [4.5, 3],
    [3.9, 4],
    [2.9, 5],
    [1.6, 6],
  ]
  for (const [radius, z] of rings)
    for (let x = 1; x <= 11; x++)
      for (let s = 0; s <= 5; s++) {
        const d = Math.hypot(x - 6, s)
        if (d > radius) continue
        const line = (x + z) % 4 === 0 || (s + z) % 4 === 1
        both(x, s, z, z === 2 ? rim : line ? seam : shell)
      }
  // Legs, tail and a long neck.
  for (const x of [3, 9])
    for (let z = 0; z <= 1; z++) {
      both(x, 3, z, skin)
      both(x, 2, z, skin)
      both(x - 1, 3, z, skin)
      both(x - 1, 2, z, skin)
    }
  put(0, 7, 1, skin)
  put(1, 7, 1, skin)
  box([11, 12], 1, [2, 3], skin)
  box([12, 14], 1, [4, 6], skin)
  both(14, 1, 6, ink)
  both(13, 1, 7, skin)
  put(13, 7, 7, skin)
  put(12, 7, 7, skin)
  return hollow()
}

function octopus() {
  const { both, put, hollow } = sculptor()
  const skin = '#b15fc4'
  const deep = '#8a3da0'
  const cup = '#f3c4ec'
  // A tall head on a narrow waist.
  const rings: [number, number][] = [
    [2.3, 3],
    [2.6, 4],
    [3.3, 5],
    [3.7, 6],
    [3.7, 7],
    [3.7, 8],
    [3.3, 9],
    [2.5, 10],
    [1.2, 11],
  ]
  for (const [radius, z] of rings)
    for (let x = 3; x <= 11; x++)
      for (let s = 0; s <= 4; s++) if (Math.hypot(x - 7, s) <= radius) both(x, s, z, skin)
  for (const [x, s, z] of [
    [6, 2, 10],
    [5, 1, 10],
    [8, 1, 11],
    [4, 3, 7],
    [5, 3, 8],
    [7, 0, 11],
  ])
    both(x, s, z, deep)
  // Eyes high on the front.
  for (const z of [6, 7]) both(10, 2, z, white)
  both(10, 1, 6, ink)
  both(10, 1, 7, white)
  // Eight arms, each with a curled tip.
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    const long = dx && dy ? 4 : 6
    for (let i = 1; i <= long; i++) {
      const z = i <= 2 ? 2 : i === 3 ? 1 : 0
      put(7 + dx * i, 7 + dy * i, z, i % 2 ? skin : deep)
      if (i === 2) put(7 + dx * i, 7 + dy * i, 3, skin)
      if (dx && dy && i < long) put(7 + dx * i, 7 + dy * (i + 1), z, skin)
    }
    put(7 + dx * long, 7 + dy * long, 1, cup)
  }
  put(7, 7, 2, deep)
  return hollow()
}

export const animals = { gecko, macaw, rhino, tortoise, octopus }
export type AnimalName = keyof typeof animals
export const animalNames = Object.keys(animals) as AnimalName[]

// Knocks an animal over: the same blocks, thrown outwards and stacked where they land.
export function rubble(blocks: Blocks, random = Math.random): Blocks {
  const pile: Blocks = new Map()
  const heights = new Map<string, number>()
  const middle = (field - 1) / 2
  const lowestFirst = [...blocks].sort((a, b) => pointOf(a[0]).z - pointOf(b[0]).z)
  for (const [key, color] of lowestFirst) {
    const from = pointOf(key)
    let best = { x: 0, y: 0, height: Infinity }
    // Of a few places it could roll to, a block settles in the lowest.
    for (let i = 0; i < 2 || best.height === Infinity; i++) {
      const angle = random() * 2 * Math.PI
      const throwTo = random() * random() * 11
      const x = Math.round(from.x + Math.cos(angle) * throwTo)
      const y = Math.round(from.y + Math.sin(angle) * throwTo)
      // The pile stays round, inside the field.
      if (Math.hypot(x - middle, y - middle) > middle) continue
      const height = heights.get(x + ',' + y) ?? 0
      if (height < best.height) best = { x, y, height }
    }
    heights.set(best.x + ',' + best.y, best.height + 1)
    pile.set(keyOf({ x: best.x, y: best.y, z: best.height }), color)
  }
  return pile
}
