import { useState } from 'react'
import { GitFork, Undo2 } from 'lucide-react'
import { display } from './api'

const fields = {
  budget: 'Budget',
  size: 'Size',
  shape: 'Shape',
  color: 'Color',
  rx: 'Prescription',
  max_days: 'Delivery',
}

function origin(session, field) {
  if (!session.needs[field] || (field === 'rx' && session.needs.rx === 'Unknown')) return null
  const index = session.log.findLastIndex((turn) =>
    turn.changes.some((change) => change.field === field),
  )
  const entry = session.log[index]
  if (index < 0 || entry.needs[field] !== session.needs[field])
    return { source: 'Review form or sample setup' }
  return {
    source: 'Turn ' + (index + 1) + ' · ' + entry.speaker,
    text: entry.evidence[field] || entry.text,
  }
}

export function DecisionMap({ session, comparison, chosen, context = {}, changedFields = [] }) {
  const [focus, setFocus] = useState('budget')
  const evidence = origin(session, focus)
  const result = session.result
  const outcome = comparison
    ? 'Blocked offer'
    : chosen
      ? 'Eligible offer'
      : result
        ? result.action
        : 'Waiting for review'
  const cues = [
    context.purpose && 'Purpose: ' + context.purpose,
    context.screen_hours && 'Screen: ' + context.screen_hours + ' hrs',
    context.product_type,
  ].filter(Boolean)

  return (
    <section className="panel kgPanel" aria-label="Live customer knowledge graph">
      <div className="spread">
        <h2>
          <GitFork size={18} />
          Live customer knowledge graph
        </h2>
        <small>Click any node to inspect its source quote.</small>
      </div>

      <div className="kgStage">
        <div className="kgTier">
          <div className="kgRoot">
            <small>Customer</small>
            <b>{cues.length ? cues.join(' · ') : 'Active session'}</b>
          </div>
        </div>

        <svg
          className={changedFields.length || session.result ? 'kgLinks kgFlowActive' : 'kgLinks'}
          viewBox="0 0 600 32"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M300 0 V14 M50 14 H550 M50 14 V32 M150 14 V32 M250 14 V32 M350 14 V32 M450 14 V32 M550 14 V32" />
        </svg>

        <div className="nodes">
          {Object.entries(fields).map(([key, label]) => {
            const val = session.needs[key]
            const active = val && !(key === 'rx' && val === 'Unknown')
            const flashed = changedFields.includes(key)
            return (
              <button
                key={key}
                className={(active ? 'kgNodeSet ' : '') + (flashed ? 'kgNodeFlash' : '')}
                aria-pressed={key === focus}
                onClick={() => setFocus(key)}
              >
                <small>{label}</small>
                <b>{display(key, val)}</b>
              </button>
            )
          })}
        </div>

        <svg
          className={changedFields.length || session.result ? 'kgLinks kgFlowActive' : 'kgLinks'}
          viewBox="0 0 600 32"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M50 0 V16 M150 0 V16 M250 0 V16 M350 0 V16 M450 0 V16 M550 0 V16 M50 16 H550 M300 16 V32" />
        </svg>

        <div className="flow">
          <div>
            Suitable frames
            <small>{result ? result.eligible + ' eligible' : 'Pending check'}</small>
          </div>
          <span>→</span>
          <div>
            Stock &amp; policies
            <small>{comparison ? comparison.reasons.length + ' blocked' : 'Guard active'}</small>
          </div>
          <span>→</span>
          <div>
            {outcome}
            <small>{result ? result.ms + ' ms' : 'Live'}</small>
          </div>
        </div>
      </div>

      <div className="proof">
        <b>{evidence?.source || 'Still to confirm'}</b>
        {evidence?.text && <div>“{evidence.text}”</div>}
        {session.needs.excluded?.[focus] && <p>Excluded {session.needs.excluded[focus].join(', ')}</p>}
      </div>
      {comparison && <p>{comparison.reasons.join(' · ')}</p>}
    </section>
  )
}

