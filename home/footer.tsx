import { languages } from './content.ts'
import { site } from './site.ts'

export function Footer() {
  return (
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
            <a href={site('compatibility/')}>Compatibility</a>
          </li>
          <li>
            <a href={site('agents/')}>AI agent</a>
          </li>
        </ul>
      </div>
    </footer>
  )
}
