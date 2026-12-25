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
import { AgentSection } from './agent-section.tsx'
import { animals } from './animals.ts'
import { FileMap } from './file-map.tsx'
import { Footer } from './footer.tsx'
import { Header } from './header.tsx'
import { Hero } from './hero.tsx'
import { Languages } from './languages.tsx'
import { LiveFile } from './live-file.ts'
import { Playground } from './playground.tsx'
import { Shape } from './shape.tsx'
import { site } from './site.ts'
import { Structures } from './structures.tsx'
import { Transactions } from './transactions.tsx'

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
        <Shape language={language} setLanguage={setLanguage} />
        <Structures />
        <Transactions language={language} setLanguage={setLanguage} />
        <Near className="near-playground">
          <Playground file={file} at={at} seek={seek} />
        </Near>
        <Near className="near-map">
          <FileMap file={file} at={at} seek={seek} />
        </Near>
        <AgentSection />
        <section className="code-section" id="code">
          <div className="section-words">
            <h2>Run it line by line</h2>
            <p>
              Here are the same ideas in small, real programs. Step through one and watch what each line
              adds to the file.
            </p>
          </div>
          <Near className="near-code">
            <Suspense fallback={<p>Loading the examples…</p>}>
              <Readme language={language} setLanguage={setLanguage} />
            </Suspense>
          </Near>
        </section>
        <Languages file={file} language={language} setLanguage={setLanguage} />
        <section className="onward">
          <h2>See how it works inside</h2>
          <p>
            xitdb University explains the trees behind all this in six interactive lessons, and lets you
            draw the file for any JSON you paste.
          </p>
          <a className="primary" href={site('university/')}>
            <GraduationCap /> Go to University
          </a>
        </section>
      </main>
      <Footer />
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
