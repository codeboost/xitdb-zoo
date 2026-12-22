import { useRef, useState, type FormEvent } from 'react'
import { Cube, Materials, Tile, type Tone } from './diagrams'
import { blocksIn, type Block } from './lab.ts'
import { fruitMap, growingMap, hashLookup, maxKeys, queries, type PutResult } from './model.ts'

const hex = (n: number) => n.toString(16).toUpperCase()
const hash4 = (n: number) => '0x' + hex(n).padStart(4, '0')
const rootX = (slot: number) => 40 + slot * 40
const childX = (slot: number) => 26 + slot * 27
const routes = queries.map((q) => hashLookup(q.hash))
// The layout has a row for the root block and a row for one child block.
const branch = fruitMap.slots.findIndex((cell) => cell?.kind === 'block')
const child = fruitMap.slots[branch] as Block
const pairsIn = (block: Block, x: (slot: number) => number, y: number) =>
  block.slots.flatMap((cell, slot) =>
    cell?.kind === 'pair'
      ? [{ pair: cell, x: x(slot), y, query: queries.findIndex((q) => q.key === cell.key) }]
      : [],
  )
const pairs = [...pairsIn(fruitMap, rootX, 150), ...pairsIn(child, childX, 292)].sort(
  (a, b) => a.query - b.query,
)

export function hashCaptions(index: number) {
  const { key, hash } = queries[index]
  const {
    slots: [first, second],
    entry,
  } = routes[index]
  return [
    'The caller supplies 0x' + hex(hash) + ' for “' + key + '”.',
    hex(first) + ' is the rightmost digit. Visit root slot ' + first + '.',
    second === undefined
      ? 'This slot points directly to a key–value pair.'
      : 'Follow the branch. Digit ' + hex(second) + ' selects slot ' + second + '.',
    entry
      ? 'The full hash matches. Return ' + entry.value + ' for “' + key + '”.'
      : 'Slot ' + second + ' is empty. The map has no “' + key + '” entry.',
  ]
}

export function KeyPicker({ value, change }: { value: number; change: (n: number) => void }) {
  return (
    <div className="keys" role="group" aria-label="Key to look up">
      {queries.map(({ key }, i) => (
        <button key={key} aria-pressed={i === value} onClick={() => change(i)}>
          {key}
        </button>
      ))}
    </div>
  )
}

function IndexRow({
  level,
  chosen,
  active,
  final,
}: {
  level: number
  chosen: number | undefined
  active: boolean
  final: boolean
}) {
  const center = level === 0 ? rootX : childX
  return (
    <g transform={'translate(0 ' + (level === 0 ? 130 : 257) + ')'}>
      {Array.from({ length: 16 }, (_, slot) => {
        const selected = active && chosen === slot
        const tone = selected ? (final ? 'new' : 'shared') : 'old'
        return (
          <g key={slot} className="cell" transform={'translate(' + center(slot) + ' 0)'}>
            <g transform={level === 0 ? 'scale(1)' : 'scale(.91 .88)'}>
              <Tile text={hex(slot)} tone={tone} width={level === 0 ? 36 : 27} />
            </g>
          </g>
        )
      })}
    </g>
  )
}

