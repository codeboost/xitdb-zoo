import { useState } from 'react'
import { Materials, Tile } from './diagrams'
import { fullLeaf, insertInFullLeaf, locateRank } from './model.ts'

export function listCaptions(index: number) {
  const { counts } = insertInFullLeaf(index)
  const { child, slot } = locateRank(counts, index)
  return [
    'A single leaf holds all 16 values. Every slot is full.',
    (index === 16 ? 'Append X after P.' : 'Make room for X before ' + fullLeaf[index] + '.') +
      ' Now there are 17 entries.',
    'Split the entries into two leaves of 8 and 9.',
    'Index ' +
      index +
      ' lands in the ' +
      (child === 0 ? 'left' : 'right') +
      ' leaf at slot ' +
      slot +
      '.',
  ]
}

const oldX = (i: number) => 55 + i * 38
const insertX = (i: number) => 52 + i * 36
const finalX = (i: number) => (i < 8 ? 38 + i * 35 : 362 + (i - 8) * 35)
const leafCenters = [(finalX(0) + finalX(7)) / 2, (finalX(8) + finalX(16)) / 2]

export function ListDiagram({
  index,
  step,
  change,
}: {
  index: number
  step: number
  change: (n: number) => void
}) {
  const { items, counts } = insertInFullLeaf(index)
  const { child, slot } = locateRank(counts, index)
  const split = step >= 2
  return (
    <svg
      viewBox="0 0 680 460"
      className="list-tree"
      aria-label={'Insert X at index ' + index + ' in a full leaf'}
    >
      <Materials />
      <text className="row-label" x="340" y="27" textAnchor="middle">
        Original leaf · 16 of 16
      </text>
      {fullLeaf.map((letter, i) => (
        <g
          key={letter}
          className="slot"
          role="button"
          aria-label={'Insert X before ' + letter}
          tabIndex={0}
          aria-pressed={i === index}
          onClick={() => change(i)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              change(i)
            }
          }}
          transform={'translate(' + oldX(i) + ' 74)'}
        >
          <g className="lift">
            <Tile text={letter} tone="old" width={34} />
          </g>
        </g>
      ))}
      <g className="position" transform={'translate(' + (oldX(index) - 19) + ' 114)'}>
        <path d="M0 0L-7 11H7Z" fill="var(--accent)" />
        <text x="0" y="35" className="new" textAnchor="middle">
          {index}
        </text>
      </g>
      {step < 2 && (
        <text className="version" textAnchor="middle" x="340" y="218">
          {step === 0 ? 'Where will X fit?' : 'Temporary sequence · 17 entries'}
        </text>
      )}
      <g className={'branch-counts' + (step === 3 ? ' revealed' : '')}>
        <text textAnchor="middle" className="row-label" x="340" y="188">
          Root · child counts
        </text>
        {counts.map((count, i) => {
          const x = 294 + i * 92
          const destination = leafCenters[i]
          return (
            <g key={i}>
              <path
                pathLength={1}
                className={'wire ' + (i === child ? 'new' : 'shared') + (step === 3 ? ' visible' : '')}
                d={'M' + x + ' 243 C' + x + ' 320 ' + destination + ' 273 ' + destination + ' 348'}
              />
              <g className="cell" transform={'translate(' + x + ' 233)'}>
                <Tile text={count} tone={i === child ? 'new' : 'shared'} width={86} />
              </g>
            </g>
          )
        })}
      </g>
      {step === 2 && (
        <text className="version" x="340" y="240" textAnchor="middle">
          17 entries → 8 left + 9 right
        </text>
      )}
      {split &&
        leafCenters.map((x, i) => (
          <g key={i}>
            <rect
              x={x - (counts[i] * 35 + 12) / 2}
              y="329"
              width={counts[i] * 35 + 12}
              height="76"
              rx="12"
              className="leaf-frame"
            />
            <text textAnchor="middle" x={x} y="442" className={child === i ? 'new' : 'shared'}>
              {child === i ? 'X at slot ' + slot : i === 0 ? 'Indices 0–7' : 'Indices 8–16'}
            </text>
          </g>
        ))}
      {items.map((letter, i) => {
        const inserted = letter === 'X'
        const x =
          step === 0
            ? inserted
              ? 340
              : oldX(fullLeaf.indexOf(letter))
            : split
              ? finalX(i)
              : insertX(i)
        const y = step === 0 ? (inserted ? 297 : 74) : split ? 362 : 279
        return (
          <g
            key={letter}
            className="moving-cell cell"
            transform={'translate(' + x + ' ' + y + ')'}
            style={{ opacity: step === 0 && !inserted ? 0 : 1 }}
          >
            <Tile tone={inserted ? 'new' : 'shared'} text={letter} width={32} />
          </g>
        )
      })}
      {step === 0 && (
        <text className="new" x="340" y="390" textAnchor="middle">
          {index === 16 ? 'Append at index 16' : 'Insert at index ' + index}
        </text>
      )}
      {step === 1 && (
        <g className="position" transform={'translate(' + insertX(7.5) + ' 280)'}>
          <path d="M0 -43V54" stroke="var(--accent)" strokeDasharray="4 4" strokeWidth="2" />
          <text x="0" y="100" textAnchor="middle">
            Split after 8
          </text>
        </g>
      )}
    </svg>
  )
}

