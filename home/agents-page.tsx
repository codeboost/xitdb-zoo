import { createRoot } from 'react-dom/client'
import { Header } from './header.tsx'

createRoot(document.getElementById('header')!).render(<Header page="agents" />)

const button = document.getElementById('copy')!
const markdown = document.getElementById('markdown')!
button.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(markdown.textContent!)
    button.textContent = 'Copied'
  } catch {
    // Without clipboard access, select the text so that one shortcut copies it.
    getSelection()!.selectAllChildren(markdown)
    button.textContent = 'Selected. Now press Ctrl+C or ⌘C.'
  }
  setTimeout(() => (button.textContent = 'Copy as markdown'), 2500)
})
