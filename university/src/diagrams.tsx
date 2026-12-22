import type { arrayPath, Snapshot } from './model.ts'

const tints = {
  old: ['#fffefa', '#e7e6df', '#e5e3dd', '#d2d1ca', '#c4c3bd', '#afafa9', '#999a93'],
  shared: ['#c5f2e7', '#8ddbc9', '#86d2bd', '#58b49a', '#53b096', '#39917e', '#388571'],
  new: ['#ffbd91', '#ff905d', '#ff8651', '#fa6832', '#f96931', '#dc471c', '#d44618'],
}
export type Tone = keyof typeof tints

export function Materials() {
  return (
    <defs>
      {Object.entries(tints).map(([name, colors]) =>
        [0, 2, 4].map((i) => (
          <linearGradient key={name + i} id={name + i} x1="20%" y1="0%" x2="75%" y2="100%">
            <stop stopColor={colors[i]} />
            <stop offset="1" stopColor={colors[i + 1]} />
          </linearGradient>
        )),
      )}
      <filter id="shadow" x="-60%" y="-100%" width="220%" height="340%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
      <path
        id="face"
        d="M-46 -14 Q-52 -17 -46 -20 L-5 -41 Q0 -43.5 5 -41 L46 -20 Q52 -17 46 -14 L5 7 Q0 9.5 -5 7 Z"
      />
      <path
        id="base"
        d="M-49 -17 L-49 14 Q-49 17 -45 19 L-5 40 Q0 42.6 5 40 L45 19 Q49 17 49 14 V-17 Z"
      />
    </defs>
  )
}

export function Cube({ tone, root }: { tone: Tone; root: boolean }) {
  const edge = tints[tone][6]
  return (
    <g>
      <ellipse cx="0" cy="36" rx="39" ry="13" fill={edge} opacity=".25" filter="url(#shadow)" />
      <use href="#base" fill={'url(#' + tone + '4)'} stroke={edge} strokeWidth="1.15" />
      <path
        fill={'url(#' + tone + '2)'}
        d="M-48.5 -17 V14 Q-48.5 16.8 -45 18.6 L-5 39.4 Q-2 40.8 0 40.8 V-17Z"
      />
      <path d="M0 8V41" stroke="white" opacity=".38" strokeWidth="1.5" />
      <use href="#face" fill={'url(#' + tone + '0)'} stroke={edge} strokeWidth="1" />
      <use
        href="#face"
        transform="translate(0 -.6) scale(.964 .942)"
        fill="none"
        stroke="#fff"
        strokeWidth="1.25"
        opacity=".58"
      />
      {root && (
        <g fill={edge} opacity=".84" transform="translate(0 -17) scale(1 .52) rotate(45)">
          {[-11, 2].map((x) =>
            [-11, 2].map((y) => <rect key={x + ',' + y} x={x} y={y} width="9" height="9" rx="2" />),
          )}
        </g>
      )}
    </g>
  )
}

type Point = {
  id: string
  x: number
  y: number
  scale: number
  text: string | number
  info: string
  tone: Tone
  delay: number
}
type SharingProps = {
  step: number
  versions: readonly Snapshot[]
  inspect: (message: string) => void
  note: string
}

// Leave the scores in one place between the paths. The diagram shows one
// predecessor during the first two steps of a replay.
const layouts = [
  { roots: [340], profiles: [151], scores: 430, gap: 120 },
  { roots: [208, 472], profiles: [91, 589], scores: 340, gap: 120 },
  { roots: [137, 417, 596], profiles: [72, 450, 604], scores: 260, gap: 93 },
]

