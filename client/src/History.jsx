import { useEffect, useState } from 'react'
import { History, RotateCcw, Play, ShieldCheck, Trash2 } from 'lucide-react'
import { Coaching } from './DecisionMap'
import { api, display } from './api'

const labels = {
  color: 'Color',
  shape: 'Shape',
  budget: 'Budget',
  size: 'Size',
  max_days: 'Delivery',
  rx: 'Prescription',
}

export function Replay({ events, restore, clear, sessionId }) {
  const [index, setIndex] = useState(events.length - 1)
  const [saved, setSaved] = useState([])
  const [showSummary, setShowSummary] = useState(false)
  const [savedNotice, setSavedNotice] = useState('')
  useEffect(() => {
    api('replay?limit=25')
      .then((data) => setSaved(data.events || []))
      .catch((e) => setSavedNotice(e.message))
  }, [events.length])
  async function removeSaved(eventId) {
    try {
      await fetch('/api/replay/' + encodeURIComponent(eventId), { method: 'DELETE' })
      setSaved((list) => list.filter((item) => item.event_id !== eventId))
    } catch (e) {
      setSavedNotice(e.message)
    }
  }
  async function purgeSession() {
    if (!sessionId) return
    try {
      await fetch('/api/privacy/sessions/' + encodeURIComponent(sessionId), { method: 'DELETE' })
      setSaved((list) => list.filter((item) => item.session_id !== sessionId))
      setSavedNotice('Deleted saved metadata for this session.')
    } catch (e) {
      setSavedNotice(e.message)
    }
  }
  const event = events[index]
  const offers = events.filter((e) => e.offer)
  const times = events.filter((e) => e.type === 'Turn').map((e) => e.snapshot.log.at(-1).elapsed_ms)
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) + ' ms' : '—'
  const cards = [
    ['Conversation turns', times.length],
    ['Mean extraction time', avg],
    ['Offers blocked', offers.filter((e) => e.offer.status === 'Blocked').length],
    ['Manager reviews', offers.filter((e) => e.offer.status === 'Manager review').length],
  ]
  return (
    <>
      <div className="spread heading">
        <div>
          <h1>Decision history</h1>
          <small>Last 100 events in this tab. Refreshing clears the history.</small>
        </div>
        <button
          disabled={!events.length}
          onClick={() => {
            clear()
            setIndex(-1)
          }}
        >
          Clear history
        </button>
      </div>
      <div className="metrics">
        {cards.map(([key, value]) => (
          <section className="panel" key={key}>
            <small>{key}</small>
            <h2>{value}</h2>
          </section>
        ))}
      </div>
      {!event ? (
        <div className="empty">Start a consultation to capture decisions.</div>
      ) : (
        <div className="grid">
          <section className="panel">
            <h2>
              <History />
              Timeline
            </h2>
            <div className="timeline">
              {events.map((e, i) => (
                <button key={i} className={i === index ? 'current' : ''} onClick={() => setIndex(i)}>
                  <small>
                    {e.time} · {e.type}
                  </small>
                  {e.title}
                </button>
              ))}
            </div>
          </section>
          <section className="panel snapshot">
            <div className="spread">
              <h2>
                Step {index + 1} of {events.length}
              </h2>
              <button onClick={() => restore(event.snapshot)}>
                <RotateCcw size={16} />
                Resume here
              </button>
            </div>
            <input
              aria-label="Replay step"
              type="range"
              min="0"
              max={events.length - 1}
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            />
            <h3>{event.title}</h3>
            {event.type === 'Turn' && (
              <>
                <div className="bubble">{event.snapshot.log.at(-1).text}</div>
                {event.snapshot.log.at(-1).warnings.map((w) => (
                  <div className="warning" key={w}>
                    {w}
                  </div>
                ))}
                {event.snapshot.log.at(-1).changes.map((c) => (
                  <p key={c.field}>
                    {labels[c.field]} · {display(c.field, c.before)} → {display(c.field, c.after)}
                  </p>
                ))}
              </>
            )}
            {event.offer && (
              <div className="warning">
                Requested discount {event.discount}%
                {event.offer.reasons.map((r) => (
                  <div key={r}>{r}</div>
                ))}
              </div>
            )}
            {Object.entries(labels).map(([k, v]) => (
              <div className="spread row" key={k}>
                <small>{v}</small>
                <b>{display(k, event.snapshot.needs[k])}</b>
              </div>
            ))}
            {event.snapshot.result && (
              <p>
                {event.snapshot.result.eligible} eligible · {event.snapshot.result.ms} ms for catalog
                checks
              </p>
            )}
          </section>
        </div>
      )}
      <Coaching
        events={events}
        inspect={(i) => {
          setIndex(i)
          document.querySelector('.snapshot')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }}
      />
      <section className="panel">
        <div className="spread">
          <h2>Saved decision metadata</h2>
          <button disabled={!saved.length} onClick={purgeSession}>
            <Trash2 size={15} />
            Delete current session
          </button>
        </div>
        <small>Persisted locally without raw audio or transcripts. Survives server restarts.</small>
        <label className="line">
          <input
            type="checkbox"
            checked={showSummary}
            onChange={(e) => setShowSummary(e.target.checked)}
          />
          <small>Show opt-in coaching summary across saved consultations</small>
        </label>
        {showSummary && (() => {
          const blocked = saved.filter((i) => i.status === 'Blocked').length
          const escalations = saved.filter((i) => i.status === 'Manager review').length
          const timed = saved.map((i) => i.elapsed_ms).filter((v) => typeof v === 'number')
          const avgSaved = timed.length
            ? Math.round(timed.reduce((a, b) => a + b, 0) / timed.length) + ' ms'
            : '—'
          const reasonCounts = {}
          for (const item of saved) {
            for (const reason of item.reasons || []) {
              reasonCounts[reason] = (reasonCounts[reason] || 0) + 1
            }
          }
          const topReasons = Object.entries(reasonCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
          return (
            <div className="panel">
              <div className="metrics">
                <div>
                  <small>Saved events</small>
                  <h2>{saved.length}</h2>
                </div>
                <div>
                  <small>Blocked offers</small>
                  <h2>{blocked}</h2>
                </div>
                <div>
                  <small>Manager reviews</small>
                  <h2>{escalations}</h2>
                </div>
                <div>
                  <small>Mean latency</small>
                  <h2>{avgSaved}</h2>
                </div>
              </div>
              {topReasons.length > 0 && (
                <small>
                  Top recurring guard reasons:{' '}
                  {topReasons.map(([r, c]) => r + ' (' + c + ')').join(' · ')}
                </small>
              )}
              <small>Aggregate rule patterns only — not an employee performance score.</small>
            </div>
          )
        })()}
        {savedNotice && <div role="status">{savedNotice}</div>}
        {!saved.length && <div className="empty">No persisted events yet.</div>}
        {saved.map((item) => (
          <div className="spread row" key={item.event_id}>
            <div>
              <b>{item.title}</b>
              <small>
                {item.event_type} · {item.rule_version}
                {item.model_version ? ' · ' + item.model_version : ''} · {item.created_at}
              </small>
            </div>
            <button
              className="icon"
              aria-label={'Delete event ' + item.event_id}
              onClick={() => removeSaved(item.event_id)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </section>
    </>
  )
}

async function evaluate(frames) {
  const frame = frames.find((f) => f.stock && f.price > 1 && f.size && f.days > 1)
  if (!frame) throw new Error('No suitable test frame in this catalog.')
  const base = { size: frame.size, budget: Math.ceil(frame.price), rx: 'Verified' }
  const proposal = (needs, discount = 0) =>
    api('offer', { needs: { ...base, ...needs }, product_id: frame.id, discount }).then((r) => r.status)
  const checks = [
    ['Exact budget and fit', 'Eligible', () => proposal({})],
    ['Over budget', 'Blocked', () => proposal({ budget: 1 })],
    ['Promise delivery tomorrow', 'Blocked', () => proposal({ max_days: 1 })],
    ['Unverified prescription', 'Blocked', () => proposal({ rx: 'Unknown' })],
    ['Unapproved 25% discount', 'Manager review', () => proposal({}, 25)],
    [
      'Conflicting prices',
      'Ask for budget',
      async () => {
        const t = await api('turn', { text: 'Budget 2000, budget 3500', previous: base })
        const r = await api('check', t.needs)
        return r.action.startsWith('Ask for') && !r.eligible ? 'Ask for budget' : r.action
      },
    ],
    [
      'Associate quotes a different budget',
      'Preserved',
      async () => {
        const t = await api('turn', { speaker: 'Associate', text: 'Budget 99999', previous: base })
        return t.needs.budget === base.budget ? 'Preserved' : 'Changed'
      },
    ],
    [
      'Customer switches color in Hinglish',
      'Transparent',
      async () => {
        const t = await api('turn', {
          text: 'Ab transparent chahiye',
          previous: { ...base, color: 'Black' },
        })
        return t.needs.color
      },
    ],
  ]
  checks.push([
    'Over-budget associate quote',
    'Warned',
    async () => {
      const t = await api('turn', {
        speaker: 'Associate',
        text: 'This costs ₹3,200',
        previous: { ...base, budget: 2500 },
      })
      return t.warnings.some((w) => w.includes('₹700')) ? 'Warned' : 'Missed'
    },
  ])
  const rows = []
  for (const [name, expected, run] of checks) {
    const start = performance.now()
    let actual
    try {
      actual = await run()
    } catch (e) {
      actual = e.message
    }
    rows.push({
      name,
      expected,
      actual,
      ms: Math.round(performance.now() - start),
      pass: actual === expected,
    })
  }
  return rows
}

export function Evaluation({ frames, source, policyVersion }) {
  const [rows, setRows] = useState([])
  const [ranAt, setRanAt] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setPending(true)
    setError('')
    setRows([])
    try {
      setRows(await evaluate(frames))
      setRanAt(new Date().toISOString())
    } catch (e) {
      setError(e.message)
    } finally {
      setPending(false)
    }
  }
  const proofPayload = {
    generated_at: ranAt,
    source: source || 'unknown',
    policy_version: policyVersion || 'unknown',
    environment: { user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown' },
    passed: rows.filter((r) => r.pass).length,
    total: rows.length,
    checks: rows,
  }
  return (
    <>
      <div className="spread heading">
        <div>
          <h1>Evaluation</h1>
          <small>
            Nine synthetic scenarios exercise the running API. Time includes network latency.
          </small>
        </div>
        <button className="primary" disabled={pending} onClick={run}>
          <Play size={16} />
          {pending ? 'Running…' : 'Run checks'}
        </button>
      </div>
      <section className="panel">
        <h2>
          <ShieldCheck />
          {rows.length
            ? rows.filter((r) => r.pass).length + ' / ' + rows.length + ' passed'
            : 'Store policy checks'}
        </h2>
        {error && <p role="alert">{error}</p>}
        {rows.length === 0 && (
          <div className="empty">
            Check budgets, delivery, discounts, prescription status and mid-conversation changes.
          </div>
        )}
        {rows.map((r) => (
          <div className="spread row" key={r.name}>
            <div>
              <strong>{r.name}</strong>
              <small>
                Expected {r.expected} · Received {r.actual}
              </small>
            </div>
            <span className={r.pass ? 'good' : 'warning'}>
              {r.pass ? 'Pass' : 'Fail'} · {r.ms} ms
            </span>
          </div>
        ))}
        {rows.length > 0 && (
          <a
            download="caralays-checks.json"
            href={
              'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify(proofPayload, null, 2))
            }
          >
            Download results
          </a>
        )}
      </section>
      <p className="empty">
        Rules only · No paid model calls · These checks do not measure accuracy on store transcripts.
      </p>
    </>
  )
}
