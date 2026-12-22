import { useEffect, useState } from 'react'
import { Bot, GraduationCap, Grid3x3, Moon, Network, Sun } from 'lucide-react'
import { site } from './site.ts'

export function Header({ page }: { page?: 'compatibility' | 'agents' }) {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark'
    } catch {
      return false
    }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {
      /* The page works without storage. */
    }
  }, [dark])
  return (
    <header>
      <div className="shell bar">
        <a className="brand" href={site('')}>
          <img width="31" height="33" src={site('mark.svg')} alt="" />
          xitdb
        </a>
        <nav>
          <a className="tool" href={site('university/')} aria-label="University">
            <GraduationCap /> <span>University</span>
          </a>
          <a className="tool" href={site('university/#visualizer')} aria-label="Tree visualizer">
            <Network /> <span>Tree visualizer</span>
          </a>
          <a
            className="tool"
            href={site('compatibility/')}
            aria-label="Compatibility"
            aria-current={page === 'compatibility' ? 'page' : undefined}
          >
            <Grid3x3 /> <span>Compatibility</span>
          </a>
          <a
            className="tool"
            href={site('agents/')}
            aria-label="AI agent"
            aria-current={page === 'agents' ? 'page' : undefined}
          >
            <Bot /> <span>AI agent</span>
          </a>
          <button
            className="theme"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </div>
    </header>
  )
}
