import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  MessageCircle,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { api, empty, display } from './api'
import { DecisionMap } from './DecisionMap'
import { ReviewQueue } from './ReviewQueue'
import { Governance } from './Governance'
import { Rescue } from './Rescue'
import { Navigation, Desk } from './Desk'
import '@fontsource-variable/outfit'
import { Replay, Evaluation } from './History'
import Voice from './Voice'
import { Catalog, Frame, Offer } from './Catalog'
import '@fontsource-variable/manrope'
import './App.css'

const rx = ['Unknown', 'Verified', 'Missing', 'Not required']
const blank = { needs: empty, log: [], source: '', confirmed: false, result: null }
const instructions = {
  Unknown: 'Ask if the customer has a current prescription or needs an eye test.',
  Missing: 'Confirm the prescription before recommending a frame.',
}

function guidance(session, comparison) {
  const { result, confirmed, needs, log } = session
  const last = log.at(-1)
  if (comparison)
    return {
      alert: true,
      title: 'This offer does not meet the customer’s requirements',
      detail: comparison.sample
        ? 'Sample case · Medium black rectangle, ₹2,500 maximum, delivery tomorrow. Prescription already verified.'
        : 'Review the checks below before presenting another frame.',
    }
  if (!confirmed) {
    if (last?.speaker === 'Associate' && last.warnings.length) {
      return { alert: true, title: 'Check the offer before proceeding', detail: last.warnings[0] }
    }
    return log.length
      ? {
          title: 'Review the customer’s preferences',
          detail: 'Make any corrections below, then check the catalog.',
        }
      : {
          title: 'Start with the customer’s request',
          detail: 'Type a request or load a sample conversation.',
        }
  }
  const detail =
    instructions[needs.rx] ||
    (result.eligible
      ? result.eligible + ' eligible frames, sorted by price.'
      : !needs.budget || !needs.size
        ? 'Confirm the missing detail with the customer.'
        : 'No exact match. Keep the confirmed limits until the customer agrees to a change.')
  return { title: result.action, detail }
}

function Action({ session, comparison }) {
  const { alert, title, detail } = guidance(session, comparison)
  return (
    <div className={alert ? 'action attention' : 'action'} aria-live="polite">
      <div className="eyebrow">
        <Sparkles size={18} />
        Next best action
      </div>
      <div className="advice">
        <h2>{title}</h2>
        <div>{detail}</div>
      </div>
    </div>
  )
}

