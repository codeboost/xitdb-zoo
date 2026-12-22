import { useMemo, useState } from 'react'
import { Braces, Eraser, Hammer, Pencil, Save, Undo2 } from 'lucide-react'
import { animalNames, animals, rubble, type AnimalName } from './animals.ts'
import { apply, change, type Changes, type Drafts } from './draft.ts'
import type { LiveFile } from './live-file.ts'
import type { Motion } from './scene.ts'
import { Sculpture, type Tool } from './sculpture.tsx'
import { Timeline, VersionLine } from './timeline.tsx'
import { Value } from './value.tsx'
import { languages } from './content.ts'

const portraits = Object.fromEntries(
  animalNames.map((name) => [name, animals[name]()]),
) as Record<AnimalName, ReturnType<typeof animals.gecko>>

const none: Changes = new Map()

export function Hero({
  file,
  at,
  seek,
  motion,
}: {
  file: LiveFile
  at: number
  seek: (at: number) => void
  motion?: Motion
}) {
  const [tool, setTool] = useState<Tool>('remove')
  const { animal, blocks: stored } = file.at(at)
  const [drafts, setDrafts] = useState<Drafts>(new Map())
  const changes = drafts.get(at) ?? none
  const blocks = useMemo(() => apply(stored, changes), [stored, changes])
  const [open, setOpen] = useState(false)
  // The block whose entry the reader points at in the value.
  const [pointed, setPointed] = useState<string | null>(null)
  const lit = useMemo(() => (pointed && blocks.has(pointed) ? [pointed] : []), [pointed, blocks])
  const palette = useMemo(() => [...new Set(portraits[animal].values())], [animal])
  const [chosen, setChosen] = useState('')
  const color = palette.includes(chosen) ? chosen : palette[0]
  const smashed = file.versions[at].change.startsWith('Smash')
  // Which version the last smash destroyed, so that one button can bring it back.
  const [before, setBefore] = useState(0)
  const [hint, setHint] = useState('Click a block to pull it out.')

  function changed(run: () => void) {
    run()
    seek(file.count - 1)
  }
  function draft(changes: Changes) {
    setDrafts((old) => {
      const next = new Map(old)
      if (changes.size) next.set(at, changes)
      else next.delete(at)
      return next
    })
  }
  function edit(key: string, color: string | null) {
    // Stops the opening playback, so that the version stays put under the edit.
    seek(at)
    draft(change(stored, changes, key, color))
    setHint('Not in the file yet. Save writes it all as one transaction.')
  }
  function save() {
    changed(() => file.edit(at, changes))
    draft(none)
    const { start, end } = file.versions[file.count - 1]
    setHint(`Saved as one version, in ${(end - start).toLocaleString('en-US')} bytes.`)
  }
  function smash() {
    // The animal on screen has to be in the file before it breaks, or it couldn't come back.
    if (changes.size) save()
    const from = changes.size ? file.count - 1 : at
    setBefore(from)
    changed(() => file.smash(from, rubble(blocks)))
    setHint('Every block is still in the file. Drag the timeline left.')
  }
  function restore() {
    changed(() => file.restore(before))
    const { start, end } = file.versions[file.count - 1]
    setHint(`Going back wrote ${end - start} bytes. The ${animal} was never gone.`)
  }
  function travel(to: number) {
    seek(to)
    const [waiting] = drafts.keys()
    setHint(
      drafts.has(to)
        ? 'The changes you made here aren’t saved yet.'
        : waiting !== undefined
          ? `Your unsaved changes are waiting in version ${waiting + 1}.`
          : to < file.count - 1
            ? 'Change something here, save it, and it becomes the newest version.'
            : 'This is the newest version.',
    )
  }
  return (
    <section className="hero">
      <div className={'hero-words' + (open ? ' with-value' : '')}>
        <h1 className={open ? 'sr-only' : ''}>A database you can rewind</h1>
        {open ? (
          <>
            <p className="value-note">
              This is everything in the database. Point at a block’s entry to find it in the {animal}.
            </p>
            <Value file={file} at={at} changes={changes} seek={travel} onPoint={setPointed} />
          </>
        ) : (
          <p>
            xitdb keeps every version of your data in one file. Nothing is overwritten, so nothing is
            lost. Smash the {animal}, then drag time back.
          </p>
        )}
        <div className="hero-actions">
          {smashed ? (
            <button className="primary" onClick={restore}>
              <Undo2 /> Put it back
            </button>
          ) : (
            <button className="primary" onClick={smash}>
              <Hammer /> Smash the {animal}
            </button>
          )}
          <button
            className="secondary"
            onClick={() => {
              setOpen(!open)
              setPointed(null)
            }}
          >
            <Braces /> {open ? 'Hide the data' : 'See the data'}
          </button>
        </div>
        {!open && (
          <p className="hero-languages">
            For{' '}
            {languages.map(({ name }, i) => (
              <span key={name}>
                {i === languages.length - 1 ? ' and ' : i ? ', ' : ''}
                <a href="#languages">{name}</a>
              </span>
            ))}
            .
          </p>
        )}
      </div>
      <div className="hero-stage">
        <Sculpture
          blocks={blocks}
          motion={motion}
          tool={tool}
          color={color}
          lit={lit}
          label={`A ${animal} built from ${blocks.size} blocks, stored in xitdb`}
          onRemove={(key) => edit(key, null)}
          onAdd={(key) => edit(key, color)}
        />
        <div className="tools">
          <div className="tool-choice" role="group" aria-label="Tool">
            <button aria-pressed={tool === 'remove'} onClick={() => setTool('remove')}>
              <Eraser /> Remove
            </button>
            <button aria-pressed={tool === 'add'} onClick={() => setTool('add')}>
              <Pencil /> Add
            </button>
          </div>
          {tool === 'add' && (
            <div className="swatches" role="group" aria-label="Block color">
              {palette.map((each) => (
                <button
                  key={each}
                  aria-label={'Color ' + each}
                  aria-pressed={each === color}
                  style={{ background: each }}
                  onClick={() => setChosen(each)}
                />
              ))}
            </div>
          )}
          {changes.size > 0 && (
            <div className="save" role="group" aria-label="Unsaved changes">
              <button
                onClick={() => {
                  draft(none)
                  setHint('Back to what the file says.')
                }}
              >
                Discard
              </button>
              <button className="save-now" onClick={save}>
                <Save /> Save {changes.size === 1 ? '1 change' : changes.size + ' changes'}
              </button>
            </div>
          )}
        </div>
        <div className="herd" role="group" aria-label="Animal">
          {animalNames.map((name) => (
            <button
              key={name}
              title={'Bring in the ' + name}
              aria-label={'Bring in the ' + name}
              aria-pressed={name === animal}
              onClick={() => {
                if (name !== animal || smashed)
                  changed(() => file.swap(at, name, portraits[name]))
              }}
            >
              <Sculpture portrait blocks={portraits[name]} motion="none" label="" />
            </button>
          ))}
        </div>
      </div>
      <div className="hero-time">
        <Timeline
          versions={file.versions}
          at={at}
          drafts={drafts}
          onSeek={travel}
        />
        <div className="hero-status">
          <VersionLine versions={file.versions} at={at} />
          <p className="hint" aria-live="polite">
            {hint}
          </p>
        </div>
      </div>
    </section>
  )
}
