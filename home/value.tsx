import { memo, useEffect, useRef } from 'react'
import type { Changes } from './draft.ts'
import type { LiveFile, Moment } from './live-file.ts'

// Everything the database holds, in the typed notation of University: a list with one map
// per version. The version on screen is written out and the others are folded to a line.
export function Value({
  file,
  at,
  changes,
  seek,
  onPoint,
}: {
  file: LiveFile
  at: number
  changes: Changes
  seek: (at: number) => void
  onPoint: (key: string | null) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  // Scrolls the box only. scrollIntoView would move the page along with it.
  useEffect(() => {
    const open = box.current!.querySelector<HTMLElement>('.open')!
    box.current!.scrollTop = open.offsetTop - 60
  }, [at])
  useEffect(() => {
    const key = [...changes.keys()].pop()
    const row = key && box.current!.querySelector<HTMLElement>(`[data-key="${key}"].unsaved`)
    if (!row) return
    const seen = box.current!.getBoundingClientRect()
    const { top, bottom } = row.getBoundingClientRect()
    if (top < seen.top || bottom > seen.bottom)
      box.current!.scrollTop += top - seen.top - seen.height / 2
  }, [changes])
  return (
    <div className="value snippet" ref={box} role="region" aria-label="The value of the database">
      <div>
        <span className="type">ArrayList</span>[
      </div>
      <ol>
        {file.versions.map((_, i) =>
          i === at ? (
            <li key={i} className="open" aria-current="true">
              <Open moment={file.at(i)} changes={changes} onPoint={onPoint} />
            </li>
          ) : (
            <li key={i}>
              <button onClick={() => seek(i)} aria-label={'Open version ' + (i + 1)}>
                <Folded moment={file.at(i)} />
              </button>
            </li>
          ),
        )}
      </ol>
      <div>]</div>
    </div>
  )
}

const Text = ({ children }: { children: string }) => (
  <span className="string">{JSON.stringify(children)}</span>
)

const Folded = memo(({ moment }: { moment: Moment }) => (
  <>
    <span className="type">Map</span>
    {'{"change": '}
    <Text>{moment.change}</Text>
    {', "blocks": '}
    <span className="type">Map</span>
    {'{'}
    <span className="comment">…{moment.blocks.size}</span>
    {'}, …},'}
  </>
))

const Open = memo(
  ({
    moment,
    changes,
    onPoint,
  }: {
    moment: Moment
    changes: Changes
    onPoint: (key: string | null) => void
  }) => (
    <>
      <div>
        <span className="type">Map</span>
        {'{'}
      </div>
      <div className="in">
        {'"change": '}
        <Text>{moment.change}</Text>,
      </div>
      <div className="in">
        {'"animal": '}
        <Text>{moment.animal}</Text>,
      </div>
      <div className="in">
        {'"blocks": '}
        <span className="type">Map</span>
        {'{ '}
        <span className="comment">// {moment.blocks.size} entries</span>
      </div>
      <div
        onPointerOver={(event) =>
          onPoint((event.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key ?? null)
        }
        onPointerLeave={() => onPoint(null)}
      >
        {[...changes].map(
          ([key, color]) =>
            color && <Entry key={key} at={key} color={color} note="added, not saved" />,
        )}
        {[...moment.blocks].map(([key, color]) => (
          <Entry
            key={key}
            at={key}
            color={color}
            gone={changes.has(key)}
            note={changes.has(key) ? 'removed, not saved' : ''}
          />
        ))}
      </div>
      <div className="in">{'}'}</div>
      <div>{'},'}</div>
    </>
  ),
)

function Entry({
  at,
  color,
  gone = false,
  note,
}: {
  at: string
  color: string
  gone?: boolean
  note: string
}) {
  const entry = (
    <>
      <Text>{at}</Text>: <i style={{ background: color }} />
      <Text>{color}</Text>,
    </>
  )
  return (
    <div className={'in in-two' + (note ? ' unsaved' : '')} data-key={at}>
      {gone ? <del>{entry}</del> : entry}
      {note && <span className="comment"> // {note}</span>}
    </div>
  )
}