function SliceDemo({ items }: { items: string[] }) {
  const [offset, setOffset] = useState(4)
  const [requestedSize, setSize] = useState(7)
  const size = Math.min(requestedSize, items.length - offset)
  const [join, setJoin] = useState(false)
  const selected = items.slice(offset, offset + size)
  return (
    <figure className="depth slice-demo">
      <figcaption>Slice the new list</figcaption>
      <div className="sequence">
        {items.map((item, i) => (
          <span key={item} className={i >= offset && i < offset + size ? 'kept' : ''}>
            {item}
          </span>
        ))}
      </div>
      <label>
        Offset <output>{offset}</output>
        <input
          type="range"
          min="0"
          max={items.length}
          value={offset}
          onChange={(e) => setOffset(+e.target.value)}
        />
      </label>
      <label>
        Length <output>{size}</output>
        <input
          type="range"
          min="0"
          max={items.length - offset}
          value={size}
          onChange={(e) => setSize(+e.target.value)}
        />
      </label>
      <label className="concat">
        <input type="checkbox" checked={join} onChange={() => setJoin(!join)} /> Concatenate [Q, R]
      </label>
      <code>
        slice({offset}, {size}){join ? ' · concat([Q, R])' : ''}
      </code>
      <div
        className="sequence result"
        aria-live="polite"
        style={{
          gridTemplateColumns:
            'repeat(' + Math.max(17, selected.length + (join ? 2 : 0)) + ', minmax(0,1fr))',
        }}
      >
        {selected.map((item) => (
          <span className="kept" key={item}>
            {item}
          </span>
        ))}
        {join && (
          <>
            <span className="joined">Q</span>
            <span className="joined">R</span>
          </>
        )}
        {!join && !selected.length && <em>Empty list</em>}
      </div>
    </figure>
  )
}

export function ListDetails({ index }: { index: number }) {
  const { counts, items } = insertInFullLeaf(index)
  const { slot, child } = locateRank(counts, index)
  return (
    <>
      <h2>Why keep counts?</h2>
      <p>
        A LinkedArrayList stores its values in the leaves of a B-tree. A branch records how many entries
        each child holds. Unlike the fixed ranges in an ArrayList, these counts can change as the list
        grows.
      </p>
      <p>
        Choose an insertion position by selecting a letter in the original leaf, or move the slider to
        16 to append. Zig reserves a slot for X in a temporary sequence. A leaf has room for 16 entries,
        so the 17th forces a split. The new root records the counts <code>[8, 9]</code>.
      </p>
      <p>
        To read X at index <b>{index}</b>, compare that index with 8.{' '}
        {child === 0
          ? 'It falls inside the first eight entries, so read slot ' + slot + ' in the left leaf.'
          : 'Skip the left leaf and subtract its count. The right leaf holds X at slot ' +
            index +
            ' − 8 = ' +
            slot +
            '.'}
      </p>
      <p>
        Lookup and insertion take <b>O(log n)</b> tree levels. Inserting a value can split nodes along
        that path. Unchanged subtrees outside the path can stay shared with the old version.
      </p>
      <SliceDemo items={items} />
      <p>
        To slice, xitdb splits at the offset, then splits the remaining tree at the requested length. It
        keeps the middle section. Concatenation joins trees at their edges. Large lists can reuse whole
        subtrees, even when a boundary leaf has to be rebuilt.
      </p>
    </>
  )
}
