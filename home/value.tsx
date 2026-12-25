import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Changes } from './draft.ts'
import type { LiveFile, Moment } from './live-file.ts'

// Everything the database holds, in the typed notation of University: a list with one map
// per version. The version on screen is written out, until a click on its first line folds
// it. The others are always folded to a line.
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
  const [folded, setFolded] = useState(false)
  // Another version on screen starts out open, however the reader got there.
  const [shown, setShown] = useState(at)
  if (shown !== at) {
    setShown(at)
    setFolded(false)
  }
  // Where a clicked line was on screen, so that it can stay there while others open or close.
  const clicked = useRef<number | null>(null)
  // Scrolls the box only. scrollIntoView would move the page along with it.
  useLayoutEffect(() => {
    const line = box.current!.querySelector<HTMLElement>('[aria-current] button')!
    box.current!.scrollTop +=
      line.getBoundingClientRect().top -
      (clicked.current ?? box.current!.getBoundingClientRect().top + 60)
    clicked.current = null
  }, [at, folded])
  function toggle(version: number, line: HTMLElement) {
    clicked.current = line.getBoundingClientRect().top
    onPoint(null)
    if (version === at) setFolded(!folded)
    else seek(version)
  }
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
        {file.versions.map((_, i) => {
          const open = i === at && !folded
          return (
            <li key={i} aria-current={i === at || undefined}>
              <button
                aria-expanded={open}
                aria-label={'Version ' + (i + 1)}
                onClick={(event) => toggle(i, event.currentTarget)}
              >
                <span className="count">{i + 1}</span>
                {open ? <Start /> : <Folded moment={file.at(i)} />}
              </button>
              {open && <Open moment={file.at(i)} changes={changes} onPoint={onPoint} />}
            </li>
          )
        })}
      </ol>
      <div>]</div>
    </div>
  )
}

const Text = ({ children }: { children: string }) => (
  <span className="string">{JSON.stringify(children)}</span>
)

const Start = () => (
  <>
    <span className="type">Map</span>
    {'{'}
  </>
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
    <div className="written">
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
    </div>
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
