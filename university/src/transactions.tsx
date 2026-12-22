import { useState } from 'react'
import { Cube, Materials, Tile, type Tone } from './diagrams'
import { opening, transfer, type Balances } from './model.ts'

export function transactionCaptions(amount: number) {
  const { success, credited, draft } = transfer(opening, amount)
  return [
    'Start with a working copy of the root.',
    'Credit Bob first. Only the writer sees his $' + credited.bob + '.',
    success
      ? 'Debit Alice. She has $' + draft.alice + ' left in the draft.'
      : 'Alice has only $100. The transfer throws an error.',
    success
      ? 'Commit both changes together as version 2.'
      : 'Roll back the draft. Version 1 is still current.',
  ]
}

function AccountTree({
  label,
  balances,
  tones,
  discarded = false,
}: {
  label: string
  balances: Balances
  tones: [Tone, Tone, Tone]
  discarded?: boolean
}) {
  return (
    <g>
      <text className={'version ' + tones[0]} y="28" textAnchor="middle">
        {label}
      </text>
      <g className={'account-tree' + (discarded ? ' discarded' : '')}>
        {(['alice', 'bob'] as const).map((person, i) => {
          const x = i === 0 ? -76 : 76
          const tone = tones[i + 1]
          return (
            <g key={person}>
              <path
                pathLength={1}
                className={'wire visible ' + tone}
                d={`M0 113 C0 170 ${x} 137 ${x} 224`}
              />
              <text x={x} y="201" textAnchor="middle" className="row-label">
                {i === 0 ? 'Alice' : 'Bob'}
              </text>
              <g className="cell" transform={`translate(${x} 244)`}>
                <g key={balances[person]} className="amount">
                  <Tile tone={tone} width={132} text={'$' + balances[person]} />
                </g>
              </g>
            </g>
          )
        })}
        <g transform="translate(0 95) scale(1.12)">
          <Cube root tone={tones[0]} />
        </g>
      </g>
      {discarded && <path pathLength={1} className="strike" d="M-145 276L146 219" />}
    </g>
  )
}

export function TransactionDiagram({
  index: amount,
  step,
  change,
}: {
  index: number
  step: number
  change: (n: number) => void
}) {
  const { before, credited, draft, success, after } = transfer(opening, amount)
  const published = step === 3 && success
  const discarded = step === 3 && !success
  const visible = step === 3 ? after : before
  const draftValues = step === 0 ? before : step === 1 ? credited : draft
  const working: Tone = published ? 'shared' : 'new'
  const otherAmount = success ? 120 : 30
  return (
    <svg
      viewBox="0 0 680 460"
      className="transaction-tree"
      aria-label={'Transfer $' + amount + ' from Alice to Bob'}
    >
      <Materials />
      <g transform="translate(162 0)">
        <AccountTree
          label="Version 1"
          balances={before}
          tones={published ? ['old', 'old', 'old'] : ['shared', 'shared', 'shared']}
        />
      </g>
      <g transform="translate(518 0)">
        <AccountTree
          label={discarded ? 'Draft discarded' : published ? 'Version 2' : 'Writer’s draft'}
          balances={draftValues}
          discarded={discarded}
          tones={[working, step >= 2 && success ? working : 'old', step >= 1 ? working : 'old']}
        />
      </g>
      <g
        className="transfer-shortcut"
        role="button"
        tabIndex={0}
        aria-label={'Try a $' + otherAmount + ' transfer'}
        onClick={() => change(otherAmount)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            change(otherAmount)
          }
        }}
      >
        <text className="query" textAnchor="middle" x="340" y="71">
          ${amount}
        </text>
        <path
          d="M246 93H432M422 83L432 93L422 103"
          fill="none"
          stroke="var(--sub)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text className="new shortcut" x="340" y="132" textAnchor="middle">
          Try ${otherAmount}
        </text>
      </g>
      <path
        pathLength={1}
        className={'wire visible shared reader-link'}
        d={published ? 'M518 285V349' : 'M162 285V349'}
      />
      <g className="position" transform={'translate(' + (published ? 518 : 162) + ' 342)'}>
        <circle r="5" fill="var(--leaf)" />
      </g>
      <rect x="22" y="347" width="636" height="100" rx="14" className="leaf-frame" />
      <text className="row-label" x="340" y="382" textAnchor="middle">
        New readers see version {published ? 2 : 1}
      </text>
      <text className="balances shared" key={visible.alice} x="340" y="422" textAnchor="middle">
        Alice ${visible.alice} · Bob ${visible.bob} · Total ${visible.alice + visible.bob}
      </text>
    </svg>
  )
}

