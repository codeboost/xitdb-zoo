import { useState } from 'react'
import { Materials, Tile, type Tone } from './diagrams'
import { locateRank, sortedKeys, sortedLeaves, sortedRank } from './model.ts'

const ranges = ['< 18', '18–33', '≥ 34']
const counts = sortedLeaves.map((leaf) => leaf.length)

export function rankCaptions(index: number) {
  const { key, child, skipped, local, rank, found } = sortedRank(index)
  return [
    'How many keys come before “' + key + '”?',
    'Visit leaf ' + (child + 1) + '. Earlier leaves account for ' + skipped + ' keys.',
    'A binary search finds ' + local + ' smaller ' + (local === 1 ? 'key' : 'keys') + ' in this leaf.',
    found
      ? 'Key “' + key + '” is at rank ' + rank + '.'
      : '“' + key + '” is missing. It would be inserted at rank ' + rank + '.',
  ]
}

export function RankDiagram({
  index,
  step,
  change,
}: {
  index: number
  step: number
  change: (n: number) => void
}) {
  const { key, child, skipped, local, rank, found } = sortedRank(index)
  return (
    <svg viewBox="0 0 680 460" className="rank-tree" aria-label={'Rank of key ' + key}>
      <Materials />
      <text className="query" textAnchor="middle" x="340" y="24">
        rank(&quot;{key}&quot;)
      </text>
      {sortedLeaves.map((leaf, i) => {
        const x = 120 + 220 * i,
          root = 202 + 138 * i
        const active = i === child && step >= 1
        const earlier = i < child && step >= 1
        const color: Tone = active ? 'new' : earlier ? 'shared' : 'old'
        return (
          <g key={i}>
            <text className={'row-label ' + color} textAnchor="middle" x={root} y="61">
              {ranges[i]}
            </text>
            <path className="wire visible old" d={`M${root} 118 C${root} 149 ${x} 147 ${x} 183`} />
            <path
              className={'wire ' + color + (active || earlier ? ' visible' : '')}
              pathLength={1}
              d={`M${root} 118 C${root} 149 ${x} 147 ${x} 183`}
            />
            <g transform={`translate(${root} 95)`} className="cell">
              <Tile text={leaf.length + ' keys'} width={128} tone={color} />
            </g>
            <rect
              x={x - 99}
              y="183"
              width="198"
              height="183"
              rx="14"
              className={'leaf-frame' + (active ? ' active' : '')}
            />
            {leaf.map((entry, j) => {
              const selected = i === child && j === local && found
              const counted = (step >= 2 && i === child && j < local) || (step === 3 && i < child)
              const tone = selected && step >= 2 ? 'new' : counted ? 'shared' : 'old'
              return (
                <g
                  key={entry}
                  className="slot"
                  role="button"
                  aria-pressed={selected}
                  aria-label={'Find the rank of ' + entry}
                  tabIndex={0}
                  transform={`translate(${x - 60 + (j % 3) * 60} ${214 + Math.floor(j / 3) * 56})`}
                  onClick={() => change(+entry)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      change(+entry)
                    }
                  }}
                >
                  <g className="lift">
                    <g transform="scale(1 .9)">
                      <Tile width={51} tone={tone} text={entry} />
                    </g>
                  </g>
                </g>
              )
            })}
            {active && step >= 2 && !found && (
              <g
                transform={`translate(${x - 90 + (local === 9 ? 3 : local % 3) * 60} ${214 + Math.min(2, Math.floor(local / 3)) * 56})`}
              >
                <g className="insertion">
                  <path d="M0 -21V29" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
                  <circle cy="-20" r="4" fill="var(--accent)" />
                </g>
              </g>
            )}
            <text x={x} y="397" className={color} textAnchor="middle">
              {earlier
                ? 'Skip ' + leaf.length
                : active && step >= 2
                  ? local + ' smaller'
                  : 'Leaf ' + (i + 1)}
            </text>
          </g>
        )
      })}
      <text key={step + '-' + key} className="equation" x="340" y="447" textAnchor="middle">
        {step === 0
          ? 'Compare with 18 and 34'
          : step === 1
            ? skipped + ' + ?'
            : step === 2
              ? skipped + ' + ' + local
              : (found ? 'Rank' : 'Insertion rank') + ' = ' + skipped + ' + ' + local + ' = ' + rank}
      </text>
    </svg>
  )
}

function Pages() {
  const [offset, setOffset] = useState(13)
  const { child, slot } = locateRank(counts, offset)
  const page = sortedKeys.slice(offset, offset + 5)
  return (
    <figure className="depth pagination">
      <figcaption>Jump to a page by rank</figcaption>
      <label>
        Start at rank {offset}
        <input
          type="range"
          min={0}
          max={sortedKeys.length - 1}
          value={offset}
          onChange={(e) => setOffset(+e.target.value)}
        />
      </label>
      <div className="page-keys">
        {page.map((k, i) => (
          <span key={k} className={i + slot >= counts[child] ? 'next-leaf' : ''}>
            {k}
          </span>
        ))}
      </div>
      <div className="page-actions">
        <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 5))}>
          Previous
        </button>
        <button disabled={offset + 5 >= sortedKeys.length} onClick={() => setOffset(offset + 5)}>
          Next
        </button>
      </div>
      <p aria-live="polite">
        Start in leaf {child + 1} at slot {slot}.{' '}
        {slot + page.length > counts[child]
          ? 'The orange keys come from the next leaf.'
          : offset + page.length === sortedKeys.length
            ? 'This is the end of the map.'
            : 'The page fits in one leaf.'}
      </p>
    </figure>
  )
}

export function RankDetails({ index }: { index: number }) {
  const { key, skipped, local, rank, found } = sortedRank(index)
  return (
    <>
      <h2>Count the keys you skip</h2>
      <p>
        A SortedMap stores entries in the leaves of a B+ tree. Its branches hold separator keys for
        choosing a child and counts for skipping entire subtrees. Here the keys are two-digit strings,
        so their byte order matches their numeric order.
      </p>
      <p>
        The separators are <code>18</code> and <code>34</code>. A key equal to a separator goes to its
        right. Try moving from 17 to 18. The search moves to a different leaf, yet the rank stays at 8.
      </p>
      <p>
        For <code>{key}</code>, the earlier leaves contain {skipped} keys. Binary search finds {local}{' '}
        smaller {local === 1 ? 'key' : 'keys'} in the chosen leaf. Their sum is <b>{rank}</b>.{' '}
        {found
          ? 'That is the zero-based position of this key.'
          : 'This key is absent. Its rank tells you where it would fit.'}
      </p>
      <Pages />
      <p>
        Going the other way, <code>iteratorFromIndex</code> subtracts subtree counts to find the first
        entry on a page. Finding a rank or seeking to one takes <b>O(log n)</b> time for fixed-size
        keys. Reading the next <b>k</b> entries brings the usual page cost to <b>O(log n + k)</b>.
      </p>
    </>
  )
}
