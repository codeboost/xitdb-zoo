import { useMemo, useState } from 'react'
import { Unplug } from 'lucide-react'
import { recordSwap } from './power-cut.ts'
import { Sculpture } from './sculpture.tsx'

const number = (n: number) => n.toLocaleString('en-US')

// Every position of the slider is a real file: the bytes on disk after that many writes,
// opened again with xitdb.
export function Plug() {
  const swap = useMemo(() => recordSwap('gecko', 'tortoise'), [])
  const all = swap.writes.length
  const [cut, setCut] = useState(Math.round(all * 0.62))
  const [pulled, setPulled] = useState(0)
  const { moment, found } = useMemo(() => swap.reopen(cut), [swap, cut])
  const done = moment.animal === 'tortoise'
  const pointer = swap.writes[all - 1]
  function pull(to: number) {
    setCut(to)
    setPulled(pulled + 1)
  }
  const percent = (bytes: number) => (bytes / swap.size) * 100 + '%'
  return (
    <section className="split plug-section">
      <div className="split-words">
        <h2>Pull the plug whenever you like</h2>
        <p>
          Here xitdb is replacing the gecko with a tortoise, which takes {number(all)} writes. Choose
          when the power fails. The page then opens whatever was left on disk.
        </p>
        <p>
          New data goes at the end of the file, where nobody looks yet. The very last write is{' '}
          {pointer.bytes.length} bytes near the start that point to it. Until those land, there is no
          tortoise. There is never half a tortoise.
        </p>
        <button className="primary" onClick={() => pull(Math.floor(Math.random() * all))}>
          <Unplug /> Pull the plug
        </button>
        {pulled > 0 && (
          <p className="tally" aria-live="polite">
            Pulled {number(pulled)} {pulled === 1 ? 'time' : 'times'}. Broken files: 0.
          </p>
        )}
      </div>
      <figure className="plug">
        <Sculpture
          blocks={moment.blocks}
          label={`The reopened file holds a ${moment.animal} with ${moment.blocks.size} blocks`}
        />
        <p className="plug-result" aria-live="polite">
          {cut === all ? (
            <strong>All {number(all)} writes landed.</strong>
          ) : (
            <strong>
              Power failed after {number(cut)} of {number(all)} writes.
            </strong>
          )}{' '}
          The file opens with a whole {moment.animal}, all {moment.blocks.size} blocks of it.
        </p>
        <div className="disk" data-done={done || undefined}>
          <div className="disk-bytes">
            <i className="disk-start" />
            <i className="disk-old" style={{ width: percent(swap.before) }}>
              Gecko
            </i>
            <i className="disk-new" style={{ width: percent(swap.size - swap.before) }}>
              <b style={{ width: ((found - swap.before) / (swap.size - swap.before)) * 100 + '%' }} />
              <span>{done ? 'Tortoise' : 'Not visible yet'}</span>
            </i>
          </div>
          <svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={done ? 'M8 2 C8 62 700 62 700 6' : 'M8 2 C8 46 210 46 210 6'}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <i className="tip" style={{ left: done ? '70%' : '21%' }} />
        </div>
        <input
          type="range"
          min={0}
          max={all}
          value={cut}
          aria-label="Writes that reach the disk before the power fails"
          onChange={(event) => setCut(Number(event.target.value))}
        />
      </figure>
    </section>
  )
}
