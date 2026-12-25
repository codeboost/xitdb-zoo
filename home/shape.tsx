import { Code, LanguagePicker, shown } from './snippet.tsx'
import { languages } from './content.ts'

const query = `SELECT animals.name, foods.food
FROM animals
LEFT JOIN foods ON foods.animal_id = animals.id
WHERE animals.kind = 'gecko'`

const value = `{
  "animals": {
    "gecko": { "name": "Gus", "eats": ["crickets", "mango"] },
    "macaw": { "name": "Rio", "eats": ["walnuts"] }
  }
}`

function Table({ name, rows }: { name: string; rows: string[][] }) {
  const [head, ...body] = rows
  return (
    <table>
      <caption>{name}</caption>
      <thead>
        <tr>
          {head.map((cell) => (
            <th key={cell} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row) => (
          <tr key={row.join()}>
            {row.map((cell, i) => (
              <td key={i}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// The same two animals as tables and as one value, and what it takes to read one of them.
export function Shape({
  language,
  setLanguage,
}: {
  language: number
  setLanguage: (language: number) => void
}) {
  return (
    <section className="shape">
      <div className="section-words">
        <h2>Keep the shape your data already has</h2>
        <p>
          Your program thinks in maps and lists. A SQL database thinks in rows, so you write code to
          take your data apart and put it back together. With xitdb, there’s nothing to translate.
        </p>
      </div>
      <div className="compare">
        <div>
          <h3>In a SQL database</h3>
          <div className="tables">
            <Table
              name="animals"
              rows={[
                ['id', 'kind', 'name'],
                ['1', 'gecko', 'Gus'],
                ['2', 'macaw', 'Rio'],
              ]}
            />
            <Table
              name="foods"
              rows={[
                ['animal_id', 'food'],
                ['1', 'crickets'],
                ['1', 'mango'],
                ['2', 'walnuts'],
              ]}
            />
          </div>
          <h4>What does the gecko eat?</h4>
          <Code>{query}</Code>
          <p>
            You get two rows that both say Gus. A loop in your program turns them back into one gecko
            with a list of foods.
          </p>
        </div>
        <div>
          <h3>In xitdb</h3>
          <Code>{value}</Code>
          <div className="with-picker">
            <h4>What does the gecko eat?</h4>
            <LanguagePicker language={language} setLanguage={setLanguage} />
          </div>
          <Code>{shown('zoo/' + languages[language].zoo, 'read')}</Code>
          <p>
            You follow the path to the list, and it’s a list. Only the parts on that path are read, so
            the file can be much bigger than your memory.
          </p>
        </div>
      </div>
    </section>
  )
}
