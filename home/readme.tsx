import { useState } from 'react'
import { CodeViewer } from '../university/src/code-viewer.tsx'
import { lessons } from '../university/src/examples/lesson.ts'

// The examples from the xitdb READMEs. They are University lessons, so each language runs
// its own code: TypeScript live, the others from databases recorded in their own runtimes.
const examples = [
  { tab: 'Write', lesson: lessons[1] },
  { tab: 'Read', lesson: lessons[2] },
  { tab: 'Change', lesson: lessons[3] },
  { tab: 'Clone', lesson: lessons[4] },
  { tab: 'Undo', lesson: lessons[5] },
  { tab: 'Fail safely', lesson: lessons[6] },
]

export default function Readme({
  language,
  setLanguage,
}: {
  language: number
  setLanguage: (language: number) => void
}) {
  const [index, setIndex] = useState(0)
  return (
    <CodeViewer
      key={index}
      embedded
      lesson={examples[index].lesson}
      language={language}
      onLanguageChange={setLanguage}
      picker={
        <div className="example-tabs" role="group" aria-label="Example">
          {examples.map(({ tab }, i) => (
            <button key={tab} aria-pressed={i === index} onClick={() => setIndex(i)}>
              {tab}
            </button>
          ))}
        </div>
      }
    />
  )
}
