// The words and facts that both the page and its markdown edition for agents use.
import type { AnimalName } from './animals.ts'

export type Language = {
  name: string
  animal: AnimalName
  // How the page introduces it, next to its animal.
  line: string
  facts: string
  install: { label: string; code: string }
  repo: string
  // The program in home/open that reads this page's database.
  open: string
  // The program in home/zoo that the examples come from.
  zoo: string
}

export const languages: Language[] = [
  {
    name: 'Zig',
    animal: 'gecko',
    line: 'The original. Quick, small and stuck to nothing but the standard library.',
    facts: 'Needs Zig 0.17. The other versions follow this one.',
    install: {
      label: 'Add it to build.zig.zon',
      code: 'zig fetch --save git+https://github.com/xit-vcs/xitdb',
    },
    repo: 'https://github.com/xit-vcs/xitdb',
    open: 'open.zig',
    zoo: 'zoo.zig',
  },
  {
    name: 'TypeScript',
    animal: 'macaw',
    line: 'Says it back to you in types. You have been using this one since you got here.',
    facts: 'No dependencies and no async. Works on files in Node and in memory in the browser.',
    install: { label: 'Install from npm', code: 'npm install xitdb' },
    repo: 'https://github.com/xit-vcs/xitdb-ts',
    open: 'open.ts',
    zoo: 'zoo.ts',
  },
  {
    name: 'Java',
    animal: 'rhino',
    line: 'A Javan rhino, naturally. Thick skin, steady pace, hard to knock over.',
    facts: 'Needs Java 17 and nothing else. Published on Clojars.',
    install: {
      label: 'Add it to build.gradle',
      code: "repositories { maven { url 'https://repo.clojars.org' } }\ndependencies { implementation 'io.github.radarroark:xitdb:0.50.0' }",
    },
    repo: 'https://github.com/xit-vcs/xitdb-java',
    open: 'Open.java',
    zoo: 'Zoo.java',
  },
  {
    name: 'Clojure',
    animal: 'tortoise',
    line: 'Lives inside its parentheses and forgets nothing. The database is an atom.',
    facts: 'swap!, reset! and deref, on plain Clojure data. Alpha software, built on xitdb for Java. Pass {:mode :compat} when you create a file that other languages will read.',
    install: {
      label: 'Add it to deps.edn',
      code: 'io.github.codeboost/xitdb-clj {:mvn/version "0.8.0"}',
    },
    repo: 'https://github.com/codeboost/xitdb-clj',
    open: 'open.clj',
    zoo: 'zoo.clj',
  },
  {
    name: 'C++',
    animal: 'octopus',
    line: 'Eight arms, and it knows where every pointer is.',
    facts: 'C++17 headers over the Zig engine, compiled to one object file. Building it needs Zig 0.17.',
    install: {
      label: 'Add it to CMakeLists.txt',
      code: 'add_subdirectory(xitdb-cpp)\ntarget_link_libraries(app PRIVATE xitdb)',
    },
    repo: 'https://github.com/codeboost/xitdb-cpp',
    open: 'open.cpp',
    zoo: 'zoo.cpp',
  },
]

// Reasons to choose something else, for the page for agents.
export const limits = [
  {
    title: 'You want to write queries',
    text: 'There is no SQL and no query planner. You read data with code, and an index is a sorted map that you keep up to date yourself.',
  },
  {
    title: 'Many processes write at once',
    text: 'Any number of threads and processes can read without locks. Only one transaction can write at a time.',
  },
  {
    title: 'You can’t keep history forever',
    text: 'The file grows with every write. Compacting copies the latest version into a new file, and the history stays behind.',
  },
  {
    title: 'You need a server',
    text: 'xitdb is a library that runs inside your program. If other machines need the data, you copy them the new bytes.',
  },
]
