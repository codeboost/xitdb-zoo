import { listing } from '../code-program.ts'

// The native examples share setup and seed transactions across lessons.
export function documentListing(source: string, lesson: number) {
  const [setup, ...chapters] = source.split(/^[ \t]*(?:\/\/|;;) lesson \d+\r?\n/m)
  const program = listing(setup + chapters[lesson - 2])
  if (lesson === 6 || lesson === 7) {
    const helper = listing(chapters[2]).setup
    if (helper) program.setup += '\n\n' + helper
  }
  // Readers can open a later lesson directly. Include the same transactions
  // used to prepare its starting history in the collapsed setup listing.
  for (const seed of lesson === 6 ? [2, 4] : [3, 4, 7].includes(lesson) ? [2] : []) {
    const lines = listing(chapters[seed - 2]).blocks[0]
    program.setup += '\n\n' + lines.map((line) => line.text).join('\n')
  }
  return program
}