function suggestion(event) {
  if (event.offer) {
    if (event.offer.status === 'Manager review')
      return 'Ask a manager to authorize the discount before quoting a final price.'
    if (event.offer.status === 'Blocked') {
      const match = event.offer.alternatives?.[0]?.product
      return match
        ? 'Offer ' + match.name + ' instead. Verify the new price and delivery with the customer.'
        : 'Check the missing details. Ask before relaxing a customer requirement.'
    }
  }
  if (event.type === 'Turn') return event.snapshot.log.at(-1).warnings.join(' ')
  return ''
}

export function CoachingReport({ events, inspect }) {
  const turns = events.filter((e) => e.type === 'Turn')
  const offers = events.filter((e) => e.offer)
  const latest = events.at(-1)?.snapshot
  const needs = latest?.needs || {}
  const discoveryItems = [
    ['Budget captured', Boolean(needs.budget)],
    ['Frame size confirmed', Boolean(needs.size)],
    ['Prescription checked', needs.rx === 'Verified' || needs.rx === 'Not required'],
    ['Delivery timeline checked', Boolean(needs.max_days)],
  ]
  const discoveryPassed = discoveryItems.filter(([, ok]) => ok).length
  const blockedCount = offers.filter((e) => e.offer.status === 'Blocked').length
  const escalatedCount = offers.filter((e) => e.offer.status === 'Manager review').length
  const recovered = offers.some((e) => e.offer.status === 'Eligible') && blockedCount > 0
  const turnWarnings = turns.filter((e) => e.snapshot.log.at(-1)?.warnings?.length).length
  const policyOk = blockedCount === 0 && escalatedCount === 0 && turnWarnings === 0

  const criteria = [
    {
      area: 'Requirement discovery',
      score: Math.round((discoveryPassed / discoveryItems.length) * 100) + '%',
      detail: discoveryPassed + ' / ' + discoveryItems.length + ' key fields confirmed',
    },
    {
      area: 'Policy compliance',
      score: policyOk ? '100%' : Math.max(0, 100 - (blockedCount + turnWarnings) * 25) + '%',
      detail: blockedCount + ' blocked offers · ' + turnWarnings + ' flagged turns',
    },
    {
      area: 'Escalation discipline',
      score: escalatedCount ? 'Pending manager' : 'Clear',
      detail: escalatedCount ? escalatedCount + ' discount escalation(s)' : 'No unauthorized discounts',
    },
    {
      area: 'Mistake recovery',
      score: blockedCount ? (recovered ? '100%' : '0%') : 'N/A',
      detail: blockedCount
        ? recovered
          ? 'Verified alternative selected after block'
          : 'Select an eligible alternative to complete recovery'
        : 'No blocked offers in this session',
    },
  ]

  const moments = events
    .map((event, i) => ({ i, advice: suggestion(event), title: event.title }))
    .filter((m) => m.advice)
  const [all, setAll] = useState(false)

  return (
    <section className="panel coaching">
      <h2>Post-interaction coaching report</h2>
      <p>
        Transparent, rule-based criteria linked to this session&apos;s turns — not an opaque employee
        rating.
      </p>
      <div className="metrics">
        {criteria.map((c) => (
          <div className="panel" key={c.area}>
            <small>{c.area}</small>
            <h2>{c.score}</h2>
            <small>{c.detail}</small>
          </div>
        ))}
      </div>
      <div className="chips coachChecklist">
        {discoveryItems.map(([label, ok]) => (
          <span key={label} className={ok ? 'good' : 'warning'}>
            {ok ? '✓ ' : '○ '}
            {label}
          </span>
        ))}
      </div>
      <h3>Turn-linked feedback</h3>
      {!moments.length && <div className="empty">No flagged steps yet.</div>}
      {moments
        .slice(all ? 0 : -3)
        .reverse()
        .map((m) => (
          <div className="spread row" key={m.i}>
            <div>
              <b>{m.title}</b>
              <p>{m.advice}</p>
            </div>
            <button onClick={() => inspect(m.i)}>
              <Undo2 size={15} />
              Step {m.i + 1}
            </button>
          </div>
        ))}
      {moments.length > 3 && (
        <button onClick={() => setAll(!all)}>
          {all ? 'Show recent' : 'Show all ' + moments.length + ' notes'}
        </button>
      )}
    </section>
  )
}

export const Coaching = CoachingReport