type Entry = { balances: Balances; description: string }
const firstEntry: Entry = { balances: opening, description: 'Opening balances' }

function Ledger() {
  const [entries, setEntries] = useState([firstEntry])
  const [amount, setAmount] = useState(30)
  const [reverse, setReverse] = useState(false)
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState(0)
  const from = reverse ? 'Bob' : 'Alice',
    to = reverse ? 'Alice' : 'Bob'
  const latest = entries[entries.length - 1].balances
  function send() {
    const tx = transfer(latest, amount, reverse ? 'bob' : 'alice')
    const description = from + ' → ' + to + ' · $' + amount
    if (!tx.success) {
      setMessage(
        'Rolled back. ' +
          from +
          ' has only $' +
          (reverse ? latest.bob : latest.alice) +
          '. No version added.',
      )
      setSelected(entries.length - 1)
      return
    }
    setEntries([...entries, { balances: tx.after, description }])
    setSelected(entries.length)
    setMessage('Committed as version ' + (entries.length + 1) + '.')
  }
  const { description, balances } = entries[selected]
  return (
    <figure className="depth ledger">
      <figcaption>Run your own ledger</figcaption>
      <p>Each transfer starts from the latest balances. Select a version to inspect it.</p>
      <div className="ledger-controls">
        <button onClick={() => setReverse(!reverse)} aria-label="Reverse transfer direction">
          {from} → {to} ⇄
        </button>
        <label>
          ${amount}
          <input
            aria-label="Ledger amount"
            type="range"
            min="1"
            max="150"
            value={amount}
            onChange={(e) => setAmount(+e.target.value)}
          />
        </label>
        <button className="send" onClick={send}>
          Transfer
        </button>
      </div>
      <p role="status">{message || 'Try $30, then try sending more than the balance.'}</p>
      <div className="versions">
        {entries.map((entry, i) => (
          <button
            key={i}
            title={entry.description}
            aria-pressed={i === selected}
            onClick={() => setSelected(i)}
          >
            v{i + 1}
          </button>
        ))}
      </div>
      <div className="ledger-preview" aria-live="polite">
        <strong>
          Version {selected + 1} · {description}
        </strong>
        <span>Alice ${balances.alice}</span>
        <span>Bob ${balances.bob}</span>
        <span>Total ${balances.alice + balances.bob}</span>
      </div>
      <button
        onClick={() => {
          setEntries([firstEntry])
          setSelected(0)
          setMessage('')
          setReverse(false)
          setAmount(30)
        }}
      >
        Reset ledger
      </button>
    </figure>
  )
}

export function TransactionDetails({ index }: { index: number }) {
  const { success, credited, after } = transfer(opening, index)
  return (
    <>
      <h2>When does a write count?</h2>
      <p>
        In the xitdb C++ ledger example, the writer credits Bob before checking Alice’s balance. That
        order makes a useful test of <b>atomicity</b>. Even if the transfer fails halfway through,
        readers should never see just the credit.
      </p>
      <p>
        With a transfer of ${index}, Bob’s balance temporarily rises to ${credited.bob} in the draft.{' '}
        {success
          ? 'Alice can cover the debit. The two balances become visible together, with $' +
            after.alice +
            ' for Alice and $' +
            after.bob +
            ' for Bob.'
          : 'Alice cannot cover the debit. The error escapes the transaction and Bob keeps his original $50.'}{' '}
        Change the amount above to try both outcomes.
      </p>
      <Ledger />
      <p>
        On disk, the writer starts with a copy of the root slot and appends its changes. To commit, Zig
        appends a trailer containing the new root, syncs the data, then updates the committed size in
        the root header. A new reader uses that size to locate the published trailer.
      </p>
      <p>
        If the callback fails, xitdb discards the unfinished write by truncating to the committed size.
        The ledger keeps successful versions in a history list. Earlier snapshots still lead to their
        original balances.
      </p>
    </>
  )
}