export function HashDiagram({
  index,
  step,
  change,
}: {
  index: number
  step: number
  change: (i: number) => void
}) {
  const { key, hash } = queries[index]
  const {
    slots: [first, second],
    entry,
  } = routes[index]
  const miss = !entry && step === 3
  const digits = hex(hash).split('')
  const root = rootX(first)
  const split = rootX(branch)
  const missX = second === undefined ? root : childX(second)
  return (
    <svg viewBox="0 0 680 460" className="map-tree" aria-label={'Hash lookup for ' + key}>
      <Materials />
      <text className="query" x="262" y="46" textAnchor="end">
        get(&quot;{key}&quot;)
      </text>
      <text x="273" y="46">
        → 0x
      </text>
      {digits.map((digit, i) => {
        const color =
          (step >= 1 && i === 3) || (step >= 2 && i === 2 && second !== undefined) ? 'shared' : 'old'
        return (
          <g key={i} transform={'translate(' + (355 + i * 47) + ' 0)'}>
            <rect className={'bits ' + color} x="-20" y="13" width="40" height="46" rx="8" />
            <text className={'digits ' + color} y="44" textAnchor="middle">
              {digit}
            </text>
          </g>
        )
      })}
      <path
        pathLength={1}
        className={'wire shared' + (step >= 1 ? ' visible' : '')}
        d={'M496 60 C496 90 ' + root + ' 78 ' + root + ' 114'}
      />
      <path
        className={'wire old' + (step < 2 || second === undefined ? ' visible' : '')}
        d={'M' + split + ' 151 V230'}
      />
      <rect className="leaf-frame" x="7" y="230" width="443" height="64" rx="10" />
      {second !== undefined && (
        <path
          pathLength={1}
          className={'wire shared' + (step >= 2 ? ' visible' : '')}
          d={`M${split} 151 C${split} 204 ${childX(second)} 181 ${childX(second)} 244`}
        />
      )}
      <text className="row-label" x="27" y="96">
        Root
      </text>
      <text className="row-label" x="27" y="199">
        Child block
      </text>
      {pairs.map(({ pair: { key: name, value }, x, y, query: i }) => {
        const selected = index === i && step === 3
        const color: Tone = selected ? 'new' : 'old'
        return (
          <g key={name}>
            <path className="wire visible old" d={'M' + x + ' ' + y + ' V373'} />
            {selected && (
              <path pathLength={1} className="route-trace" d={'M' + x + ' ' + y + ' V348'} />
            )}
            <g
              className="node"
              role="button"
              aria-label={'Look up ' + name}
              aria-pressed={index === i}
              tabIndex={0}
              transform={'translate(' + x + ' 374)'}
              onClick={() => change(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  change(i)
                }
              }}
            >
              <g className="lift">
                <g transform="scale(.95)">
                  <Cube tone={color} root={false} />
                </g>
                <text className={color} y="69" textAnchor="middle">
                  {name} → {value}
                </text>
              </g>
            </g>
          </g>
        )
      })}
      {miss && (
        <g>
          <path className="wire visible new" d={'M' + missX + ' 292V348'} />
          <text className="new" textAnchor="middle" x={missX} y="374">
            empty
          </text>
        </g>
      )}
      <IndexRow
        level={0}
        chosen={first}
        active={step >= 1}
        final={step === 3 && second === undefined}
      />
      <IndexRow level={1} chosen={second} active={step >= 2} final={step === 3} />
    </svg>
  )
}

// One block of the map as a row of 16 slots, followed by its child blocks.
function Trie({
  block,
  since,
  route,
  path = [],
}: {
  block: Block
  since: number
  route: readonly number[]
  path?: readonly number[]
}) {
  const tagged = since > 0
  const visited = path.every((slot, level) => route[level] === slot) ? route[path.length] : -1
  const fresh = (offset: number) => (tagged && offset >= since ? ' fresh' : '')
  return (
    <>
      <li style={{ marginLeft: path.length * 18 }}>
        <div className="trie-head">
          <span>{path.length ? 'Child block at ' + path.map(hex).join(' › ') : 'Root block'}</span>
          {tagged && (
            <em className={fresh(block.offset)}>
              {block.offset >= since ? 'written by this put' : 'reused'}
            </em>
          )}
        </div>
        <div className="trie-slots">
          {block.slots.map((cell, slot) => (
            <span
              key={slot}
              title={
                'Slot ' +
                hex(slot) +
                ': ' +
                (!cell ? 'empty' : cell.kind === 'block' ? 'child block' : cell.key + ' → ' + cell.value)
              }
              className={
                (cell ? 'used' + fresh(cell.offset) : '') +
                (cell?.kind === 'block' ? ' branch' : '') +
                (slot === visited ? ' visited' : '')
              }
            >
              {hex(slot)}
            </span>
          ))}
        </div>
        <div className="trie-pairs">
          {block.slots.map(
            (cell, slot) =>
              cell && (
                <span key={slot} className={fresh(cell.offset)}>
                  {hex(slot)} · {cell.kind === 'block' ? 'child block' : cell.key + ' → ' + cell.value}
                </span>
              ),
          )}
        </div>
      </li>
      {block.slots.map(
        (cell, slot) =>
          cell?.kind === 'block' && (
            <Trie key={slot} block={cell} since={since} route={route} path={[...path, slot]} />
          ),
      )}
    </>
  )
}

function describePut(put: PutResult) {
  const name = '“' + put.key + '”'
  if (put.status === 'clash')
    return (
      name +
      ' and “' +
      put.other +
      '” share the hash ' +
      hash4(put.hash) +
      '. With hashes this short, xitdb would treat them as one key. Try another key.'
    )
  if (put.status === 'full')
    return 'This map holds ' + maxKeys + ' keys at most. Reset it to start again.'
  const place =
    put.slots.length === 1
      ? 'root slot ' + hex(put.slots[0])
      : 'slots ' + put.slots.map(hex).join(' → ')
  return (
    name +
    (put.status === 'added'
      ? ' hashes to ' + hash4(put.hash) + '. Reading its digits from the right, it lands at ' + place
      : ' was already at ' + place + '. Its value is now ' + put.value) +
    '. xitdb appended ' +
    put.appended +
    ' bytes. It wrote ' +
    put.written +
    (put.written === 1 ? ' block' : ' blocks') +
    ' and reused ' +
    (put.reused || 'none') +
    '.'
  )
}

