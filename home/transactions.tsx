import { Code, LanguagePicker, shown } from './snippet.tsx'
import { languages } from './content.ts'

export function Transactions({
  language,
  setLanguage,
}: {
  language: number
  setLanguage: (language: number) => void
}) {
  return (
    <section className="transactions">
      <div className="split">
        <div className="split-words">
          <h2>Change it all, or not at all</h2>
          <p>
            Otis the rhino moves in. The zoo gets a new animal, and the sorted map of names gets a new
            entry, so that it can always list everyone from A to Z. That second map is an index. You
            just built one.
          </p>
          <p>
            Both changes are one transaction. If your code fails halfway, the zoo stays exactly as it
            was.
          </p>
        </div>
        <div className="split-code">
          <LanguagePicker language={language} setLanguage={setLanguage} />
          <Code>{shown('zoo/' + languages[language].zoo, 'change')}</Code>
        </div>
      </div>
      <dl className="promises">
        <div>
          <dt>A crash can’t leave half a change</dt>
          <dd>
            New data goes to the end of the file. One small write then makes it count. If the power
            fails before that, the file opens as it was.
          </dd>
        </div>
        <div>
          <dt>Reading never waits</dt>
          <dd>
            Any number of threads and processes can read while one writes. They need no locks, because
            nothing they look at ever changes.
          </dd>
        </div>
        <div>
          <dt>Writing takes turns</dt>
          <dd>
            One transaction runs at a time. There are no conflicts to resolve and no isolation levels
            to choose from.
          </dd>
        </div>
      </dl>
    </section>
  )
}
