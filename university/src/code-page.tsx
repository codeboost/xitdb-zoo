import { PopupMenu } from './popup-menu'
import { useEffect, useRef, useState } from 'react'
import { CodeViewer } from './code-viewer.tsx'
import { lessons } from './examples/lesson.ts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import iconLicense from './language-icons/LICENSE.txt?raw'
import license from './examples/xitdb-LICENSE.txt?raw'

const number = (index: number) => String(index + 1).padStart(2, '0')
const link = (index: number) => '#code/' + number(index)

function currentLesson() {
  const index = lessons.findIndex((_, i) => link(i) === location.hash)
  return Math.max(0, index)
}

export default function CodePage() {
  const [index, setIndex] = useState(currentLesson)
  const [language, setLanguage] = useState(0)
  const lesson = lessons[index]
  const previous = useRef(lesson)
  useEffect(() => {
    const navigate = () => setIndex(currentLesson())
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    document.title = lesson.title + ' · Code viewer · xitdb University'
    // Changing lessons remounts the viewer, including its menu button.
    if (previous.current !== lesson) document.getElementById('code-lesson')?.focus()
    previous.current = lesson
  }, [lesson])
  const picker = (
    <PopupMenu
      id="code-lesson"
      className="lesson-picker"
      label="Code lesson"
      value={index}
      items={lessons.map(({ title }, i) => ({
        value: i,
        prefix: number(i),
        label: title,
        href: link(i),
      }))}
    >
      <span>Lesson</span> {number(index)}
    </PopupMenu>
  )
  const links = (
    <nav className="lesson-links" aria-label="More code lessons">
      {index > 0 && (
        <a href={link(index - 1)} aria-label={'Previous lesson, ' + lessons[index - 1].title}>
          <ChevronLeft /> {number(index - 1)}
        </a>
      )}
      {index + 1 < lessons.length && (
        <a rel="next" href={link(index + 1)}>
          {number(index + 1)} · {lessons[index + 1].title} <ChevronRight />
        </a>
      )}
    </nav>
  )
  return (
    <main>
      <CodeViewer
        key={index}
        lesson={lesson}
        language={language}
        onLanguageChange={setLanguage}
        picker={picker}
        footer={links}
      />
      <details className="code-credits">
        <summary>Sources and licenses</summary>
        <p>
          Based on examples from the <a href="https://github.com/xit-vcs/xitdb#example">Zig</a>,{' '}
          <a href="https://github.com/xit-vcs/xitdb-ts#example">TypeScript</a>,{' '}
          <a href="https://github.com/xit-vcs/xitdb-java#example">Java</a> and{' '}
          <a href="https://github.com/codeboost/xitdb-clj#example">Clojure</a> READMEs. TypeScript
          runs live in your browser. Zig, Java and Clojure replay database snapshots recorded by
          running the examples in their own runtimes. A preview shows a partial transaction in a
          separate memory database.
        </p>
        <pre>{license}</pre>
        <p>
          Language icons from <a href="https://github.com/devicons/devicon">Devicon</a>.
        </p>
        <pre>{iconLicense}</pre>
      </details>
    </main>
  )
}
