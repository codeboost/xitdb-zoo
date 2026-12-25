import { memo, useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Moment } from './live-file.ts'

const Text = ({ children }: { children: string }) => (
  <span className="string">{JSON.stringify(children)}</span>
)

const Entry = memo(({ at, color, on }: { at: string; color: string; on: boolean }) => (
  <span className={on ? 'entry on' : 'entry'} data-key={at}>
    <Text>{at}</Text>: <i style={{ background: color }} />
    <Text>{color}</Text>
  </span>
))

// The version on screen as one value. Folded, it spells out a single block. Open, it lists
// them all, and an entry and its block in the animal point at each other.
export function HeroValue({
  moment,
  pointed,
  onPoint,
}: {
  moment: Moment
  // The block of the animal under the pointer.
  pointed: string | null
  onPoint: (key: string | null) => void
}) {
  const { animal, change, blocks } = moment
  const [open, setOpen] = useState(false)
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const found = pointed !== null && blocks.has(pointed)
  // Without a block to spell out, the folded value shows the last one that went in.
  const key = found ? pointed : [...blocks.keys()].pop()

  useEffect(() => {
    if (open) panel.current!.scrollIntoView({ block: 'nearest' })
  }, [open])
  // Scrolls the list only. scrollIntoView would move the page along with it.
  useEffect(() => {
    const entry = open && found && list.current!.querySelector<HTMLElement>(`[data-key="${pointed}"]`)
    if (!entry) return
    const seen = list.current!.getBoundingClientRect()
    const { top, bottom } = entry.getBoundingClientRect()
    if (top < seen.top || bottom > seen.bottom)
      list.current!.scrollTop += top - seen.top - seen.height / 2
  }, [open, pointed, found])

  function toggle() {
    setOpen(!open)
    onPoint(null)
  }
  return (
    <div className={open ? 'hero-value open' : 'hero-value'} ref={panel}>
      <p>
        <strong>This {animal} is a map in a xitdb database,</strong> running in your browser.{' '}
        {open
          ? 'Point at an entry to find its block, or at a block to find its entry.'
          : 'Point at a block to see its entry, or open the map to see them all.'}
      </p>
      <div className="snippet">
        {open ? (
          <div
            className="entries"
            id={id}
            ref={list}
            tabIndex={0}
            role="region"
            aria-label={`Everything stored for the ${animal}`}
            onPointerOver={(event) =>
              onPoint((event.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key ?? null)
            }
            onPointerLeave={() => onPoint(null)}
          >
            <div>{'{'}</div>
            <div className="in">
              <Text>animal</Text>: <Text>{animal}</Text>,
            </div>
            <div className="in">
              <Text>change</Text>: <Text>{change}</Text>,
            </div>
            <div className="in">
              <Text>blocks</Text>: {'{ '}
              <span className="comment">// {blocks.size} entries</span>
            </div>
            <div className="columns">
              {[...blocks].map(([at, color]) => (
                <div key={at}>
                  <Entry at={at} color={color} on={at === pointed} />,
                </div>
              ))}
            </div>
            <div className="in">{'}'}</div>
            <div>{'}'}</div>
          </div>
        ) : (
          // The button beside it does the same for the keyboard.
          <code id={id} onClick={toggle}>
            <span>
              {'{ '}
              <Text>animal</Text>: <Text>{animal}</Text>,
            </span>{' '}
            <span>
              <Text>blocks</Text>:{' {'}
            </span>{' '}
            {key && (
              <span>
                <Entry at={key} color={blocks.get(key)!} on={found} />
                {blocks.size > 1 && ','}
              </span>
            )}{' '}
            <span>
              {blocks.size > 1 && <span className="comment">…{blocks.size - 1} more</span>}
              {' } }'}
            </span>
          </code>
        )}
        <button type="button" aria-expanded={open} aria-controls={id} onClick={toggle}>
          {open ? 'Close' : 'Open'} <span className="sr-only">the {animal}’s map</span>
          <ChevronDown />
        </button>
      </div>
    </div>
  )
}
