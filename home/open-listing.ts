// The part of a program between a "show" and an "end" comment, without the indentation.
// A program that shows more than one part names each of them, as in "show read".
export function openListing(source: string, part = '') {
  const [, indent, body] = source.match(
    new RegExp(
      `^([ \\t]*)(?:\\/\\/|;;) show${part && ' ' + part}\\r?\\n([\\s\\S]*?)^\\1(?:\\/\\/|;;) end`,
      'm',
    ),
  )!
  return body
    .trimEnd()
    .split('\n')
    .map((line) => line.slice(indent.length))
    .join('\n')
}
