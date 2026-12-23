import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Columns2,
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
import { Replay, Evaluation } from './History'
import Voice from './Voice'
import { Catalog, Frame, Offer } from './Catalog'
import '@fontsource-variable/manrope'
import './App.css'

const rx = ['Unknown', 'Verified', 'Missing', 'Not required']
const emptyCtx = { purpose: '', screen_hours: null, product_type: '' }
const blank = { needs: empty, log: [], source: '', confirmed: false, result: null, context: emptyCtx }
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
      title: 'Offer blocked — requirements not met',
      detail: comparison.sample
        ? 'Sample case · Medium black rectangle, ₹2,500 max, delivery tomorrow, Rx verified.'
        : 'Review the reasons below before showing another frame.',
      script: comparison.alternatives?.[0]?.eta_label
        ? '“I can show a verified match arriving by ' + comparison.alternatives[0].eta_label + '.”'
        : '',
    }
  if (!confirmed) {
    if (last?.speaker === 'Associate' && last.warnings.length) {
      return {
        alert: true,
        title: last.mistakes?.[0]?.title || 'Check this offer before proceeding',
        detail: last.warnings[0],
        script: last.mistakes?.[0]?.script || '',
      }
    }
    return log.length
      ? {
          title: 'Review preferences before checking',
          detail: 'Confirm details on the right, then click Confirm & check.',
          script: last?.suggested_question || '',
        }
      : {
          title: 'Ready when you are',
          detail: 'Type a request, use your mic, or run a live demo case.',
          script: '“What kind of frame, purpose, and budget do you have in mind?”',
        }
  }
  const detail =
    instructions[needs.rx] ||
    (result.eligible
      ? result.eligible + ' eligible frames, sorted by lowest price.'
      : !needs.budget || !needs.size
        ? 'Confirm the missing detail with the customer.'
        : 'No exact match. Keep confirmed limits until the customer changes one.')
  return {
    title: result.action,
    detail,
    script: last?.suggested_question || '',
  }
}

function Action({ session, comparison }) {
  const { alert, title, detail, script } = guidance(session, comparison)
  return (
    <div className={alert ? 'gAction gActionAlert' : 'gAction'} aria-live="polite">
      <Sparkles size={18} className="gActionIcon" />
      <div className="gActionBody">
        <div className="gActionTitle">{title}</div>
        <div className="gActionDetail">{detail}</div>
        {script && <div className="gActionScript">{script}</div>}
      </div>
    </div>
  )
}

