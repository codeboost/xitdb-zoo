import { languages } from './content.ts'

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
            <a href="/compatibility/">Compatibility</a>
          </li>
          <li>
            <a href="/agents/">AI agent</a>
          </li>
        </ul>
      </div>
    </footer>
  )
}
