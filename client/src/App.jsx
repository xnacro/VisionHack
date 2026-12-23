import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronRight,
  Columns2,
  MessageCircle,
  Send,
  ShieldAlert,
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
import { CompareDialog } from './CompareDialog'
import { Navigation, Desk } from './Desk'
import '@fontsource-variable/outfit'
import { Replay, Evaluation } from './History'
import Voice from './Voice'
import { Catalog, Offer } from './Catalog'
import '@fontsource-variable/manrope'
import './App.css'

const rx = ['Unknown', 'Verified', 'Missing', 'Not required']
const emptyCtx = {
  purpose: '',
  screen_hours: null,
  product_type: '',
  lens_coating: '',
  power_mention: '',
}
const blank = { needs: empty, log: [], source: '', confirmed: false, result: null, context: emptyCtx }
function guidance(session, comparison, candidateCount = 0, cheapestPrice = null) {
  const { result, needs, log, context } = session
  const last = log.at(-1)
  const deadline = formatEtaDate(needs.max_days)
  const parts = [
    needs.budget ? '₹' + Number(needs.budget).toLocaleString('en-IN') + ' budget' : '',
    needs.color ? needs.color + ' frame' : '',
    needs.shape || '',
    needs.size ? needs.size + ' fit' : '',
    context?.purpose ? context.purpose + ' use' : '',
    context?.lens_coating ? context.lens_coating + ' lens' : '',
    context?.power_mention ? 'power ' + context.power_mention : '',
    deadline ? 'by ' + deadline : '',
  ].filter(Boolean)
  const ctxSummary = parts.length ? 'Noted: ' + parts.join(' · ') + '.' : ''

  if (comparison)
    return {
      alert: true,
      tier: 'blocked',
      title: 'Offer blocked — requirements not met',
      detail: comparison.reasons.join(' · ') || 'Review the checks below before presenting another frame.',
      script: comparison.alternatives?.[0]?.eta_label
        ? '“This frame does not meet your limits. I can show a verified match arriving by ' +
          comparison.alternatives[0].eta_label +
          '.”'
        : '',
    }

  if (last?.risk_tier === 'blocked' && last.mistakes?.length) {
    return {
      alert: true,
      tier: 'blocked',
      title: last.mistakes[0].title,
      detail: last.mistakes[0].message,
      script: last.mistakes[0].script,
    }
  }

  if (last?.speaker === 'Associate' && last.warnings?.length) {
    return {
      alert: true,
      tier: last.risk_tier || 'hitl',
      title: last.mistakes?.[0]?.title || 'Check this offer before proceeding',
      detail: last.warnings[0],
      script: last.mistakes?.[0]?.script || '',
    }
  }

  if (!log.length && !parts.length) {
    return {
      tier: 'auto',
      title: 'Start with the customer’s request',
      detail: 'Speak or type requirements to get live context, matches, and risk checks.',
      script: '“What kind of frame, purpose, and budget do you have in mind today?”',
    }
  }

  if (needs.rx === 'Missing') {
    return {
      tier: 'hitl',
      title: 'Offer an eye test first',
      detail: ctxSummary || 'Prescription is missing — hold frame commitment until eye test.',
      script:
        '“Let’s start with a quick eye test so we match your exact power' +
        (needs.budget ? ' within ₹' + Number(needs.budget).toLocaleString('en-IN') : '') +
        '.”',
    }
  }

  if (needs.rx === 'Unknown') {
    return {
      tier: 'hitl',
      title:
        candidateCount > 0
          ? 'Confirm prescription to unlock ' + candidateCount + ' match' + (candidateCount === 1 ? '' : 'es')
          : 'Confirm whether a prescription is required',
      detail: ctxSummary || 'Ask if the customer has a current prescription or needs an eye test.',
      script: parts.length
        ? '“I noted ' +
          parts.slice(0, 4).join(', ') +
          '. Do you already have a current prescription, or should we book an eye test?”'
        : '“Do you already have a current prescription, or do you need an eye test?”',
    }
  }

  if (needs.budget == null) {
    return {
      tier: 'auto',
      title: 'Ask for the frame budget',
      detail: ctxSummary || 'Confirm the maximum price for the frame alone.',
      script:
        '“For ' +
        (context?.purpose ? context.purpose.toLowerCase() + ' use' : 'these glasses') +
        (context?.lens_coating ? ' with ' + context.lens_coating.toLowerCase() + ' lenses' : '') +
        ', what maximum frame budget would you like?”',
    }
  }

  if (!needs.size) {
    return {
      tier: 'auto',
      title:
        candidateCount > 0
          ? 'Confirm frame fit (' + candidateCount + ' in-stock options)'
          : 'Confirm the customer’s frame size',
      detail: ctxSummary || 'Confirm Narrow, Medium, or Wide fit before shortlisting.',
      script:
        '“We have ' +
        (candidateCount > 0 ? candidateCount + ' options' : 'frames') +
        ' under ₹' +
        Number(needs.budget).toLocaleString('en-IN') +
        '. Do you prefer a Narrow, Medium, or Wide fit?”',
    }
  }

  if (result && result.eligible > 0) {
    return {
      tier: 'auto',
      title: 'Show top ' + Math.min(3, result.eligible) + ' of ' + result.eligible + ' eligible matches',
      detail:
        ctxSummary +
        (cheapestPrice != null ? ' Starting from ₹' + Number(cheapestPrice).toLocaleString('en-IN') + '.' : ''),
      script:
        '“I found ' +
        result.eligible +
        ' in-stock frames' +
        (deadline ? ' arriving by ' + deadline : '') +
        ' starting at ₹' +
        Number(cheapestPrice ?? result.matches[0]?.price ?? 0).toLocaleString('en-IN') +
        '. Would you like to compare the top picks?”',
    }
  }

  const topBlocker = result?.checks
    ? Object.entries(result.checks).sort((a, b) => b[1] - a[1])[0]
    : null
  return {
    tier: 'blocked',
    title: 'No exact match — confirm which limit can change',
    detail: topBlocker
      ? 'Top blocker: ' + topBlocker[0] + ' (' + topBlocker[1] + ' frames). ' + ctxSummary
      : ctxSummary || 'Keep confirmed limits until the customer agrees to a change.',
    script:
      '“No in-stock frame meets all limits right now' +
      (topBlocker ? ' (mostly ' + topBlocker[0].toLowerCase() + ')' : '') +
      '. Would you like to adjust budget, color, or delivery date?”',
  }
}

