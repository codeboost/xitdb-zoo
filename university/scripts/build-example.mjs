import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// One line per step: hex database, comma-separated version ends, then named results.
// Several reads can share the exact same database.
function encode(source, stdout) {
  const images = []
  const frames = stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [hex, boundaries, ...results] = line.split(' ')
      const bytes = Buffer.from(hex, 'hex')
      const ends = boundaries.split(',').map(Number).filter(Boolean)
      if (ends.at(-1) !== bytes.length) throw new Error('Invalid database length in ' + source)
      const image = bytes.toString('base64')
      if (!images.includes(image)) images.push(image)
      const output = Object.fromEntries(
        results.map((result) => {
          const [name, value] = result.split('=')
          return [name, Number.isNaN(Number(value)) ? value : Number(value)]
        }),
      )
      return { image: images.indexOf(image), ends, output }
    })
  return { images, frames }
}

function record(source, stdout) {
  const sourceHash = createHash('sha256').update(readFileSync(source)).digest('hex')
  const data = { sourceHash }
  if (source.includes('/documents.')) {
    const groups = new Map()
    for (const line of stdout.trim().split(/\r?\n/)) {
      const [lesson, frame] = line.split(/ (.*)/)
      if (!groups.has(lesson)) groups.set(lesson, [])
      groups.get(lesson).push(frame)
    }
    for (const [lesson, frames] of groups) data[lesson] = encode(source, frames.join('\n'))
  } else Object.assign(data, encode(source, stdout))
  writeFileSync(source + '.json', JSON.stringify(data, null, 2) + '\n')
}

const temp = mkdtempSync(join(tmpdir(), 'xitdb-example-'))
const languages = process.argv.slice(2)
const selected = (language) => !languages.length || languages.includes(language)
try {
  let cp
  if (selected('java') || selected('clj')) {
    const deps =
      '{:deps {io.github.codeboost/xitdb-clj {:mvn/version "0.7.2"} org.clojure/clojure {:mvn/version "1.12.0"}}}'
    cp = execFileSync('clojure', ['-Srepro', '-Sdeps', deps, '-Spath'], {
      cwd: temp,
      encoding: 'utf8',
      env: { ...process.env, CLJ_CACHE: temp },
    }).trim()
  }
  for (const name of ['fruits', 'documents']) {
    const base = 'src/examples/' + name
    const zig = base + '.zig'
    if (selected('zig'))
      record(
        zig,
        execFileSync(
          'zig',
          ['run', '--dep', 'xitdb', '-Mroot=' + zig, '-Mxitdb=../../xitdb/src/lib.zig'],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              ZIG_GLOBAL_CACHE_DIR: join(temp, 'global'),
              ZIG_LOCAL_CACHE_DIR: join(temp, 'local'),
            },
          },
        ),
      )
    const cpp = base + '.cpp'
    if (selected('cpp')) {
      const object = join(temp, 'xitdb.o')
      // The C++ headers sit on top of one object file, compiled from the Zig sources.
      if (name === 'fruits')
        execFileSync('zig', [
          ...['build-obj', '-O', 'ReleaseSafe', '-fPIC', '-fcompiler-rt', '-lc'],
          ...['--dep', 'xitdb', '-Mroot=../../xitdb-cpp/src/capi.zig'],
          ...['-Mxitdb=../../xitdb/src/lib.zig', '-femit-bin=' + object],
          ...['--cache-dir', join(temp, 'local'), '--global-cache-dir', join(temp, 'global')],
        ])
      const program = join(temp, name)
      const flags = ['-std=c++17', '-I../../xitdb-cpp/include', cpp, object, '-o', program]
      execFileSync(process.env.CXX ?? 'c++', flags)
      record(cpp, execFileSync(program, { encoding: 'utf8' }))
    }
    const java = base + '.java'
    if (selected('java'))
      record(java, execFileSync('java', ['-cp', cp, java], { encoding: 'utf8' }))
    const clj = base + '.clj'
    if (selected('clj'))
      record(clj, execFileSync('java', ['-cp', cp, 'clojure.main', clj], { encoding: 'utf8' }))
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
