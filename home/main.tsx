import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { GraduationCap } from 'lucide-react'
import { animals } from './animals.ts'
import { languages, limits } from './content.ts'
import { FileMap } from './file-map.tsx'
import { Header } from './header.tsx'
import { Hero } from './hero.tsx'
import { Languages } from './languages.tsx'
import { LiveFile } from './live-file.ts'
import { Plug } from './plug.tsx'

// The examples come with recorded databases, so they load when the reader gets close.
const Readme = lazy(() => import('./readme.tsx'))

function firstFile() {
  const file = new LiveFile()
  file.build('gecko', animals.gecko(), 14)
  return file
}

// Holds a section's place until the reader is about a screen away.
function Near({ className, children }: { className: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setNear(true),
      { rootMargin: '900px' },
    )
    watch.observe(place.current!)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={place} className={className}>
      {near && children}
    </div>
  )
}

function App() {
  const [file] = useState(firstFile)
  useSyncExternalStore(file.subscribe, file.snapshot)
  const [at, setAt] = useState(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ? file.count - 1 : 0,
  )
  // The page opens by playing back the file's own history.
  const [opening, setOpening] = useState(at === 0)
  // TypeScript, which runs live in the browser.
  const [language, setLanguage] = useState(1)
  useEffect(() => {
    if (!opening) return
    if (at === file.count - 1) return setOpening(false)
    const timer = setTimeout(() => setAt(at + 1), at ? 95 : 350)
    return () => clearTimeout(timer)
  }, [opening, at])
  function seek(to: number) {
    setOpening(false)
    setAt(to)
  }
  return (
    <>
      <Header />
      <main className="shell home">
        <Hero file={file} at={at} seek={seek} motion={opening ? 'drop' : undefined} />
        <Near className="near-map">
          <FileMap file={file} at={at} seek={seek} />
        </Near>
        <Near className="near-plug">
          <Plug />
        </Near>
        <section className="code-section" id="code">
          <div className="section-words">
            <h2>It’s just data structures</h2>
            <p>
              No tables, no schema, no mapping layer. You write maps, lists and sets, nested as deep as
              you like, and read them back the same way. Run these examples line by line.
            </p>
          </div>
          <Near className="near-code">
            <Suspense fallback={<p>Loading the examples…</p>}>
              <Readme language={language} setLanguage={setLanguage} />
            </Suspense>
          </Near>
        </section>
        <Languages file={file} language={language} setLanguage={setLanguage} />
        <section className="limits">
          <h2>When to choose something else</h2>
          <dl>
            {limits.map(({ title, text }) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="onward">
          <h2>See how it works inside</h2>
          <p>
            xitdb University explains the trees behind all this in six interactive lessons, and lets you
            draw the file for any JSON you paste.
          </p>
          <a className="primary" href="/university/">
            <GraduationCap /> Go to University
          </a>
        </section>
      </main>
      <footer>
        <div className="shell">
          <p>
            xitdb was made for the <a href="https://github.com/xit-vcs/xit">xit</a> version control
            system.
          </p>
          <ul>
            {languages.map(({ name, repo }) => (
              <li key={name}>
                <a href={repo}>{name}</a>
              </li>
            ))}
            <li>
              <a href="/agents/">AI agent</a>
            </li>
          </ul>
        </div>
      </footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