const TIER_LABELS = { auto: 'AUTO-ALLOW', hitl: 'HITL REVIEW', blocked: 'HARD BLOCK' }

function VoiceWave({ level = 0, active = true }) {
  const weights = [0.55, 0.9, 1.0, 0.78, 0.48]
  return (
    <span className={active ? 'voiceWave active' : 'voiceWave'} aria-hidden="true">
      {weights.map((w, idx) => (
        <i
          key={idx}
          style={
            level > 0.02
              ? { height: Math.max(5, Math.min(22, Math.round(6 + level * w * 18))) + 'px', animation: 'none' }
              : undefined
          }
        />
      ))}
    </span>
  )
}

function Action({ session, comparison, actionKey, candidateCount, cheapestPrice }) {
  const { alert, tier, title, detail, script } = guidance(
    session,
    comparison,
    candidateCount,
    cheapestPrice,
  )
  return (
    <div
      key={actionKey}
      className={alert ? 'action attention actionSwap actionAlertPop' : 'action actionSwap'}
      aria-live="polite"
    >
      <div className="eyebrow actionEyebrowCol">
        <span className="line">
          <Sparkles size={16} />
          Next best action
        </span>
        <span className={'riskPill risk-' + tier}>{TIER_LABELS[tier] || 'AUTO-ALLOW'}</span>
      </div>
      <div className="advice">
        <h2>{title}</h2>
        <div>{detail}</div>
        {script && <div className="suggestedScript">Suggested: {script}</div>}
      </div>
    </div>
  )
}