function GrowDemo() {
  const [map, setMap] = useState(growingMap)
  const [key, setKey] = useState('kiwi')
  const [value, setValue] = useState('3')
  const [last, setLast] = useState<PutResult | null>(null)
  const [route, setRoute] = useState<readonly number[]>([])
  const input = useRef<HTMLInputElement>(null)
  const name = key.trim()
  function put(event: FormEvent) {
    event.preventDefault()
    const result = map.put(name, Math.min(99, Number(value)))
    setLast(result)
    if (result.status === 'added' || result.status === 'replaced') {
      setRoute(result.slots)
      setKey('')
    }
    input.current?.focus()
  }
  const tree = map.tree()
  // Before the first put that lands, nothing counts as newly written.
  const since = route.length ? map.since() : 0
  return (
    <figure className="depth grow">
      <figcaption>Grow the map</figcaption>
      <p>
        This is a second copy of the fruit map. Each put commits a new version. Orange marks what the
        latest put wrote. Green was already there and is shared with the version before.
      </p>
      <form className="put-form" onSubmit={put}>
        <span aria-hidden="true">put(</span>
        <input
          ref={input}
          type="text"
          aria-label="Key"
          placeholder="key"
          maxLength={8}
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <span aria-hidden="true">,</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Value"
          maxLength={2}
          value={value}
          onChange={(e) => {
            if (/^\d*$/.test(e.target.value)) setValue(e.target.value)
          }}
        />
        <span aria-hidden="true">)</span>
        <button className="send" disabled={!name || value === ''}>
          Put
        </button>
        <button
          type="button"
          onClick={() => {
            setMap(growingMap())
            setLast(null)
            setRoute([])
            setKey('kiwi')
            setValue('3')
          }}
        >
          Reset map
        </button>
      </form>
      <p role="status">
        {last
          ? describePut(last)
          : 'Try “kiwi”, the key the lookup above could not find. Then add keys of your own.'}
      </p>
      <ul className="trie" aria-label={'The map’s ' + blocksIn(tree).length + ' blocks'}>
        <Trie block={tree} since={since} route={route} />
      </ul>
    </figure>
  )
}

export function HashDetails({ index, change }: { index: number; change: (n: number) => void }) {
  const { key, hash } = queries[index]
  const { slots, entry } = routes[index]
  return (
    <>
      <h2>Which way through the trie?</h2>
      <p>
        A HashMap uses a tree of 16-slot blocks called a hash trie. The application supplies a hash for
        each key. We use short, illustrative 16-bit hashes here so you can follow every digit.
      </p>
      <p>
        The map above is a real xitdb database. The TypeScript engine builds it in memory when the
        page loads. The diagram is drawn from the blocks it wrote, and each route is the list of
        slots it reads during a lookup.
      </p>
      <p>
        One hexadecimal digit represents four bits. The Zig implementation reads the least significant
        digit first. For <code>{key}</code>, read <code>0x{hex(hash)}</code> from right to left.{' '}
        {slots.length === 1
          ? 'Slot ' + slots[0] + ' already points to a pair, so the search stops after one block.'
          : 'Slot ' +
            slots[0] +
            ' points to a child block. The next digit takes you to slot ' +
            slots[1] +
            ' there.'}{' '}
        {entry
          ? 'The stored hash matches, so the result is ' + entry.value + '.'
          : 'That slot is empty, so the lookup ends with no result.'}
      </p>
      <figure className="depth key-table">
        <figcaption>Try a different route</figcaption>
        <div className="table-head">
          <span>Key</span>
          <span>Hash</span>
          <span>Slots</span>
          <span>Value</span>
        </div>
        {queries.map((q, i) => (
          <div key={q.key} className={i === index ? 'chosen' : ''}>
            <button aria-pressed={i === index} onClick={() => change(i)}>
              {q.key}
            </button>
            <code>0x{hex(q.hash)}</code>
            <span>{routes[i].slots.join(' → ')}</span>
            <span>{routes[i].entry?.value ?? 'missing'}</span>
          </div>
        ))}
      </figure>
      <p>
        Look at pear and plum. Both hashes end in 5. When the second key arrives, xitdb replaces the
        pointer to the first pair with a pointer to a new block. The next digits, 3 and B, put the pairs
        in separate slots.
      </p>
      <GrowDemo />
      <p>
        A lookup visits <b>O(d)</b> blocks for a path of depth <b>d</b>. Each level consumes four bits,
        so a 160-bit hash allows at most 40 levels. At a pair, Zig checks the entire hash. The caller
        needs a consistent hash convention across reads and writes.
      </p>
    </>
  )
}
