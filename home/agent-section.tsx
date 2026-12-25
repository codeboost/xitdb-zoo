import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { site } from './site.ts'

const reasons = [
  {
    title: 'Little to learn',
    text: 'Maps, lists, sets and one way to change them. An agent has seen all of that before, whatever language you work in.',
  },
  {
    title: 'Less to write',
    text: 'No schema, no migrations, no queries inside strings and no code to turn rows into objects. The program that’s left is mostly your program.',
  },
  {
    title: 'A way back',
    text: 'Everything an agent saves is a new version. When it gets something wrong, the data from before is still in the file.',
  },
]

export function AgentSection() {
  const prompt = `Read ${new URL(site('agents.md'), location.href)} and use xitdb to store this project’s data.`
  const words = useRef<HTMLParagraphElement>(null)
  const [result, setResult] = useState('')
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(''), 2500)
    return () => clearTimeout(timer)
  }, [result])
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setResult('Copied')
    } catch {
      // Without clipboard access, select the text so that one shortcut copies it.
      getSelection()!.selectAllChildren(words.current!)
      setResult('Selected. Now press Ctrl+C or ⌘C.')
    }
  }
  return (
    <section className="split agent-section" id="agents">
      <div className="split-words">
        <h2>A database for the agentic era</h2>
        <p>
          Coding agents pick up xitdb quickly, and the programs they write with it come out a lot
          shorter. Give yours this to start with.
        </p>
        <p className="prompt" ref={words}>
          {prompt}
        </p>
        <div className="prompt-actions">
          <button className="primary" type="button" onClick={copy}>
            {result === 'Copied' ? <Check /> : <Copy />} Copy the prompt
          </button>
          <a className="more" href={site('agents/')}>
            See what it reads
          </a>
          <span className="copy-result" role="status">
            {result}
          </span>
        </div>
      </div>
      <dl>
        {reasons.map(({ title, text }) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
