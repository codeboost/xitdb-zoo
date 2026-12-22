import { useMemo } from 'react'
import { ArrowUpRight, Download } from 'lucide-react'
import { syntax } from '../university/src/syntax.tsx'
import { animals } from './animals.ts'
import { languages } from './content.ts'
import { bytesOf, type LiveFile } from './live-file.ts'
import { openListing } from './open-listing.ts'
import { Sculpture } from './sculpture.tsx'
import { site } from './site.ts'

const sources = import.meta.glob<string>('./open/*', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const herd = languages.map(({ animal }) => animals[animal]())

function Code({ children }: { children: string }) {
  return (
    <pre className="snippet" tabIndex={0}>
      {children.split('\n').map((line, i) => (
        <code key={i}>
          {/^\s*(\/\/|;;)/.test(line) ? <span className="comment">{line}</span> : syntax(line)}
          {'\n'}
        </code>
      ))}
    </pre>
  )
}

export function Languages({
  file,
  language,
  setLanguage,
}: {
  file: LiveFile
  language: number
  setLanguage: (language: number) => void
}) {
  const { name, facts, install, repo, open } = languages[language]
  const listing = useMemo(() => openListing(sources['./open/' + open]), [open])
  function download() {
    const url = URL.createObjectURL(new Blob([bytesOf(file.db.core)]))
    const link = document.createElement('a')
    link.href = url
    link.download = 'zoo.db'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="languages" id="languages">
      <div className="section-words">
        <h2>One file, five languages</h2>
        <p>
          Every language gets a library that feels at home in it, and they all share one file format.
          Write a file in one and open it in another.{' '}
          <a href={site('compatibility/')}>See what we checked</a>.
        </p>
      </div>
      <div className="enclosures" role="group" aria-label="Language">
        {languages.map(({ name, animal, line }, i) => (
          <button key={name} aria-pressed={i === language} onClick={() => setLanguage(i)}>
            <Sculpture portrait blocks={herd[i]} motion="none" label={'A ' + animal} />
            <strong>{name}</strong>
            <span>{line}</span>
          </button>
        ))}
      </div>
      <div className="flavor">
        <div>
          <h3>Start with {name}</h3>
          <p>{facts}</p>
          <p className="snippet-label">{install.label}</p>
          <Code>{install.code}</Code>
          <a className="more" href={repo + '#readme'} target="_blank" rel="noreferrer">
            Read the {name} README <ArrowUpRight />
          </a>
        </div>
        <div>
          <h3>Then open the file you made here</h3>
          <p>
            Your {file.count} versions are in a real database. Download it and this prints what you did
            in each one.
          </p>
          <Code>{listing}</Code>
          <button className="secondary" onClick={download}>
            <Download /> Download zoo.db, {Math.ceil(file.size / 1024)} KB
          </button>
        </div>
      </div>
    </section>
  )
}
