// Gets the current version of every library and builds its driver, all inside matrix/.cache.
// Needs git, node, a JDK, a C++17 compiler, and Zig 0.17 as `zig` or in $ZIG.
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const here = fileURLToPath(new URL('.', import.meta.url))
export const cache = here + '.cache/'
const drivers = here + 'drivers/'
const zig = process.env.ZIG ?? 'zig'

export type Driver = { name: string; version: string; command: string[] }

function latest(name: string, url: string, commit?: string) {
  const at = cache + name
  if (!existsSync(at)) execFileSync('git', ['clone', '-q', url, at])
  else execFileSync('git', ['-C', at, 'fetch', '-q', 'origin'])
  execFileSync('git', ['-C', at, 'checkout', '-q', commit ?? 'origin/HEAD'])
  const [short, date] = execFileSync('git', ['-C', at, 'log', '-1', '--format=%h %cs'], {
    encoding: 'utf8',
  })
    .trim()
    .split(' ')
  return { at, version: `commit ${short}, ${date}`, short }
}

const repositories = ['https://repo.clojars.org/', 'https://repo.maven.apache.org/maven2/']
async function fetchFrom(path: string) {
  let last = ''
  for (const repository of repositories) {
    const response = await fetch(repository + path)
    if (response.ok) return Buffer.from(await response.arrayBuffer())
    last = `${response.status} for ${repository + path}`
  }
  throw new Error(last)
}
async function jar(group: string, name: string, version: string) {
  const file = `${name}-${version}.jar`
  const at = cache + file
  if (!existsSync(at))
    writeFileSync(at, await fetchFrom(`${group.replaceAll('.', '/')}/${name}/${version}/${file}`))
  return at
}
async function released(group: string, name: string) {
  const path = `${group.replaceAll('.', '/')}/${name}/maven-metadata.xml`
  return (await fetchFrom(path)).toString().match(/<release>(.*?)<\/release>/)![1]
}

// What the JVM prints is ASCII on a server without a locale, unless told otherwise.
const utf8 = '-Dstdout.encoding=UTF-8'

const buildZig = (args: string[]) =>
  run(zig, [
    ...args,
    ...['-O', 'ReleaseSafe', '--cache-dir', cache + 'zig', '--global-cache-dir', cache + 'zig-global'],
  ])

async function zigDriver(): Promise<Driver> {
  const { at, version } = latest('xitdb', 'https://github.com/xit-vcs/xitdb')
  await buildZig([
    ...['build-exe', '--dep', 'xitdb', `-Mroot=${drivers}driver.zig`, `-Mxitdb=${at}/src/lib.zig`],
    `-femit-bin=${cache}driver-zig`,
  ])
  return { name: 'Zig', version, command: [cache + 'driver-zig'] }
}
async function cppDriver(): Promise<Driver> {
  const { at, version } = latest('xitdb-cpp', 'https://github.com/codeboost/xitdb-cpp')
  // The headers sit on a build of the Zig sources at a commit that xitdb-cpp chooses.
  const commit = readFileSync(at + '/build.zig.zon', 'utf8').match(/xit-vcs\/xitdb#(\w+)/)![1]
  const engine = latest('xitdb-for-cpp', 'https://github.com/xit-vcs/xitdb', commit)
  const object = cache + 'xitdb.o'
  await buildZig([
    ...['build-obj', '-fPIC', '-fcompiler-rt', '-lc', '--dep', 'xitdb', `-Mroot=${at}/src/capi.zig`],
    ...[`-Mxitdb=${engine.at}/src/lib.zig`, '-femit-bin=' + object],
  ])
  const flags = ['-std=c++17', '-O1', `-I${at}/include`, drivers + 'driver.cpp', object]
  await run(process.env.CXX ?? 'c++', [...flags, '-o', cache + 'driver-cpp'])
  return {
    name: 'C++',
    version: `${version}, on xitdb ${engine.short}`,
    command: [cache + 'driver-cpp'],
  }
}
async function javaDriver(): Promise<Driver> {
  const version = await released('io.github.radarroark', 'xitdb')
  const library = await jar('io.github.radarroark', 'xitdb', version)
  const classes = cache + 'java'
  await run('javac', ['-d', classes, '-cp', library, drivers + 'Driver.java'])
  return { name: 'Java', version, command: ['java', utf8, '-cp', `${library}:${classes}`, 'Driver'] }
}
async function clojureDriver(): Promise<Driver> {
  const version = await released('io.github.codeboost', 'xitdb-clj')
  const pom = await fetchFrom(`io/github/codeboost/xitdb-clj/${version}/xitdb-clj-${version}.pom`)
  // It runs on the xitdb for Java that it asks for, which can be older than the newest one.
  const engine = pom
    .toString()
    .match(/<artifactId>xitdb<\/artifactId>\s*<version>(.*?)<\/version>/)![1]
  const jars = await Promise.all([
    jar('io.github.codeboost', 'xitdb-clj', version),
    jar('io.github.radarroark', 'xitdb', engine),
    jar('org.clojure', 'clojure', '1.12.0'),
    jar('org.clojure', 'spec.alpha', '0.5.238'),
    jar('org.clojure', 'core.specs.alpha', '0.4.74'),
  ])
  const command = ['java', utf8, '-cp', jars.join(':'), 'clojure.main', drivers + 'driver.clj']
  return { name: 'Clojure', version: `${version}, on xitdb for Java ${engine}`, command }
}
async function typescriptDriver(): Promise<Driver> {
  // The version that the website itself runs on.
  const manifest = new URL('../node_modules/xitdb/package.json', import.meta.url)
  const { version } = JSON.parse(readFileSync(manifest, 'utf8'))
  const command = ['node', '--experimental-strip-types', '--no-warnings', drivers + 'driver.ts']
  return { name: 'TypeScript', version, command }
}

export function setup() {
  mkdirSync(cache, { recursive: true })
  // The same order as on the website.
  return Promise.all([
    zigDriver(),
    typescriptDriver(),
    javaDriver(),
    clojureDriver(),
    cppDriver(),
  ])
}
