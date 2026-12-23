import { useState } from 'react'
import { ChevronDown, GitFork, Undo2 } from 'lucide-react'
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

export function DecisionMap({ session, comparison, chosen }) {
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
  return (
    <details className="map panel">
      <summary>
        <GitFork size={18} />
        How this decision was made
        <ChevronDown size={17} />
      </summary>
      <p>Select a preference to trace it back to the customer’s words or a manual entry.</p>
      <div className="nodes">
        {Object.entries(fields).map(([key, label]) => (
          <button key={key} aria-pressed={key === focus} onClick={() => setFocus(key)}>
            <small>{label}</small>
            <b>{display(key, session.needs[key])}</b>
          </button>
        ))}
      </div>
      <div className="proof">
        <b>{evidence?.source || 'Still to confirm'}</b>
        {evidence?.text && <div>“{evidence.text}”</div>}
        {session.needs.excluded?.[focus] && <p>Excluded {session.needs.excluded[focus].join(', ')}</p>}
      </div>
      <div className="flow">
        <div>Staff review</div>
        <span>→</span>
        <div>Fit, price and stock checks</div>
        <span>→</span>
        <div>{outcome}</div>
      </div>
      {comparison && <p>{comparison.reasons.join(' · ')}</p>}
      {result && (
        <p>
          {result.eligible} eligible · {result.matches.length} shown · {result.ms} ms for rule checks
        </p>
      )}
    </details>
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

export function Coaching({ events, inspect }) {
  const moments = events
    .map((event, i) => ({ i, advice: suggestion(event), title: event.title }))
    .filter((m) => m.advice)
  const [all, setAll] = useState(false)
  return (
    <section className="panel coaching">
      <h2>Coaching notes</h2>
      <p>Based on flagged turns and offer checks in this tab. Select a step to inspect it.</p>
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
