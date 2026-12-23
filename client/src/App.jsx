import { useEffect, useState } from 'react'
import './App.css'

async function api(path, body) {
  const response = await fetch('/api/' + path, body ? {
    method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
  } : {})
  if (!response.ok) throw new Error('Check your inputs and try again. Server returned ' + response.status)
  return response.json()
}

const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})
const rxOptions = ['Unknown','Verified','Missing','Not required']

export default function App() {
  const [lib, setLib] = useState(null)
  const [source, setSource] = useState('')
  const [text, setText] = useState('')
  const [needs, setNeeds] = useState(null)
  const [mentions, setMentions] = useState([])
  const [warnings, setWarnings] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    api('library').then(data => {
      if (active) { setLib(data); setText(data.demo) }
    }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [])

  async function run(task) {
    setError(''); setBusy(true); setResult(null)
    try { await task() } catch(e) { setError(e.message) } finally { setBusy(false) }
  }
  function edit(value) {
    setText(value); setNeeds(null); setResult(null); setWarnings([])
  }
  function change(key, value) {
    setNeeds({...needs, [key]:value}); setResult(null)
  }
  if (!lib) return <main>{error || 'Opening Caralays…'}</main>

  return <>
    <header><div className="brand"><span className="logo">∞</span>Caralays</div><small>● &nbsp; Local workspace</small></header>
    <main>
      <div className="intro"><div><div className="label">STORE ASSISTANT</div>
        <h1>Customer consultation</h1></div>
        <div className="meta">{lib.source} · {lib.count} frames<br/>Simulated stock · Frame prices only</div></div>
      {error && <p role="alert">{error}</p>}
      <div className="grid">
        <section>
          <h2><b>01</b> Conversation</h2>
          <label>Source<select disabled={busy} value={source} onChange={e=>{
            const id=e.target.value
            run(async()=>{ const value=id ? (await api('transcripts/'+id)).text : lib.demo
              setSource(id); edit(value) })
          }}>
            <option value="">Sample request</option>
            {lib.ids.map(id=><option key={id} value={id}>Transcript {String(id).padStart(3,'0')}</option>)}
          </select></label>
          <label>Conversation text<textarea maxLength={20000} disabled={busy} value={text} onChange={e=>edit(e.target.value)}/></label>
          <p>Local keyword extraction · No cloud calls</p>
          <button disabled={busy || !text.trim()} onClick={()=>run(async()=>{
            const data=await api('extract',{text}); setNeeds(data.needs); setWarnings(data.warnings); setMentions(data.mentions)
          })}>Extract preferences <span>→</span></button>
        </section>
        <section>
          <h2><b>02</b> Review preferences</h2>
          {!needs ? <div className="empty">Extract the request to review the customer’s preferences.</div> : <>
            <p>Check each suggestion against the conversation. Blank color or shape allows any match.</p>
            {mentions.length > 0 && <details open><summary>Possible price mentions · verify budget</summary>
              {mentions.map(m=><p key={m}>“{m}”</p>)}
            </details>}
            {warnings.map(w=><p role="alert" key={w}>{w}</p>)}
            <div className="fields">
              <label>Frame budget (₹)<input disabled={busy} type="number" min="1" max="1000000" value={needs.budget??''} placeholder="Unknown" onChange={e=>change('budget',e.target.value ? Number(e.target.value):null)}/></label>
              {Object.entries(lib.options).map(([key,values])=><label key={key}>Frame {key}
                <select disabled={busy} value={needs[key]} onChange={e=>change(key,e.target.value)}>
                  <option value="">{key==='size'?'Unknown':'Any'}</option>
                  {[...new Set([...values,needs[key]].filter(Boolean))].map(v=><option key={v}>{v}</option>)}
                </select></label>)}
            </div>
            <label>Prescription status · staff confirmation<select disabled={busy} value={needs.rx} onChange={e=>change('rx',e.target.value)}>
              {rxOptions.map(v=><option key={v}>{v}</option>)}</select></label>
            <button disabled={busy} onClick={()=>run(async()=>setResult(await api('check',needs)))}>Confirm and check <span>→</span></button>
          </>}
        </section>
      </div>
      <section className="decision" aria-live="polite">
        <div className="label">NEXT BEST ACTION</div>
        <h2>{result?.action || 'Waiting for reviewed preferences'}</h2>
        {result && <>
          <p>{result.eligible} eligible frames · {result.ms} ms for rule checks · Lowest price first</p>
          {result.matches.map((p,i)=><article key={i}><div>{p.name}<small>{[p.color,p.shape,p.size].filter(Boolean).join(' · ')}</small></div><strong>{currency.format(p.price)}</strong></article>)}
          <details><summary>Why frames were excluded</summary>
            <p>One frame can fail multiple checks.</p>
            {Object.entries(result.checks).map(([reason,n])=><article key={reason}>{reason}<strong>{n}</strong></article>)}
          </details>
        </>}
      </section>
    </main>
  </>
}