function Review({ session, lib, edit, confirm, busy }) {
  const { needs, result, context } = session
  const cues = [
    context?.purpose,
    context?.screen_hours ? context.screen_hours + ' hrs screen' : '',
    context?.product_type,
  ].filter(Boolean)
  const lastEta = session.log.at(-1)?.delivery_eta_label
  return (
    <fieldset disabled={busy} className="gCard gSidePanel">
      <div className="gCardHeader">
        <SlidersHorizontal size={17} />
        <h2>Customer details</h2>
      </div>
      {cues.length > 0 && (
        <div className="gChips">
          {cues.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}
      {Object.entries(needs.excluded || {}).map(([field, values]) => (
        <div className="gWarningRow" key={field}>
          <span>
            Exclude {field}: {values.join(', ')}
          </span>
          <button
            className="gTextBtn"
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
      <div className="gFields">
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
            {k === 'rx' ? 'Prescription' : 'Frame ' + k}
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
          Delivery (days)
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
      {lastEta && needs.max_days && (
        <small className="gHint">
          Target deadline: {lastEta} ({needs.max_days} {needs.max_days === 1 ? 'day' : 'days'})
        </small>
      )}
      <button className="gPrimaryBtn full" disabled={busy} onClick={confirm}>
        <ShieldCheck size={17} />
        Confirm &amp; check
        <ArrowRight size={16} />
      </button>
      {result && (
        <details className="gDetails">
          <summary>Exclusion breakdown · {result.ms} ms</summary>
          {Object.entries(result.checks).map(([k, n]) => (
            <div className="spread" key={k}>
              <span>{k}</span>
              <b>{n}</b>
            </div>
          ))}
        </details>
      )}
    </fieldset>
  )
}

function Thread({ log, interim }) {
  const end = useRef(null)
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight
  }, [log, interim])
  return (
    <div className="gThread" ref={end}>
      {!log.length && !interim && (
        <div className="gEmpty">Start speaking or type a message below.</div>
      )}
      {log.map((t, i) => (
        <div key={i} className={'gTurn ' + (t.speaker === 'Associate' ? 'gTurnStaff' : 'gTurnCust')}>
          <div className="gTurnMeta">
            <UserRound size={13} />
            <b>{t.speaker}</b>
            <span>Turn {i + 1}</span>
            <span>·</span>
            <span>
              {t.engine} · {t.elapsed_ms} ms
            </span>
          </div>
          <div className="gBubble">{t.text}</div>
          {t.changes.length > 0 && (
            <div className="gChips">
              {t.changes.map((c) => (
                <span key={c.field}>
                  {c.field}: {display(c.field, c.after)}
                </span>
              ))}
            </div>
          )}
          {t.warnings.map((w) => (
            <div key={w} className="gInlineAlert">
              {w}
            </div>
          ))}
          {t.mentions.length > 0 && (
            <small className="gHint">Price mention to verify: {t.mentions.join(', ')}</small>
          )}
        </div>
      ))}
      {interim && (
        <div className="gInterim">
          <span className="gPulse" />
          Listening: “{interim}”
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [comparison, setComparison] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [prefillOffer, setPrefillOffer] = useState(null)
  const [comparingFrames, setComparingFrames] = useState(null)
  const [selected, setSelected] = useState(null)

  function forgetOffer() {
    setComparison(null)
    setChosen(null)
  }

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
            context: first.context || emptyCtx,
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
    setInterim('')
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
    const invalid = document.querySelector('.gFields input:invalid')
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
        context: first.context || emptyCtx,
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
      <main className="gMain">
        <section className="gCard">
          {error ? (
            <>
              <h2>Couldn’t reach Caralays</h2>
              <p className="gEmpty">{error}. Make sure the backend server is running, then retry.</p>
              <button className="gPrimaryBtn" onClick={() => window.location.reload()}>
                Retry
              </button>
            </>
          ) : (
            <div className="gEmpty">Opening Caralays…</div>
          )}
        </section>
      </main>
    )

  const lastTurn = session.log.at(-1)
  const activeMistakes = lastTurn?.speaker === 'Associate' ? lastTurn.mistakes || [] : []

  return (
    <>
      <Navigation
        page={page}
        setPage={setPage}
        locked={busy || recording}
        source={lib.source}
        reset={reset}
      />
      <main className="gMain">
        {error && (
          <div role="alert" className="gAction gActionAlert">
            <ShieldAlert size={18} />
            <div className="gActionBody">{error}</div>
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
            />

            <div className="gWorkspace">
              {/* Primary Column: Guidance + Conversation + Matches */}
              <div className="gPrimaryCol">
                {chosen ? (
                  <div role="status" className="gAction gActionGood">
                    <Check size={18} />
                    <div className="gActionBody">
                      <div className="gActionTitle">
                        {chosen.name} · ₹{chosen.price}
                      </div>
                      <div className="gActionDetail">Ready to show the customer. No order placed.</div>
                    </div>
                  </div>
                ) : (
                  <Action session={session} comparison={comparison} />
                )}

                {activeMistakes.length > 0 && (
                  <div role="alert" className="gMistakeCard">
                    <div className="line">
                      <ShieldAlert size={17} />
                      <b>Mistake prevention</b>
                    </div>
                    {activeMistakes.map((m, idx) => (
                      <div className="gMistakeItem" key={idx}>
                        <span>
                          <b>{m.title}</b> — {m.message}
                        </span>
                        <div className="gActionScript">Say: “{m.script}”</div>
                      </div>
                    ))}
                  </div>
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

                <section className="gCard gChatCard">
                  <div className="spread gChatHead">
                    <h2>Conversation</h2>
                    <select
                      className="gSelectCompact"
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

                  <Thread log={session.log} interim={interim} />

                  <div className="gComposer">
                    <textarea
                      aria-label="Message"
                      placeholder={
                        speaker === 'Customer'
                          ? 'Type or speak what the customer asked…'
                          : 'Enter the price, discount, or delivery promise…'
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
                    <div className="gComposerBar">
                      <div className="gComposerControls">
                        <select
                          aria-label="Speaker"
                          disabled={recording}
                          value={speaker}
                          onChange={(e) => setSpeaker(e.target.value)}
                        >
                          <option value="Customer">Customer</option>
                          <option value="Associate">Associate</option>
                        </select>
                        <select
                          aria-label="Recording language"
                          disabled={recording}
                          value={voiceLang}
                          onChange={(e) => setVoiceLang(e.target.value)}
                        >
                          <option value="en">English (IN)</option>
                          <option value="hi">Hindi (HI)</option>
                          <option value="auto">Auto</option>
                        </select>
                        <select
                          aria-label="Speech engine"
                          disabled={recording}
                          value={voiceEngine}
                          onChange={(e) => setVoiceEngine(e.target.value)}
                        >
                          <option value="browser">Browser live speech</option>
                          {lib.voice && <option value="whisper">Local Whisper</option>}
                        </select>
                      </div>
                      <div className="gComposerActions">
                        {recording && micLevel > 0 && (
                          <div className="gMeter" aria-hidden="true">
                            <span style={{ width: Math.round(micLevel * 100) + '%' }} />
                          </div>
                        )}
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
                          className="gSendBtn"
                          aria-label="Send message"
                          disabled={recording || !text.trim()}
                          onClick={() => send(text)}
                        >
                          <Send size={16} />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="gToggleRow">
                    <label>
                      <input
                        type="checkbox"
                        aria-label="Recording consent confirmed"
                        checked={consented}
                        disabled={recording}
                        onChange={(e) => setConsented(e.target.checked)}
                      />
                      Consent confirmed
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={handsFree}
                        disabled={recording}
                        onChange={(e) => setHandsFree(e.target.checked)}
                      />
                      Hands-free
                    </label>
                    {lib.model && (
                      <label>
                        <input
                          type="checkbox"
                          disabled={recording}
                          checked={model}
                          onChange={(e) => setModel(e.target.checked)}
                        />
                        Local {lib.model}
                      </label>
                    )}
                  </div>
                </section>

                {!recording && session.result && session.result.matches.length > 0 && (
                  <section className="gCard">
                    <div className="spread gCardHead">
                      <div className="line">
                        <Check size={17} />
                        <h2>Top matches ({session.result.eligible})</h2>
                      </div>
                      <div className="line">
                        {session.result.matches.length > 1 && (
                          <button
                            className="gTonalBtn"
                            onClick={() => setComparingFrames(session.result.matches)}
                          >
                            <Columns2 size={15} />
                            Compare
                          </button>
                        )}
                        <button className="gTextBtn" onClick={() => setPage('Catalog')}>
                          View all
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    </div>
                    <div className="gMatchGrid">
                      {session.result.matches.map((item) => (
                        <Frame key={item.id} item={item} select={setSelected} />
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* Right Column: Clean Customer Details */}
              <Review session={session} lib={lib} edit={edit} confirm={confirm} busy={busy || recording} />
            </div>

            <details className="gCard gGraphFold">
              <summary>Live customer knowledge graph &amp; provenance</summary>
              <DecisionMap
                session={session}
                comparison={comparison}
                chosen={chosen}
                context={session.context}
              />
            </details>
          </>
        )}
        <footer className="gFooter">
          Caralays · Advisory prototype · Simulated stock and delivery · Frame prices only
          {voiceEngine === 'browser' && ' · Browser live speech uses your browser speech service'}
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
