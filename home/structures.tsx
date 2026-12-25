import { keyOf, type Blocks } from './animals.ts'
import { Sculpture } from './sculpture.tsx'

const orange = '#f7802f'
const blue = '#3178c6'
const gold = '#ffc62e'
const green = '#4f9d3a'
const lime = '#a9d977'
const purple = '#b15fc4'
const pink = '#f3c4ec'
const ink = '#4b504c'

// [x, y, z, color] for each block. Items stand in a line along x, keys in front of values.
function build(...all: [number, number, number, string][]): Blocks {
  return new Map(all.map(([x, y, z, color]) => [keyOf({ x, y, z }), color]))
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
type Block = [number, number, number, string]

// Each structure as blocks. A dark block is a key and height stands for order.
const structures = [
  {
    name: 'List',
    engine: 'ArrayList',
    use: 'Things in the order they came: messages, events, log lines.',
    blocks: build(...range(6).map((i): Block => [i, 0, 0, i % 2 ? '#ffb27a' : orange])),
  },
  {
    name: 'Map',
    engine: 'HashMap',
    use: 'Things you look up by key: users by id, settings by name.',
    blocks: build(
      ...range(3).flatMap((i): Block[] => [
        [i * 2, 1, 0, ink],
        [i * 2, 0, 0, blue],
      ]),
    ),
  },
  {
    name: 'Set',
    engine: 'HashSet',
    use: 'Things that are in or out: tags, votes, emails already sent.',
    blocks: build([0, 2, 0, gold], [2, 3, 0, orange], [2, 1, 0, purple], [4, 2, 0, blue], [4, 0, 0, green]),
  },
  {
    name: 'Sorted map',
    engine: 'SortedMap',
    use: 'Keys kept in order. That makes it an index, a leaderboard or the pages of a long list.',
    blocks: build(
      ...range(4).flatMap((i): Block[] => [
        [3 - i, 1, i, ink],
        ...range(i + 1).map((z): Block => [3 - i, 0, z, z === i ? green : lime]),
        ...range(i).map((z): Block => [3 - i, 1, z, '#8b918c']),
      ]),
    ),
  },
  {
    name: 'Sorted set',
    engine: 'SortedSet',
    use: 'Values kept in order, once each. One per word is enough to build a search.',
    blocks: build(
      ...range(4).flatMap((i) => range(i + 1).map((z): Block => [3 - i, 0, z, z === i ? purple : pink])),
    ),
  },
  {
    name: 'Splittable list',
    engine: 'LinkedArrayList',
    use: 'A long list you can cut, join and insert into anywhere, such as the text in an editor.',
    blocks: build(
      ...range(2).map((i): Block => [i, 0, 0, gold]),
      ...range(2).map((i): Block => [i + 3, 0, 2, orange]),
      ...range(2).map((i): Block => [i + 6, 0, 0, gold]),
    ),
  },
]

export function Structures() {
  return (
    <section>
      <div className="section-words">
        <h2>Six structures to build with</h2>
        <p>
          Put any of them inside any other, as deep as you like. There’s no query planner to second-guess.
          You choose how your data is found, so you can tell what’s fast by reading your own code.
        </p>
      </div>
      <ul className="structures">
        {structures.map(({ name, engine, use, blocks }) => (
          <li key={name}>
            <Sculpture portrait={1.9} blocks={blocks} motion="none" label="" />
            <h3>{name}</h3>
            <p>{use}</p>
            <code>{engine}</code>
          </li>
        ))}
      </ul>
    </section>
  )
}
