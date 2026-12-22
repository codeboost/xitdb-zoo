// The part of a program between its "show" and "end" comments, without the indentation.
export function openListing(source: string) {
  const [, indent, body] = source.match(
    /^([ \t]*)(?:\/\/|;;) show\r?\n([\s\S]*?)^\1(?:\/\/|;;) end/m,
  )!
  return body
    .trimEnd()
    .split('\n')
    .map((line) => line.slice(indent.length))
    .join('\n')
}
