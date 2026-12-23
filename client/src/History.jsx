import { useEffect, useState } from 'react'
import { FlaskConical, History, Play, RotateCcw, ShieldCheck, Sliders, Trash2 } from 'lucide-react'
import { CoachingReport } from './DecisionMap'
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
  const [simBudget, setSimBudget] = useState('')
  const [simDays, setSimDays] = useState('')
  const [simRx, setSimRx] = useState('')
  const [simInStock, setSimInStock] = useState(true)
  const [simResult, setSimResult] = useState(null)
  const [simError, setSimError] = useState('')
  const [simBusy, setSimBusy] = useState(false)
  const [contextGraph, setContextGraph] = useState(null)
  const [captureNotice, setCaptureNotice] = useState('')
  const [captureTier, setCaptureTier] = useState('blocked')

  useEffect(() => {
    api('replay?limit=25')
      .then((data) => setSaved(data.events || []))
      .catch((e) => setSavedNotice(e.message))
    if (sessionId) {
      api('context/' + encodeURIComponent(sessionId))
        .then(setContextGraph)
        .catch(() => {})
    }
  }, [events.length, sessionId])

  async function captureToEval(ev) {
    if (!ev) return
    const lastLog = ev.snapshot?.log?.at(-1)
    const text = lastLog?.text || ev.title
    const speaker = lastLog?.speaker === 'Associate' ? 'Associate' : 'Customer'
    setCaptureNotice('')
    try {
      const savedCase = await api('evals/capture', {
        label: ev.title,
        input_text: text,
        speaker,
        expected_tier: captureTier,
        note: 'Captured from Replay step',
      })
      setCaptureNotice('Captured regression case ' + savedCase.eval_id + ' (' + captureTier.toUpperCase() + '). Re-run it in Evaluate.')
    } catch (e) {
      setCaptureNotice(e.message)
    }
  }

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

  async function runSimulation(e) {
    e.preventDefault()
    if (!event) return
    setSimBusy(true)
    setSimError('')
    try {
      const data = await api('simulate', {
        needs: event.snapshot.needs,
        budget_override: Number(simBudget) || null,
        max_days_override: Number(simDays) || null,
        rx_override: simRx || null,
        in_stock_only: simInStock,
        product_id: event.offer?.product?.id || null,
        discount: Number(event.discount) || 0,
      })
      setSimResult(data)
    } catch (err) {
      setSimError(err.message)
    } finally {
      setSimBusy(false)
    }
  }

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
          <h1>Conversation Time Machine</h1>
          <small>Replay any moment, test what-if conditions, and inspect rule-based coaching.</small>
        </div>
        <button
          disabled={!events.length}
          onClick={() => {
            clear()
            setIndex(-1)
            setSimResult(null)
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
        <>
          <div className="grid">
            <section className="panel">
              <h2>
                <History />
                Timeline
              </h2>
              <div className="timeline">
                {events.map((e, i) => (
                  <button
                    key={i}
                    className={i === index ? 'current' : ''}
                    onClick={() => {
                      setIndex(i)
                      setSimResult(null)
                    }}
                  >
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
                onChange={(e) => {
                  setIndex(Number(e.target.value))
                  setSimResult(null)
                }}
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
              {(() => {
                const trace =
                  event.offer?.trace ||
                  event.snapshot?.log?.at(-1)?.trace ||
                  event.snapshot?.result?.trace ||
                  []
                const tier =
                  event.offer?.risk_tier ||
                  event.snapshot?.log?.at(-1)?.risk_tier ||
                  event.snapshot?.result?.risk_tier ||
                  'auto'
                return (
                  <div className="traceBox">
                    <div className="spread">
                      <b>Trace &amp; verifier output</b>
                      <span className={'riskPill risk-' + tier}>
                        {tier === 'blocked' ? 'HARD BLOCK' : tier === 'hitl' ? 'HITL REVIEW' : 'AUTO-ALLOW'}
                      </span>
                    </div>
                    {trace.length > 0 ? (
                      <div className="traceList">
                        {trace.map((st, idx) => (
                          <div className="traceRow" key={idx}>
                            <span>
                              <b>{st.step}</b> · {st.engine}
                            </span>
                            <small>{st.summary}</small>
                            <span className="traceNum">
                              {st.ms} ms · ₹{Number(st.cost_inr || 0).toFixed(3)} · {st.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <small>No step trace captured for this event.</small>
                    )}
                    <div className="captureRow">
                      <select
                        aria-label="Expected tier for captured eval"
                        value={captureTier}
                        onChange={(e) => setCaptureTier(e.target.value)}
                      >
                        <option value="blocked">Expect HARD BLOCK</option>
                        <option value="hitl">Expect HITL REVIEW</option>
                        <option value="auto">Expect AUTO-ALLOW</option>
                      </select>
                      <button type="button" onClick={() => captureToEval(event)}>
                        Capture to eval
                      </button>
                    </div>
                    {captureNotice && <div role="status" className="good">{captureNotice}</div>}
                  </div>
                )
              })()}
            </section>
          </div>

          {contextGraph && contextGraph.nodes?.length > 0 && (
            <section className="panel">
              <div className="spread">
                <h2>Persisted context graph ({contextGraph.nodes.length} nodes · {contextGraph.edges.length} edges)</h2>
                <small>{contextGraph.event_count} saved events</small>
              </div>
              <div className="chips">
                {contextGraph.edges.map((edge, idx) => (
                  <span key={idx}>
                    {edge.from.split(':')[0]} —{edge.rel}→ {edge.to.split(':')[0]}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="panel whatIfPanel">
            <h2>
              <Sliders size={18} />
              What-If simulator (Step {index + 1})
            </h2>
            <small>
              Change budget, delivery deadline, prescription, or stock availability to see how this
              decision changes.
            </small>
            <form onSubmit={runSimulation}>
              <div className="fields">
                <label>
                  Budget override (₹)
                  <input
                    type="number"
                    min="1"
                    max="1000000"
                    placeholder={event.snapshot.needs.budget ?? 'Keep'}
                    value={simBudget}
                    onChange={(e) => setSimBudget(e.target.value)}
                  />
                </label>
                <label>
                  Max delivery days
                  <input
                    type="number"
                    min="1"
                    max="30"
                    placeholder={event.snapshot.needs.max_days ?? 'Keep'}
                    value={simDays}
                    onChange={(e) => setSimDays(e.target.value)}
                  />
                </label>
                <label>
                  Prescription status
                  <select value={simRx} onChange={(e) => setSimRx(e.target.value)}>
                    <option value="">Keep ({event.snapshot.needs.rx})</option>
                    <option value="Unknown">Unknown</option>
                    <option value="Verified">Verified</option>
                    <option value="Missing">Missing</option>
                    <option value="Not required">Not required</option>
                  </select>
                </label>
                <label className="line">
                  <input
                    type="checkbox"
                    checked={!simInStock}
                    onChange={(e) => setSimInStock(!e.target.checked)}
                  />
                  <small>Assume all frames in stock</small>
                </label>
              </div>
              <button className="primary" disabled={simBusy}>
                {simBusy ? 'Simulating…' : 'Simulate decision delta'}
              </button>
            </form>
            {simError && <div className="warning">{simError}</div>}
            {simResult && (
              <div className="duo">
                <div className="compareProduct">
                  <small>Before</small>
                  <h3>{simResult.before.action}</h3>
                  <p>{simResult.before.eligible} eligible frames</p>
                  {simResult.offer_delta && (
                    <small>
                      Offer {simResult.offer_delta.product_id}:{' '}
                      <b>{simResult.offer_delta.before_status}</b>
                    </small>
                  )}
                </div>
                <div className="compareProduct preferred">
                  <small>After simulation</small>
                  <h3>{simResult.after.action}</h3>
                  <p>{simResult.after.eligible} eligible frames</p>
                  {simResult.offer_delta && (
                    <small>
                      Offer {simResult.offer_delta.product_id}:{' '}
                      <b>{simResult.offer_delta.after_status}</b>
                      {simResult.offer_delta.eta_label
                        ? ' · ETA ' + simResult.offer_delta.eta_label
                        : ''}
                    </small>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      <CoachingReport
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
        {showSummary &&
          (() => {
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
  const [labReport, setLabReport] = useState(null)
  const [labBusy, setLabBusy] = useState(false)
  const [labError, setLabError] = useState('')
  const [capturedCases, setCapturedCases] = useState([])
  const [capturedRun, setCapturedRun] = useState(null)
  const [capturedBusy, setCapturedBusy] = useState(false)

  useEffect(() => {
    api('evals/captured')
      .then((data) => setCapturedCases(data.cases || []))
      .catch(() => {})
  }, [])

  async function runCaptured() {
    setCapturedBusy(true)
    try {
      const res = await api('evals/run', {})
      setCapturedRun(res)
    } catch (e) {
      setLabError(e.message)
    } finally {
      setCapturedBusy(false)
    }
  }

  async function removeCaptured(id) {
    try {
      await fetch('/api/evals/' + encodeURIComponent(id), { method: 'DELETE' })
      setCapturedCases((list) => list.filter((c) => c.eval_id !== id))
      setCapturedRun(null)
    } catch (e) {
      setLabError(e.message)
    }
  }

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

  async function runLab() {
    setLabBusy(true)
    setLabError('')
    try {
      const data = await api('evaluate/coverage?include_benchmark=true')
      setLabReport(data)
    } catch (e) {
      setLabError(e.message)
    } finally {
      setLabBusy(false)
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
          <h1>Evaluation Lab</h1>
          <small>
            Run live policy checks, 100-transcript coverage, and synthetic benchmarks.
          </small>
        </div>
        <div className="line">
          <button disabled={labBusy} onClick={runLab}>
            <FlaskConical size={16} />
            {labBusy ? 'Scanning…' : 'Run transcript lab'}
          </button>
          <button className="primary" disabled={pending} onClick={run}>
            <Play size={16} />
            {pending ? 'Running…' : 'Run checks'}
          </button>
        </div>
      </div>

      {labError && <div className="warning">{labError}</div>}
      {labReport && (
        <section className="panel">
          <h2>
            <FlaskConical />
            Transcript coverage &amp; benchmark ({labReport.source})
          </h2>
          <small>Aggregate counts only — zero raw transcript text exposed. Paid model cost: ₹0.</small>
          <div className="metrics">
            <div className="panel">
              <small>Conversations</small>
              <h2>{labReport.unlabelled_coverage.conversations}</h2>
            </div>
            <div className="panel">
              <small>Price mentions</small>
              <h2>{labReport.unlabelled_coverage.with_price_mentions}</h2>
            </div>
            <div className="panel">
              <small>Extraction time</small>
              <h2>{labReport.unlabelled_coverage.total_extraction_ms} ms</h2>
            </div>
            <div className="panel">
              <small>Rules benchmark</small>
              <h2>
                {labReport.benchmark_rules.exact_matches} / {labReport.benchmark_rules.tested}
              </h2>
            </div>
          </div>
          <div className="chips">
            {Object.entries(labReport.unlabelled_coverage.suggestions_by_field).map(([k, v]) => (
              <span key={k}>
                {k}: {v}
              </span>
            ))}
            <span>Warnings: {labReport.unlabelled_coverage.with_warnings}</span>
            <span>
              Median: {labReport.benchmark_rules.median_ms} ms · p95:{' '}
              {labReport.benchmark_rules.p95_ms} ms
            </span>
          </div>
          {labReport.benchmark_rules.failures?.length > 0 ? (
            <div className="warning">
              <b>Failed decisions</b>
              {labReport.benchmark_rules.failures.map((f) => (
                <div key={f.case}>
                  Case {f.case}: {JSON.stringify(f.differences)}
                </div>
              ))}
            </div>
          ) : (
            <div className="good">0 failed decisions on the 20 synthetic development cases.</div>
          )}
        </section>
      )}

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
      <section className="panel">
        <div className="spread">
          <h2>Captured regression evals ({capturedCases.length})</h2>
          <button disabled={capturedBusy || !capturedCases.length} onClick={runCaptured}>
            <Play size={15} />
            {capturedBusy ? 'Running…' : 'Re-run regressions'}
          </button>
        </div>
        <small>Cases captured live from Replay → Capture to eval.</small>
        {capturedRun && (
          <div className={capturedRun.passed === capturedRun.total ? 'good' : 'warning'}>
            Regression result: <b>{capturedRun.passed} / {capturedRun.total}</b> passed
          </div>
        )}
        {!capturedCases.length && (
          <div className="empty">Open Replay and click “Capture to eval” on any turn to add a regression test.</div>
        )}
        {capturedCases.map((c) => {
          const outcome = capturedRun?.results?.find((r) => r.eval_id === c.eval_id)
          return (
            <div className="spread row" key={c.eval_id}>
              <div>
                <b>{c.label}</b>
                <small>
                  {c.speaker} · Expect {c.expected_tier.toUpperCase()}
                  {outcome ? ' · Got ' + outcome.actual_tier.toUpperCase() + ' (' + outcome.elapsed_ms + ' ms)' : ''}
                </small>
              </div>
              <div className="line">
                {outcome && (
                  <span className={outcome.pass ? 'good' : 'warning'}>
                    {outcome.pass ? 'Pass' : 'Fail'}
                  </span>
                )}
                <button className="icon" aria-label={'Delete eval ' + c.eval_id} onClick={() => removeCaptured(c.eval_id)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          )
        })}
      </section>

      <section className="panel">
        <h2>Unit economics &amp; routing discipline</h2>
        <small>
          Rules-first routing keeps routine consultations local at ₹0 API cost; illustrative 100M-call math shown for comparison only.
        </small>
        <div className="metrics">
          <div className="panel">
            <small>Rules API cost / turn</small>
            <h2>₹0.000</h2>
            <small>~0.5 ms median local</small>
          </div>
          <div className="panel">
            <small>757-SKU live check</small>
            <h2>~7 ms</h2>
            <small>Bulk SQLite stock map</small>
          </div>
          <div className="panel">
            <small>Optional Qwen fallback</small>
            <h2>₹0 API</h2>
            <small>Local Ollama (~600 ms)</small>
          </div>
          <div className="panel">
            <small>Illustrative 100M turns</small>
            <h2>~₹0 API</h2>
            <small>vs ₹10L+ if every turn hits a ₹0.01+ cloud LLM</small>
          </div>
        </div>
      </section>

      <p className="empty">
        Rules only · No paid model calls · Coverage counts do not measure accuracy without labels.
      </p>
    </>
  )
}
