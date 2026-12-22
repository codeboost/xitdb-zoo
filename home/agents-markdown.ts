// The page for AI agents, written from the same facts and the same compiled examples as
// the pages for people. Runs in Node, during a build or in the dev server.
import { readFileSync } from 'node:fs'
import { ReadArrayList } from 'xitdb'
import { headline, problems, readReport } from '../matrix/report.ts'
import { documentListing } from '../university/src/examples/document-listing.ts'
import { languages, limits, type Language } from './content.ts'
import { openBytes } from './live-file.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const extension = ({ open }: Language) => open.split('.').pop()!
const fence = (language: string, code: string) => '```' + language + '\n' + code.trim() + '\n```'

const lessons = [
  { id: 2, title: 'Write a document in one transaction' },
  { id: 3, title: 'Read it back' },
  { id: 4, title: 'Change part of it' },
  { id: 6, title: 'Undo, and read old versions' },
]

function guide(language: Language) {
  const ext = extension(language)
  const source = read('../university/src/examples/documents.' + ext)
  const examples = lessons.map(({ id, title }) => {
    const { setup, blocks } = documentListing(source, id)
    const parts = blocks.map((lines) => lines.map(({ text }) => text).join('\n'))
    // Some languages read an age through a helper, which the lesson's setup ends with.
    if (id === 4) parts.unshift(...(setup.match(/^.*\bageAt\([\s\S]*/m) ?? []))
    const code = parts.join('\n\n')
    return `#### ${title}\n\n${fence(ext, code)}`
  })
  const program = read('./open/' + language.open)
    .split('\n')
    .filter((line) => !/^\s*(\/\/|;;) (show|end)$/.test(line))
    .join('\n')
  const readme = language.repo.replace('github.com', 'raw.githubusercontent.com') + '/HEAD/README.md'
  return `## ${language.name}

${language.facts}

- Repository: ${language.repo}
- Full documentation as markdown: ${readme}

${language.install.label}:

${fence('', language.install.code)}

### Examples

The setup below opens a database in memory. The examples then run in order.

${fence(ext, documentListing(source, 2).setup)}

${examples.join('\n\n')}

### Open a file

A complete program. It reads a file whose versions each hold a map with a "change" text and a "blocks" map, and prints one line per version.

${fence(ext, program)}`
}

// What the latest run of the compatibility matrix in this repository found.
function compatibility() {
  const file = readFileSync(new URL('../matrix/report.db', import.meta.url))
  const history = new ReadArrayList(openBytes(file).rootCursor())
  const report = readReport(history.getCursor(-1)!)
  const everything = report.cases.filter(({ id }) => !problems(report, id).length)
  const partly = report.cases.flatMap(({ id, title }) =>
    problems(report, id).map(
      (problem) => `- **${title}.** ${headline(report, id, problem)} ${problem.note}`,
    ),
  )
  return `Every language wrote a set of files, and every language then read and changed them. Last run on ${report.at.slice(0, 10)} with ${report.languages.map(({ name, version }) => `${name} (${version})`).join(', ')}.

These work in every combination: ${everything.map(({ title }) => title.toLowerCase()).join('; ')}.

These have limits:

${partly.join('\n')}

The full results are a xitdb database, compatibility.db, next to this file on the website.`
}

export function agentsMarkdown() {
  return `# xitdb

xitdb is an embedded, immutable database. It stores maps, lists and sets, nested as deep as you like, in a single file or in memory. Each transaction creates a new version of the whole database, and every earlier version stays readable. A new version shares all unchanged data with the ones before it.

It is available for ${languages.map(({ name }) => name).join(', ')}. All of them use the same file format.

## When to use it

- The program needs local, durable data and wants to keep it as plain data structures.
- You want undo, history, audit trails or consistent snapshots without building them yourself.
- Many threads or processes read while one writes. Reads never block and never need a lock.
- Data is larger than memory. Reads load only what they visit.

## When to choose something else

${limits.map(({ title, text }) => `- **${title}.** ${text}`).join('\n')}

## How it works

- The top level of a database is normally a list, the history. Each item is one version. The high-level Clojure and C++ APIs manage this list for you.
- To start a transaction, append to the history and pass the latest version as the starting value. Change it inside the callback. If the callback throws or returns an error, nothing is saved.
- To undo, append an old version to the history as the newest one. This writes a few hundred bytes, whatever the size of the data.
- A transaction appends its data to the file first and updates one 8-byte value near the start last. After a crash, the database opens at the last complete version.

## Rules that prevent mistakes

1. **One writer at a time.** When several processes can write, take an exclusive file lock first.
2. **One database object per thread** in Zig, Java and TypeScript.
3. **Open read-only when you only read.** Opening an empty file for writing turns it into a new database.
4. **Freeze after cloning inside a transaction.** Storing an existing list or map under a second key shares it. Writes later in the same transaction would change both unless you freeze first. In Clojure, wrap the value in \`xdb/freeze!\`. Zig, Java and TypeScript have \`freeze\` on the database. The high-level C++ API does this for you.
5. **Clojure files that other languages read need compat mode.** Create them with \`{:mode :compat}\` and use strings as keys. The default mode hashes keys in a way that only Clojure can look up.
6. **Compaction drops the history.** It copies the latest version into a new file and leaves the old file as it was.

## Which languages can open each other’s files

${compatibility()}

${languages.map(guide).join('\n\n')}
`
}