export function Sharing({ step, versions, inspect, note }: SharingProps) {
  const shown = step < 2 ? versions.slice(-2, -1) : versions
  const { roots, profiles, scores, gap } = layouts[shown.length - 1]
  const compact = shown.length === 3
  const points: Point[] = []
  const links: { from: Point; to: Point; delay: number }[] = []
  const shared: Tone = step === 3 || compact ? 'shared' : 'old'
  const list: Point = {
    id: 'scores',
    x: scores,
    y: 229,
    scale: 0.98,
    text: 'scores',
    info: 'All versions reuse this list of scores.',
    tone: shared,
    delay: 0,
  }
  points.push(list)
  shown[0].scores.forEach((value, i) => {
    const score: Point = {
      id: 'score-' + i,
      x: scores + (i - 1) * gap,
      y: 378,
      scale: compact ? 0.74 : 0.8,
      text: value,
      info: 'scores[' + i + '] = ' + value + ' in every version.',
      tone: shared,
      delay: 0,
    }
    points.push(score)
    links.push({ from: list, to: score, delay: 0 })
  })

  shown.forEach(({ version, profile }, i) => {
    const latest = step >= 2 && i === shown.length - 1
    const tone: Tone = latest || step === 1 ? 'new' : 'old'
    const title = 'Version ' + version
    const root: Point = {
      id: version + '-root',
      x: roots[i],
      y: 84,
      scale: compact ? 1 : 1.13,
      text: title,
      info: title + ' points to its own profile and the shared scores.',
      tone,
      delay: latest ? 100 : 0,
    }
    const branch: Point = {
      id: version + '-profile',
      x: profiles[i],
      y: 229,
      scale: compact ? 0.9 : 0.98,
      text: 'profile',
      info: title + ' keeps its own profile with age ' + profile.age + '.',
      tone,
      delay: latest ? 250 : 0,
    }
    const age: Point = {
      id: version + '-age',
      x: profiles[i],
      y: 378,
      scale: 0.8,
      text: 'age = ' + profile.age,
      info: title + ' · profile.age = ' + profile.age,
      tone,
      delay: latest ? 410 : 0,
    }
    points.push(root, branch, age)
    links.push(
      { from: root, to: branch, delay: root.delay },
      { from: branch, to: age, delay: branch.delay },
    )
    if (!latest || step === 3) links.push({ from: root, to: list, delay: latest ? 310 : 0 })
  })

  return (
    <svg
      viewBox="0 0 680 460"
      className="sharing"
      aria-label="Profile ages by version and shared scores"
    >
      <Materials />
      {links.map(({ from, to, delay }) => {
        const start = from.y + 18,
          end = to.y - 22
        const d =
          'M' +
          from.x +
          ' ' +
          start +
          ' C' +
          from.x +
          ' ' +
          (start + 72) +
          ' ' +
          to.x +
          ' ' +
          (end - 72) +
          ' ' +
          to.x +
          ' ' +
          end
        return (
          <path
            key={from.id + '-' + to.id}
            pathLength={1}
            className={'wire ' + to.tone + ' visible'}
            d={d}
            style={{ animationDelay: delay + 'ms' }}
          />
        )
      })}
      {points.map(({ id, x, y, scale, text, info, tone, delay }) => {
        const root = id.endsWith('-root')
        const focus = note === info || (step === 1 && tone === 'new')
        return (
          <g key={id} className="position" transform={'translate(' + x + ' ' + y + ')'}>
            <g
              className={'node visible ' + (focus ? 'focus' : '')}
              style={{ animationDelay: delay + 'ms' }}
              aria-label={info}
              role="button"
              aria-pressed={note === info}
              tabIndex={0}
              onClick={() => inspect(info)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  inspect(info)
                }
              }}
            >
              <g className="lift">
                <g transform={'scale(' + scale + ')'}>
                  <Cube root={root} tone={tone} />
                </g>
                <text
                  y={root ? -62 : y === 229 ? 66 : 61}
                  className={(root ? 'version ' : '') + tone}
                  textAnchor="middle"
                >
                  {text}
                </text>
              </g>
            </g>
          </g>
        )
      })}
    </svg>
  )
}

export function Tile({
  tone,
  text,
  width = 36,
}: {
  tone: Tone
  text: string | number
  width?: number
}) {
  return (
    <>
      <rect
        x={-width / 2}
        y="-19"
        width={width}
        height="52"
        rx="7"
        fill={'url(#' + tone + '4)'}
        stroke={tints[tone][6]}
      />
      <rect
        x={-width / 2}
        y="-22"
        width={width}
        height="47"
        rx="7"
        fill={'url(#' + tone + '0)'}
        stroke={tints[tone][6]}
      />
      <text y="8" textAnchor="middle">
        {text}
      </text>
    </>
  )
}

type RadixProps = {
  path: ReturnType<typeof arrayPath>
  index: number
  step: number
  onSelect: (index: number) => void
}
export function Radix({ path, index, step, onSelect }: RadixProps) {
  const center = (slot: number) => 40 + slot * 40
  return (
    <svg className="radix" viewBox="0 0 680 460" aria-label={'Slot path for index ' + index}>
      <Materials />
      {path.map(({ slot, bits, start, end }, i) => {
        const y = 122 + i * 136
        const active = step > i
        const tone = active ? (i === step - 1 ? 'new' : 'shared') : 'old'
        const prev = i === 0 ? 235 : center(path[i - 1].slot)
        const x = center(slot)
        return (
          <g key={i}>
            <rect className={'bits ' + tone} x={188 + i * 105} y="5" width="94" height="44" rx="10" />
            <text x={235 + i * 105} y="34" className={'digits ' + tone} textAnchor="middle">
              {bits}
            </text>
            <path
              pathLength={1}
              className={'wire ' + tone + (active ? ' visible' : '')}
              d={
                'M' +
                prev +
                ' ' +
                (i === 0 ? 53 : y - 104) +
                ' C' +
                prev +
                ' ' +
                (y - 49) +
                ' ' +
                x +
                ' ' +
                (y - 75) +
                ' ' +
                x +
                ' ' +
                (y - 11)
              }
            />
            {Array.from({ length: 16 }, (_, n) => {
              const color = slot === n ? tone : 'old'
              const next = index + (n - slot) * 16 ** (path.length - i - 1)
              return (
                <g
                  key={n}
                  transform={'translate(' + center(n) + ' ' + y + ')'}
                  className="slot"
                  role="button"
                  tabIndex={0}
                  aria-pressed={slot === n}
                  aria-label={'Level ' + (i + 1) + ', slot ' + n + ', choose index ' + next}
                  onClick={() => onSelect(next)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelect(next)
                    }
                  }}
                >
                  <g className="lift">
                    <Tile text={n} tone={color} />
                  </g>
                </g>
              )
            })}
            <text
              x={x > 340 ? 24 : 656}
              y={y + 64}
              textAnchor={x > 340 ? 'start' : 'end'}
              className={'range ' + tone}
            >
              {i === 2 ? 'Leaf' : 'Level ' + (i + 1)}
              {active ? '  ·  ' + (i === 2 ? 'Index ' + start : start + ' – ' + end) : ''}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
