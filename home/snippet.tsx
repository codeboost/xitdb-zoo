import { syntax } from '../university/src/syntax.tsx'
import { languages } from './content.ts'
import { openListing } from './open-listing.ts'

const sources = import.meta.glob<string>('./{open,zoo}/*', {
  eager: true,
  query: '?raw',
  import: 'default',
})

// The part of a program in home/open or home/zoo that the page shows.
export const shown = (path: string, part?: string) => openListing(sources['./' + path], part)

export function Code({ children }: { children: string }) {
  return (
    <pre className="snippet" tabIndex={0}>
      {children.split('\n').map((line, i) => (
        <code key={i}>
          {/^\s*(\/\/|;;|--)/.test(line) ? <span className="comment">{line}</span> : syntax(line)}
          {'\n'}
        </code>
      ))}
    </pre>
  )
}

// Every example on the page follows the same choice of language.
export function LanguagePicker({
  language,
  setLanguage,
}: {
  language: number
  setLanguage: (language: number) => void
}) {
  return (
    <div className="example-tabs" role="group" aria-label="Language of the examples">
      {languages.map(({ name }, i) => (
        <button key={name} aria-pressed={i === language} onClick={() => setLanguage(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}
