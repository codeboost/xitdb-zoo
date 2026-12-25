import { useState } from 'react'
import { ArrowDown, Bot } from 'lucide-react'
import { animalNames, animals, type AnimalName, type Blocks } from './animals.ts'
import { languages } from './content.ts'
import { HeroValue } from './hero-value.tsx'
import type { LiveFile } from './live-file.ts'
import type { Motion } from './scene.ts'
import { Sculpture } from './sculpture.tsx'

const portraits = Object.fromEntries(
  animalNames.map((name) => [name, animals[name]()]),
) as Record<AnimalName, Blocks>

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
  const moment = file.at(at)
  const { animal, blocks } = moment
  const [pointed, setPointed] = useState<string | null>(null)
  // The block whose entry the reader points at. The others fade, so that it stands out.
  const [lit, setLit] = useState<string[]>([])
  function point(key: string | null) {
    setPointed(key)
    setLit(key ? [key] : [])
  }
  const whole = blocks.size === portraits[animal].size && !file.versions[at].change.startsWith('Smash')
  return (
    <section className="hero">
      <div className="hero-words">
        <h1>Store data structures, not tables</h1>
        <p>
          xitdb is an alternative to a database. It’s a small library that keeps your maps, lists and
          sets in a single file, nested however you like. There’s no SQL, no schema and no server.
        </p>
        <div className="hero-actions">
          <a className="primary" href="#languages">
            <ArrowDown /> Get started
          </a>
          <a className="secondary" href="#agents">
            <Bot /> Use it with an agent
          </a>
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
          lit={lit}
          label={`A ${animal} built from ${blocks.size} blocks, stored in xitdb`}
          onPoint={setPointed}
        />
        <div className="herd" role="group" aria-label="Animal">
          {animalNames.map((name) => (
            <button
              key={name}
              title={'Bring in the ' + name}
              aria-label={'Bring in the ' + name}
              aria-pressed={name === animal}
              onClick={() => {
                if (name === animal && whole) return
                file.swap(at, name, portraits[name])
                seek(file.count - 1)
              }}
            >
              <Sculpture portrait blocks={portraits[name]} motion="none" label="" />
            </button>
          ))}
        </div>
      </div>
      <HeroValue moment={moment} pointed={pointed} onPoint={point} />
    </section>
  )
}