function formatEtaDate(days) {
  if (!days || days < 1) return ''
  const target = new Date()
  target.setDate(target.getDate() + Number(days))
  return target.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

function Review({ session, lib, edit, confirm, busy, changedFields }) {
  const { needs, result, context } = session
  const cues = [
    context?.purpose && 'Purpose: ' + context.purpose,
    context?.screen_hours && 'Screen: ' + context.screen_hours + ' hrs/day',
    context?.product_type,
    context?.lens_coating && context.lens_coating + ' lens',
    context?.power_mention && 'Power: ' + context.power_mention,
  ].filter(Boolean)
  const deadlineLabel = formatEtaDate(needs.max_days)
  const isChanged = (k) => changedFields?.includes(k)
  return (
    <fieldset disabled={busy} className="panel review contextCard">
      <h2>
        <SlidersHorizontal />
        Customer context
      </h2>
      {cues.length > 0 && (
        <div className="chips">
          {cues.map((c) => (
            <span className="chipPop" key={c}>
              {c}
            </span>
          ))}
        </div>
      )}
      {Object.entries(needs.excluded || {}).map(([field, values]) => (
        <div className="warning spread chipPop" key={field}>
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
        <label className={isChanged('budget') ? 'fieldUpdated' : ''}>
          <span className="fieldHead">
            Frame budget (₹)
            {isChanged('budget') && <em className="updatedBadge">Updated</em>}
          </span>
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
          <label key={k} className={isChanged(k) ? 'fieldUpdated' : ''}>
            <span className="fieldHead">
              {k === 'rx' ? 'Prescription status' : 'Frame ' + k}
              {isChanged(k) && <em className="updatedBadge">Updated</em>}
            </span>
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
        <label className={isChanged('max_days') ? 'fieldUpdated' : ''}>
          <span className="fieldHead">
            Delivery within (days)
            {isChanged('max_days') && <em className="updatedBadge">Updated</em>}
          </span>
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
      {deadlineLabel && needs.max_days && (
        <div className="deadlinePill" role="status">
          <CalendarClock size={15} />
          <span>
            Deadline: <b>{deadlineLabel}</b> ({needs.max_days}{' '}
            {needs.max_days === 1 ? 'day' : 'days'})
          </span>
        </div>
      )}
      <button className={busy ? 'primary full checkingBtn' : 'primary full'} disabled={busy} onClick={confirm}>
        <ShieldCheck size={18} />
        {busy ? 'Checking catalog…' : 'Confirm and check'} <ArrowRight size={17} />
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

function Thread({ log, interim, recording, micLevel }) {
  const end = useRef(null)
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight
  }, [log, interim, recording])
  return (
    <div className="thread" ref={end}>
      {!log.length && !interim && !recording && (
        <div className="empty">Add a message to begin. Preferences carry over between turns.</div>
      )}
      {log.map((t, i) => (
        <div key={i} className="turn turnEnter">
          <div className="line">
            <UserRound size={15} />
            <b>{t.speaker}</b>
            <small>Turn {i + 1}</small>
          </div>
          <div className="bubble">{t.text}</div>
          <div className="chips">
            {t.changes.map((c) => (
              <span className="chipPop" key={c.field}>
                {c.field} · {display(c.field, c.after)}
              </span>
            ))}
          </div>
          {t.warnings.map((w) => (
            <div key={w} className="warning alertEnter">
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
      {(recording || interim) && (
        <div className="voiceInterim" role="status">
          <span className="voicePulse" />
          <VoiceWave level={micLevel} active />
          <span>{interim ? 'Listening: “' + interim + '”' : 'Listening live… speak clearly'}</span>
        </div>
      )}
    </div>
  )
}

function mergeContext(prev, next) {
  return {
    purpose: next?.purpose || prev?.purpose || '',
    screen_hours: next?.screen_hours ?? prev?.screen_hours ?? null,
    product_type: next?.product_type || prev?.product_type || '',
    lens_coating: next?.lens_coating || prev?.lens_coating || '',
    power_mention: next?.power_mention || prev?.power_mention || '',
  }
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
        risk_tier: extra.offer?.risk_tier || lastTurn?.risk_tier || snapshot.result?.risk_tier || 'auto',
        trace: extra.offer?.trace || lastTurn?.trace || snapshot.result?.trace || [],
      }).catch(() => {})
    },
    [sessionId],
  )
  function restore(snapshot) {
    reset()
    setSession({ ...blank, ...snapshot, context: snapshot.context || emptyCtx })
  }
  const [page, setPage] = useState('Consultation')
  const [session, setSession] = useState(blank)
  const [text, setText] = useState('')
  const [speaker, setSpeaker] = useState('Customer')
  const [model, setModel] = useState(false)
  const [handsFree, setHandsFree] = useState(false)
  const [consented, setConsented] = useState(false)
  const [voiceEngine, setVoiceEngine] = useState('browser')
  const [voiceLang, setVoiceLang] = useState('en')
  const [interim, setInterim] = useState('')
  const [micLevel, setMicLevel] = useState(0)
  const [recording, setRecording] = useState(false)
  const [changedFields, setChangedFields] = useState([])
  const flashTimerRef = useRef(null)
  const flashFields = useCallback((fields) => {
    if (!fields.length) return
    setChangedFields(fields)
    clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => setChangedFields([]), 1900)
  }, [])
  useEffect(() => () => clearTimeout(flashTimerRef.current), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [comparison, setComparison] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [prefillOffer, setPrefillOffer] = useState(null)
  const [comparingFrames, setComparingFrames] = useState(null)
  function forgetOffer() {
    setComparison(null)
    setChosen(null)
  }
  const [selected, setSelected] = useState(null)
  const [showAllPreview, setShowAllPreview] = useState(false)
  useEffect(() => {
    let active = true
    Promise.all([api('library'), api('catalog')])
      .then(([data, frames]) => {
        if (active) {
          setLib({ ...data, frames })
        }
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [])

  // Live catalog check whenever preferences update (keeps Rx guardrail strictly enforced server-side).
  const needsKey = JSON.stringify(session.needs)
  useEffect(() => {
    if (!lib) return
    const parsedNeeds = JSON.parse(needsKey)
    const hasInput =
      parsedNeeds.budget != null ||
      Boolean(parsedNeeds.size) ||
      Boolean(parsedNeeds.color) ||
      Boolean(parsedNeeds.shape) ||
      parsedNeeds.max_days != null
    if (!hasInput) return
    let active = true
    const timer = setTimeout(() => {
      api('check', parsedNeeds)
        .then((result) => {
          if (active) {
            setSession((prev) =>
              JSON.stringify(prev.needs) === needsKey ? { ...prev, result, confirmed: true } : prev,
            )
          }
        })
        .catch(() => {})
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [lib, needsKey])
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
      context: role === 'Associate' ? prior.context : mergeContext(prior.context, response.context),
      confirmed: keepCheck && prior.confirmed,
      result: keepCheck ? prior.result : null,
      source: source || prior.source,
      log: [...prior.log, { ...response, text: message, speaker: role }],
    }
    forgetOffer()
    setSession(next)
    flashFields(response.changes.map((c) => c.field))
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
    send('', id)
  }
  function edit(k, v) {
    forgetOffer()
    flashFields([k])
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

  const lastTurn = session.log.at(-1)
  const activeMistakes = lastTurn?.speaker === 'Associate' ? lastTurn.mistakes || [] : []
  const rxLocked = session.needs.rx !== 'Verified' && session.needs.rx !== 'Not required'
  const norm = (v) => String(v || '').trim().toLowerCase()
  const deadlineLabel = formatEtaDate(session.needs.max_days)
  const candidatePreview = lib.frames
    .filter((p) => {
      if (!p.stock) return false
      if (session.needs.budget != null && (p.price == null || p.price > session.needs.budget))
        return false
      if (session.needs.max_days != null && (!p.days || p.days > session.needs.max_days))
        return false
      for (const field of ['size', 'color', 'shape']) {
        const pVal = norm(p[field])
        if (session.needs.excluded?.[field]?.some((ex) => norm(ex) === pVal)) return false
        const wanted = norm(session.needs[field])
        if (wanted && pVal !== wanted) return false
      }
      return true
    })
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0) || a.name.localeCompare(b.name))
  const visiblePreview = showAllPreview ? candidatePreview : candidatePreview.slice(0, 5)

  return (
    <>
      <Navigation
        page={page}
        setPage={setPage}
        locked={busy || recording}
        source={lib.source}
        reset={reset}
      />
      <main className={page === 'Consultation' ? 'wideMain' : ''}>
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
              viewCatalog={() => setPage('Catalog')}
            />

            <fieldset className="copilot" disabled={busy}>
              {/* Column 1: Live Conversation */}
              <section className="panel talk">
                <div className="spread">
                  <h2>
                    <MessageCircle />
                    Live conversation
                  </h2>
                  <select
                    disabled={recording}
                    aria-label="Load conversation"
                    value={session.source}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">Live session</option>
                    {lib.ids.map((id) => (
                      <option value={id} key={id}>
                        Transcript {id}
                      </option>
                    ))}
                  </select>
                </div>
                <Thread
                  log={session.log}
                  interim={interim}
                  recording={recording}
                  micLevel={micLevel}
                />
                <div className={recording ? 'composer composerListening' : 'composer'}>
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
                  <div className="voiceBarMinimal">
                    <div className="voiceSelectsCompact">
                      <select
                        disabled={recording}
                        aria-label="Speaker"
                        value={speaker}
                        onChange={(e) => setSpeaker(e.target.value)}
                      >
                        <option>Customer</option>
                        <option>Associate</option>
                      </select>
                      <select
                        disabled={recording}
                        aria-label="Recording language"
                        value={voiceLang}
                        onChange={(e) => setVoiceLang(e.target.value)}
                      >
                        <option value="en">EN (IN)</option>
                        <option value="hi">HI</option>
                        <option value="auto">Auto</option>
                      </select>
                    </div>
                    <div className="voiceActions">
                      {recording && <VoiceWave level={micLevel} active />}
                      <Voice
                        live={handsFree}
                        consented={consented}
                        engine={voiceEngine}
                        language={voiceLang}
                        session={session}
                        submit={addTurn}
                        onBusy={setRecording}
                        onError={setError}
                        onInterim={setInterim}
                        onLevel={setMicLevel}
                        append={(words) => setText((v) => (v + ' ' + words).trim())}
                      />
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
                <div className="voiceFooterLine">
                  <label className="line">
                    <input
                      type="checkbox"
                      aria-label="Recording consent confirmed"
                      checked={consented}
                      disabled={recording}
                      onChange={(e) => setConsented(e.target.checked)}
                    />
                    Consent
                  </label>
                  <label className="line">
                    <input
                      type="checkbox"
                      checked={handsFree}
                      disabled={recording}
                      onChange={(e) => setHandsFree(e.target.checked)}
                    />
                    Hands-free
                  </label>
                  <details className="voiceSettings">
                    <summary>Options</summary>
                    <div className="voiceSettingsBody">
                      <label>
                        Speech engine
                        <select
                          disabled={recording}
                          aria-label="Speech engine"
                          value={voiceEngine}
                          onChange={(e) => setVoiceEngine(e.target.value)}
                        >
                          <option value="browser">Browser live speech</option>
                          {lib.voice && <option value="whisper">Local Whisper</option>}
                        </select>
                      </label>
                      {lib.model && (
                        <label className="line">
                          <input
                            type="checkbox"
                            disabled={recording}
                            checked={model}
                            onChange={(e) => setModel(e.target.checked)}
                          />
                          Use local {lib.model}
                        </label>
                      )}
                      <small>
                        {voiceEngine === 'browser'
                          ? 'Browser speech uses your browser service for live captions.'
                          : 'Local Whisper runs offline on this device.'}
                      </small>
                    </div>
                  </details>
                </div>
              </section>

              {/* Column 2: Next Best Action + Shortlist */}
              <div className="copilotCenter">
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
                  <Action
                    session={session}
                    comparison={comparison}
                    candidateCount={candidatePreview.length}
                    cheapestPrice={candidatePreview[0]?.price ?? null}
                    actionKey={
                      (comparison ? 'cmp-' + comparison.product.id : '') +
                      '-' +
                      session.log.length +
                      '-' +
                      session.needs.rx +
                      '-' +
                      (session.needs.budget ?? '') +
                      '-' +
                      session.needs.size +
                      '-' +
                      (session.needs.max_days ?? '') +
                      '-' +
                      (session.result?.eligible ?? 'n')
                    }
                  />
                )}
                {comparison && (
                  <div className="alertEnter">
                    <Rescue
                      key={comparison.product.id}
                      decision={comparison}
                      locked={busy || recording}
                      replace={replace}
                      select={setSelected}
                      close={() => setComparison(null)}
                    />
                  </div>
                )}
                {busy && <div className="checkingBar" role="status" aria-label="Checking details" />}
                {session.result && session.result.matches.length > 0 && (
                  <section className="panel matchPanelEnter">
                    <div className="spread">
                      <h2>
                        <Check />
                        Available matches ({session.result.eligible})
                      </h2>
                      <div className="line">
                        {session.result.matches.length > 1 && (
                          <button onClick={() => setComparingFrames(session.result.matches)}>
                            <Columns2 size={15} />
                            Compare
                          </button>
                        )}
                        <button onClick={() => setPage('Catalog')}>
                          Catalog
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    </div>
                    {deadlineLabel && (
                      <div className="deadlinePill inlineDeadline">
                        <CalendarClock size={14} />
                        <span>
                          Target deadline: <b>{deadlineLabel}</b> ({session.needs.max_days}{' '}
                          {session.needs.max_days === 1 ? 'day' : 'days'})
                        </span>
                      </div>
                    )}
                    <div className="availList">
                      {candidatePreview.slice(0, showAllPreview ? 12 : 5).map((item, idx) => (
                        <button
                          type="button"
                          className="availRow matchCardEnter"
                          style={{ animationDelay: idx * 55 + 'ms' }}
                          key={item.id}
                          onClick={() => setSelected(item)}
                        >
                          <div className="availInfo">
                            <strong className="availName">{item.name}</strong>
                            <span className="availAttrs">
                              {[item.color, item.shape, item.size].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                          <div className="availMeta">
                            <b className="availPrice">₹{item.price?.toLocaleString('en-IN')}</b>
                            <span className="availSub">
                              {item.stock} in stock · {item.days}d ({formatEtaDate(item.days)})
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                    {candidatePreview.length > 5 && (
                      <button
                        type="button"
                        className="availToggle"
                        onClick={() => setShowAllPreview((v) => !v)}
                      >
                        {showAllPreview
                          ? 'Show fewer'
                          : 'Show more (' + Math.min(candidatePreview.length, 12) + ' of ' + candidatePreview.length + ')'}
                      </button>
                    )}
                  </section>
                )}
                {!comparison && (!session.result || !session.result.matches.length) && (
                  <section className="panel matchPanelEnter">
                    <div className="spread">
                      <h2>
                        {rxLocked && candidatePreview.length > 0
                          ? 'Available preview (' + candidatePreview.length + ')'
                          : 'Shortlist preview'}
                      </h2>
                      {rxLocked && candidatePreview.length > 0 && (
                        <span className="previewTag">Pending Rx</span>
                      )}
                    </div>
                    {deadlineLabel && (
                      <div className="deadlinePill inlineDeadline">
                        <CalendarClock size={14} />
                        <span>
                          Deadline: <b>{deadlineLabel}</b> ({session.needs.max_days}{' '}
                          {session.needs.max_days === 1 ? 'day' : 'days'})
                        </span>
                      </div>
                    )}
                    {rxLocked && candidatePreview.length > 0 ? (
                      <>
                        <div className="availList">
                          {visiblePreview.map((item, idx) => (
                            <button
                              type="button"
                              className="availRow matchCardEnter"
                              style={{ animationDelay: idx * 50 + 'ms' }}
                              key={item.id}
                              onClick={() => setSelected(item)}
                            >
                              <div className="availInfo">
                                <strong className="availName">{item.name}</strong>
                                <span className="availAttrs">
                                  {[item.color, item.shape, item.size || 'Size unset']
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              </div>
                              <div className="availMeta">
                                <b className="availPrice">₹{item.price?.toLocaleString('en-IN')}</b>
                                <span className="availSub">
                                  {item.stock} in stock · {item.days}d ({formatEtaDate(item.days)})
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                        {candidatePreview.length > 5 && (
                          <button
                            type="button"
                            className="availToggle"
                            onClick={() => setShowAllPreview((v) => !v)}
                          >
                            {showAllPreview
                              ? 'Show fewer'
                              : 'Show all ' + candidatePreview.length + ' available'}
                          </button>
                        )}
                        <div className="rxQuickRow">
                          <button
                            className="primary"
                            type="button"
                            disabled={busy}
                            onClick={() => edit('rx', 'Verified')}
                          >
                            <ShieldCheck size={16} />
                            Confirm Rx Verified
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => edit('rx', 'Not required')}
                          >
                            No Rx required
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="empty">
                        {session.needs.rx === 'Missing'
                          ? 'Prescription is missing — offer an eye test before showing frames.'
                          : !session.needs.budget || !session.needs.size
                            ? 'Share the customer’s budget and frame size to see live matches.'
                            : 'No exact in-stock frames match all limits. Ask which preference can change.'}
                      </p>
                    )}
                  </section>
                )}
              </div>

              {/* Column 3: Customer Context */}
              <Review
                session={session}
                lib={lib}
                edit={edit}
                confirm={confirm}
                busy={busy || recording}
                changedFields={changedFields}
              />
            </fieldset>

            {/* Full-width Mistake Prevention Alert Bar */}
            {activeMistakes.length > 0 && (
              <div role="alert" className="mistakeBanner alertEnter">
                <div className="line">
                  <ShieldAlert size={19} />
                  <strong>Mistake prevention alert</strong>
                </div>
                {activeMistakes.map((m, idx) => (
                  <div className="mistakeItem" key={idx}>
                    <b>{m.title}</b> — {m.message}
                    <div className="speechline">Suggested response: “{m.script}”</div>
                  </div>
                ))}
              </div>
            )}

            <DecisionMap
              session={session}
              comparison={comparison}
              chosen={chosen}
              context={session.context}
              changedFields={changedFields}
            />
          </>
        )}
        <footer>
          Caralays · Simulated stock and delivery · Frame prices only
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
        {comparingFrames && (
          <CompareDialog
            frames={comparingFrames}
            close={() => setComparingFrames(null)}
            select={(item) => {
              setComparingFrames(null)
              setSelected(item)
            }}
          />
        )}
      </main>
    </>
  )
}