function Review({ session, lib, edit, confirm, busy }) {
  const { needs, result } = session
  return (
    <fieldset disabled={busy} className="panel review">
      <h2>
        <SlidersHorizontal />
        Customer preferences
      </h2>
      {Object.entries(needs.excluded || {}).map(([field, values]) => (
        <div className="warning spread" key={field}>
          Exclude {field} · {values.join(', ')}
          <button
            onClick={() =>
              edit(
                'excluded',
                Object.fromEntries(Object.entries(needs.excluded).filter(([k]) => k !== field)),
              )
            }
          >
            Remove
          </button>
        </div>
      ))}
      <div className="fields">
        <label>
          Frame budget (₹)
          <input
            id="frame-limit"
            type="number"
            placeholder="Ask customer"
            min="1"
            max="1000000"
            value={needs.budget ?? ''}
            onChange={(e) => edit('budget', Number(e.target.value) || null)}
          />
        </label>
        {['size', 'shape', 'color', 'rx'].map((k) => (
          <label key={k}>
            {k === 'rx' ? 'Prescription status' : 'Frame ' + k}
            <select value={needs[k]} onChange={(e) => edit(k, e.target.value)}>
              {k !== 'rx' && <option value="">{k === 'size' ? 'Ask customer' : 'Any'}</option>}
              {(k === 'rx' ? rx : [...new Set([...lib.options[k], needs[k]].filter(Boolean))]).map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
        ))}
        <label>
          Delivery within (days)
          <input
            type="number"
            min="1"
            max="30"
            placeholder="Flexible"
            value={needs.max_days ?? ''}
            onChange={(e) => edit('max_days', Number(e.target.value) || null)}
          />
        </label>
      </div>
      <button className="primary full" disabled={busy} onClick={confirm}>
        <ShieldCheck size={18} />
        Confirm and check <ArrowRight size={17} />
      </button>
      {result && (
        <details>
          <summary>Exclusion reasons · {result.ms} ms</summary>
          {Object.entries(result.checks).map(([k, n]) => (
            <div className="spread" key={k}>
              {k}
              <b>{n}</b>
            </div>
          ))}
          <small>A frame can fail more than one check.</small>
        </details>
      )}
    </fieldset>
  )
}

function Thread({ log }) {
  const end = useRef(null)
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight
  }, [log])
  return (
    <div className="thread" ref={end}>
      {!log.length && (
        <div className="empty">Add a message to begin. Preferences carry over between turns.</div>
      )}
      {log.map((t, i) => (
        <div key={i} className="turn">
          <div className="line">
            <UserRound size={15} />
            <b>{t.speaker}</b>
            <small>Turn {i + 1}</small>
          </div>
          <div className="bubble">{t.text}</div>
          <div className="chips">
            {t.changes.map((c) => (
              <span key={c.field}>
                {c.field} · {display(c.field, c.after)}
              </span>
            ))}
          </div>
          {t.warnings.map((w) => (
            <div key={w} className="warning">
              {w}
            </div>
          ))}
          {t.mentions.length > 0 && <small>Check quoted prices: {t.mentions.join(', ')}</small>}
          {Object.entries(t.evidence).map(([k, v]) => (
            <small key={k}>
              {k} · “{v}”
            </small>
          ))}
          <small>
            {t.engine} · {t.elapsed_ms} ms
          </small>
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const [lib, setLib] = useState(null)
  const [events, setEvents] = useState([])
  const [sessionId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'session-' + Math.random().toString(36).slice(2),
  )
  const capture = useCallback(
    (snapshot, type, title, extra = {}) => {
      const time = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
      setEvents((list) => [...list.slice(-99), { snapshot, type, title, time, ...extra }])
      const lastTurn = type === 'Turn' ? snapshot.log.at(-1) : null
      api('replay', {
        session_id: sessionId,
        event_type: type,
        title,
        needs: snapshot.needs,
        action: snapshot.result?.action || null,
        status: extra.offer?.status || null,
        product_id: extra.offer?.product?.id || null,
        discount: Number(extra.discount) || 0,
        reasons: extra.offer?.reasons || [],
        engine: lastTurn?.engine || null,
        model_version: lastTurn && lastTurn.engine !== 'Rules' ? lastTurn.engine : null,
        elapsed_ms: lastTurn?.elapsed_ms ?? snapshot.result?.ms ?? null,
      }).catch(() => {})
    },
    [sessionId],
  )
  function restore(snapshot) {
    reset()
    setSession(snapshot)
  }
  const [page, setPage] = useState('Consultation')
  const [session, setSession] = useState(blank)
  const [text, setText] = useState('')
  const [speaker, setSpeaker] = useState('Customer')
  const [model, setModel] = useState(false)
  const [handsFree, setHandsFree] = useState(false)
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [comparison, setComparison] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [prefillOffer, setPrefillOffer] = useState(null)
  function forgetOffer() {
    setComparison(null)
    setChosen(null)
  }
  const [selected, setSelected] = useState(null)
  useEffect(() => {
    let active = true
    Promise.all([api('library'), api('catalog')])
      .then(async ([data, frames]) => {
        const first = await api('turn', { text: data.demo })
        if (active) {
          setLib({ ...data, frames })
          const initial = {
            ...blank,
            source: 'sample',
            needs: first.needs,
            log: [{ ...first, text: data.demo, speaker: 'Customer' }],
          }
          setSession(initial)
          capture(initial, 'Turn', 'Sample request')
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [capture])
  async function run(task) {
    setError('')
    setBusy(true)
    try {
      await task()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function reset() {
    forgetOffer()
    setSession(blank)
    setText('')
    setSpeaker('Customer')
    setError('')
    setPage('Consultation')
  }
  async function addTurn(message, prior, source) {
    const role = source ? 'Transcript' : speaker
    const response = await api('turn', {
      text: message,
      speaker: role,
      previous: prior.needs,
      use_model: model,
    })
    const keepCheck = role === 'Associate' && !response.warnings.length
    const next = {
      ...prior,
      needs: response.needs,
      confirmed: keepCheck && prior.confirmed,
      result: keepCheck ? prior.result : null,
      source: source || prior.source,
      log: [...prior.log, { ...response, text: message, speaker: role }],
    }
    forgetOffer()
    setSession(next)
    capture(
      next,
      'Turn',
      role + ' · ' + (response.warnings.length ? response.warnings.length + ' alerts' : response.engine),
    )
    return next
  }
  function send(message, source) {
    if ((!message.trim() && !source) || busy || recording) return
    run(async () => {
      if (source && source !== 'sample') message = (await api('transcripts/' + source)).text
      await addTurn(message, source ? blank : session, source)
      setText('')
    })
  }
  function choose(id) {
    if (!id) return reset()
    if (id === 'sample') return send(lib.demo, id)
    send('', id)
  }
  function edit(k, v) {
    forgetOffer()
    setSession({ ...session, needs: { ...session.needs, [k]: v }, confirmed: false, result: null })
  }
  function confirm() {
    const invalid = document.querySelector('.fields input:invalid')
    if (invalid) {
      invalid.reportValidity()
      return
    }
    run(async () => {
      const result = await api('check', session.needs)
      const reviewed = { ...session, result, confirmed: true }
      forgetOffer()
      setSession(reviewed)
      capture(reviewed, 'Catalog check', result.action)
    })
  }
  function example() {
    run(async () => {
      const request = lib.demo + ' Delivery tomorrow.'
      const first = await api('turn', { text: request, speaker: 'Customer' })
      const needs = { ...first.needs, rx: 'Verified' }
      const risky = lib.frames
        .filter(
          (p) =>
            p.size === needs.size &&
            p.color === needs.color &&
            p.shape === needs.shape &&
            p.price > needs.budget &&
            p.days > needs.max_days,
        )
        .sort((a, b) => a.stock - b.stock || a.price - b.price)[0]
      if (!risky) throw new Error('No suitable example in the current catalog.')
      const quote = 'This frame costs ₹' + risky.price + '. Delivery tomorrow.'
      const [second, offer] = await Promise.all([
        api('turn', { previous: needs, speaker: 'Associate', text: quote }),
        api('offer', { product_id: risky.id, needs }),
      ])
      const initial = {
        ...blank,
        needs,
        source: 'sample',
        log: [{ ...first, speaker: 'Customer', text: request }],
      }
      const snapshot = {
        ...initial,
        log: [...initial.log, { ...second, speaker: 'Associate', text: quote }],
      }
      capture(initial, 'Turn', 'Sample · prescription verified')
      capture(snapshot, 'Turn', 'Associate · price and delivery')
      capture(snapshot, 'Offer', risky.name + ' · ' + offer.status, { offer, discount: 0 })
      reset()
      setSession(snapshot)
      setComparison({ ...offer, sample: true })
    })
  }
  function replace(frame) {
    run(async () => {
      const checked = await api('offer', { product_id: frame.id, needs: session.needs })
      capture(session, 'Offer', frame.name + ' · ' + checked.status, { offer: checked, discount: 0 })
      if (checked.status !== 'Eligible') {
        setComparison(checked)
        return
      }
      setChosen(frame)
      setComparison(null)
    })
  }
  if (!lib)
    return (
      <main>
        <section className="panel">
          {error ? (
            <>
              <h2>Couldn’t reach the local service</h2>
              <p className="empty">{error}. Restart Caralays with the project launcher, then retry.</p>
              <button onClick={() => window.location.reload()}>Retry</button>
            </>
          ) : (
            'Opening Caralays…'
          )}
        </section>
      </main>
    )
  return (
    <>
      <Navigation
        page={page}
        setPage={setPage}
        locked={busy || recording}
        source={lib.source}
        reset={reset}
      />
      <main>
        {error && (
          <div role="alert" className="warning">
            {error}
          </div>
        )}
        {page === 'Replay' && (
          <Replay events={events} restore={restore} clear={() => setEvents([])} sessionId={sessionId} />
        )}
        {page === 'Evaluate' && (
          <Evaluation frames={lib.frames} source={lib.source} policyVersion={lib.policy_version} />
        )}
        {page === 'Evaluate' && lib.source === 'Practice catalog' && <ReviewQueue lib={lib} />}
        {page === 'Catalog' && <Catalog frames={lib.frames} select={setSelected} />}
        {page === 'Governance' && <Governance session={session} prefillOffer={prefillOffer} />}
        {page === 'Consultation' && (
          <>
            <Desk
              session={session}
              lib={lib}
              locked={busy || recording}
              example={example}
              viewCatalog={() => setPage('Catalog')}
            />
            {chosen ? (
              <div role="status" className="action">
                <div className="eyebrow">Offer checked</div>
                <div className="advice">
                  <h2>
                    {chosen.name} · ₹{chosen.price}
                  </h2>
                  Ready to show the customer. No order placed.
                </div>
              </div>
            ) : (
              <Action session={session} comparison={comparison} />
            )}
            {comparison && (
              <Rescue
                key={comparison.product.id}
                decision={comparison}
                locked={busy || recording}
                replace={replace}
                select={setSelected}
                close={() => setComparison(null)}
              />
            )}
            <fieldset className="grid" disabled={busy}>
              <section className="panel talk">
                <div className="spread">
                  <h2>
                    <MessageCircle />
                    Conversation
                  </h2>
                  <select
                    disabled={recording}
                    aria-label="Load conversation"
                    value={session.source}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">New session</option>
                    <option value="sample">Sample request</option>
                    {lib.ids.map((id) => (
                      <option value={id} key={id}>
                        Transcript {id}
                      </option>
                    ))}
                  </select>
                </div>
                <Thread log={session.log} />
                <div className="composer">
                  <textarea
                    aria-label="Message"
                    placeholder={
                      speaker === 'Customer'
                        ? 'Add the next customer request…'
                        : 'Enter the price, discount or delivery promise…'
                    }
                    value={text}
                    maxLength={20000}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        send(text)
                      }
                    }}
                  />
                  <div className="spread">
                    <select
                      disabled={recording}
                      aria-label="Speaker"
                      value={speaker}
                      onChange={(e) => setSpeaker(e.target.value)}
                    >
                      <option>Customer</option>
                      <option>Associate</option>
                    </select>
                    <div className="line">
                      {lib.voice && (
                        <Voice
                          live={handsFree}
                          session={session}
                          submit={addTurn}
                          onBusy={setRecording}
                          onError={setError}
                          append={(words) => setText((v) => (v + ' ' + words).trim())}
                        />
                      )}
                      <button
                        className="primary"
                        aria-label="Send message"
                        disabled={recording || !text.trim()}
                        onClick={() => send(text)}
                      >
                        <Send size={16} />
                      </button>
                    </div>
                  </div>
                </div>
                {lib.voice && (
                  <>
                    <label className="line">
                      <input
                        type="checkbox"
                        checked={handsFree}
                        disabled={recording}
                        onChange={(e) => setHandsFree(e.target.checked)}
                      />
                      Hands-free turns
                    </label>
                    <small className={recording ? 'listening' : ''}>
                      {recording
                        ? 'Microphone active or finishing · '
                        : 'Get consent before recording. '}
                      {handsFree
                        ? 'Pauses submit local turns as ' +
                          speaker +
                          ' for up to 3 minutes. Stop to switch speakers.'
                        : 'Review up to 30 seconds of local dictation before sending.'}
                    </small>
                  </>
                )}
                {lib.model ? (
                  <label className="line">
                    <input
                      type="checkbox"
                      disabled={recording}
                      checked={model}
                      onChange={(e) => setModel(e.target.checked)}
                    />
                    Use local {lib.model} for new turns
                  </label>
                ) : (
                  <small>
                    {lib.hosted
                      ? 'Public demo · Use fictional details only'
                      : 'Rule-based extraction · Review before confirming'}
                  </small>
                )}
              </section>
              <Review
                session={session}
                lib={lib}
                edit={edit}
                confirm={confirm}
                busy={busy || recording}
              />
            </fieldset>
            <DecisionMap session={session} comparison={comparison} chosen={chosen} />
            {busy && <p role="status">Checking details…</p>}
            {!recording && session.result && session.result.matches.length > 0 && (
              <>
                <div className="spread heading">
                  <h2>
                    <Check />
                    Matching frames
                  </h2>
                  <button onClick={() => setPage('Catalog')}>
                    View catalog
                    <ChevronRight size={16} />
                  </button>
                </div>
                <div className="frames picks">
                  {session.result.matches.map((item) => (
                    <Frame key={item.id} item={item} select={setSelected} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
        <footer>
          Simulated stock and delivery · Frame prices only
          {lib.hosted && ' · Public demo, use fictional details only'}
        </footer>
        {selected && (
          <Offer
            compare={(answer) => {
              setSelected(null)
              setPage('Consultation')
              setChosen(null)
              setComparison(answer)
              window.scrollTo(0, 0)
            }}
            item={selected}
            needs={session.needs}
            close={() => setSelected(null)}
            requestApproval={(product, disc) => {
              setPrefillOffer({ product, discount: disc })
              setSelected(null)
              setPage('Governance')
            }}
            record={(offer, discount) =>
              capture(session, 'Offer', offer.product.name + ' · ' + offer.status, { offer, discount })
            }
          />
        )}
      </main>
    </>
  )
}
