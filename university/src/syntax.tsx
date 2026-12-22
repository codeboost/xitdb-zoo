// Highlight only the tokens used in these small, read-only examples.
const keywords = new Set([
  'const',
  'var',
  'try',
  'new',
  'struct',
  'fn',
  'pub',
  'void',
  'null',
  'import',
  'def',
  'require',
  'conj',
  'throw',
  'catch',
  'if',
  'return',
  'error',
  'let',
  'when',
  'defn',
  'auto',
  'using',
  'namespace',
  'nullptr',
])
export function syntax(line: string) {
  return line.split(/("[^"]*"|'[^']*'|[@:]?\w+(?:[\/-]\w+)*!?)/g).map((token, i, parts) => {
    if (i % 2 === 0) return token
    const kind = /^['"]/.test(token)
      ? 'string'
      : keywords.has(token) || token.startsWith(':')
        ? 'keyword'
        : /^\d/.test(token)
          ? 'number'
          : /^[A-Z@]/.test(token)
            ? 'type'
            : parts[i + 1]?.startsWith('(') || parts[i - 1]?.endsWith('(')
              ? 'call'
              : ''
    return kind ? (
      <span key={i} className={kind}>
        {token}
      </span>
    ) : (
      token
    )
  })
}
