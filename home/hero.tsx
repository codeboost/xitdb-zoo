import { useMemo, useState } from 'react'
import { Eraser, Hammer, Pencil, Undo2 } from 'lucide-react'
import { animalNames, animals, rubble, type AnimalName } from './animals.ts'
import type { LiveFile } from './live-file.ts'
import type { Motion } from './scene.ts'
import { Sculpture, type Tool } from './sculpture.tsx'
import { Timeline, VersionLine } from './timeline.tsx'
import { languages } from './content.ts'

const portraits = Object.fromEntries(
  animalNames.map((name) => [name, animals[name]()]),
) as Record<AnimalName, ReturnType<typeof animals.gecko>>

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
  const { animal, blocks } = file.at(at)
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
  function smash() {
    setBefore(at)
    changed(() => file.smash(at, rubble(blocks)))
    setHint('Every block is still in the file. Drag the timeline left.')
  }
  function restore() {
    changed(() => file.restore(before))
    const { start, end } = file.versions[file.count - 1]
    setHint(`Going back wrote ${end - start} bytes. The ${animal} was never gone.`)
  }
  return (
    <section className="hero">
      <div className="hero-words">
        <h1>A database you can rewind</h1>
        <p>
          xitdb keeps every version of your data in one file. Nothing is overwritten, so nothing is
          lost. Smash the {animal}, then drag time back.
        </p>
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
        </div>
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
      </div>
      <div className="hero-stage">
        <Sculpture
          blocks={blocks}
          motion={motion}
          tool={tool}
          color={color}
          label={`A ${animal} built from ${blocks.size} blocks, stored in xitdb`}
          onRemove={(key) => changed(() => file.remove(at, key))}
          onAdd={(key) => changed(() => file.add(at, key, color))}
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
          onSeek={(to) => {
            seek(to)
            setHint(
              to < file.count - 1
                ? 'Change something here and it becomes the newest version.'
                : 'This is the newest version.',
            )
          }}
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
