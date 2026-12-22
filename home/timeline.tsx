import type { Drafts } from './draft.ts'
import type { Version } from './live-file.ts'

const number = (n: number) => n.toLocaleString('en-US')

// One bar per version, as tall as the bytes its transaction wrote. A native range input
// lies on top, which brings the keyboard and touch along. A dot marks unsaved changes.
export function Timeline({
  versions,
  at,
  drafts,
  onSeek,
}: {
  versions: readonly Version[]
  at: number
  drafts?: Drafts
  onSeek: (at: number) => void
}) {
  const last = versions.length - 1
  const wrote = ({ start, end }: Version) => end - start
  // Square roots keep a one-block change visible beside a whole animal.
  const height = (version: Version) => Math.min(1, Math.sqrt(wrote(version)) / 120)
  const { change } = versions[at]
  return (
    <div className="timeline">
      <div className="bars" aria-hidden="true">
        {versions.map((version, i) => (
          <i
            key={i}
            className={
              (i === at ? 'now' : i > at ? 'later' : '') + (drafts?.has(i) ? ' unsaved' : '')
            }
          >
            <b style={{ height: 8 + height(version) * 92 + '%' }} />
          </i>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={last}
        value={at}
        aria-label="Version on screen"
        aria-valuetext={`Version ${at + 1} of ${last + 1}: ${change}${drafts?.has(at) ? ', with unsaved changes' : ''}`}
        style={{ '--steps': last + 1 } as React.CSSProperties}
        onChange={(event) => onSeek(Number(event.target.value))}
      />
    </div>
  )
}

export function VersionLine({ versions, at }: { versions: readonly Version[]; at: number }) {
  const { change, start, end } = versions[at]
  return (
    <p className="version-line">
      <strong>
        Version {at + 1} of {versions.length}
      </strong>
      <span>{change}</span>
      <span>wrote {number(end - start)} bytes</span>
    </p>
  )
}
