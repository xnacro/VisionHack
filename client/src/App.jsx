import {useEffect, useRef, useState} from 'react'
import {ArrowRight, AudioLines, Check, ChevronRight, Glasses, MessageCircle, Plus, Send, ShieldCheck, SlidersHorizontal, Sparkles, UserRound} from 'lucide-react'
import {api, empty, display} from './api'
import {History, FlaskConical} from 'lucide-react'
import {Replay, Evaluation} from './History'
import Voice from './Voice'
import {Catalog, Frame, Offer} from './Catalog'
import '@fontsource-variable/manrope'
import './App.css'

const pages = [['Consultation',MessageCircle], ['Catalog',Glasses], ['Replay',History], ['Evaluate',FlaskConical]]
const rx = ['Unknown','Verified','Missing','Not required']
const blank = {needs:empty,log:[],source:'',confirmed:false,result:null}
const instructions = {
  Unknown:'Ask if the customer has a current prescription or needs an eye test.',
  Missing:'Confirm the prescription before recommending a frame.'
}

function Action({session}) {
  const {result,confirmed,needs,log}=session
  const last = log.at(-1)
  const alert = last?.speaker==='Associate' && !confirmed && last.warnings.length > 0
  const words = alert ? 'Check the offer before proceeding' : !log.length && !confirmed ? 'Start with the customer’s request' : !confirmed ?
    'Review the customer’s preferences' : result.action
  const note = alert ? last.warnings[0] : !confirmed ? (log.length ? 'Make any corrections below, then check the catalog.' :
    'Type a request or load a sample conversation.') : instructions[needs.rx] ||
    (result.eligible ? result.eligible+' eligible frames, sorted by price.' :
      !needs.budget || !needs.size ? 'Confirm the missing detail with the customer.' : 'No exact match. Keep the confirmed limits until the customer agrees to a change.')
  return <div className={alert?"action attention":"action"} aria-live="polite">
    <svg viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({length:28},(_,i)=><path key={i} d={'M0 '+(i*4+95)+' C160 '+(180-i*8)+' 235 '+(i*10-150)+' 410 '+(i*3+35)} />)}
    </svg>
    <div className="eyebrow"><Sparkles size={16}/>Next best action</div>
    <h2>{words}</h2><div>{note}</div>
  </div>
}

function Review({session,lib,edit,confirm,busy}) {
  const {needs,result}=session
  return <section className="panel review">
    <h2><SlidersHorizontal/>Customer preferences</h2>
    <div className="fields">
      <label>Frame budget (₹)<input type="number" placeholder="Ask customer" min="1" max="1000000" value={needs.budget??''}
        onChange={e=>edit('budget',Number(e.target.value)||null)}/></label>
      {['size','shape','color','rx'].map(k=><label key={k}>
        {k==='rx'?'Prescription status':'Frame '+k}
        <select value={needs[k]} onChange={e=>edit(k,e.target.value)}>
          {k!=='rx' && <option value="">{k==='size'?'Ask customer':'Any'}</option>}
          {(k==='rx'?rx:[...new Set([...lib.options[k],needs[k]].filter(Boolean))]).map(v=><option key={v}>{v}</option>)}
        </select>
      </label>)}
      <label>Delivery within (days)<input type="number" min="1" max="30" placeholder="Flexible" value={needs.max_days??''}
        onChange={e=>edit('max_days',Number(e.target.value)||null)}/></label>
    </div>
    <button className="primary full" disabled={busy} onClick={confirm}><ShieldCheck size={18}/>Confirm and check <ArrowRight size={17}/></button>
    {result && <details><summary>Exclusion reasons · {result.ms} ms</summary>
      {Object.entries(result.checks).map(([k,n])=><div className="spread" key={k}>{k}<b>{n}</b></div>)}
      <small>A frame can fail more than one check.</small></details>}
  </section>
}

function Thread({log}) {
  const end=useRef(null)
  useEffect(()=>{if(end.current)end.current.scrollTop=end.current.scrollHeight},[log])
  return <div className="thread" ref={end}>
    {!log.length && <div className="empty">Add a message to begin. Preferences carry over between turns.</div>}
    {log.map((t,i)=><div key={i} className="turn">
      <div className="line"><UserRound size={15}/><b>{t.speaker}</b><small>Turn {i+1}</small></div>
      <div className="bubble">{t.text}</div>
      <div className="chips">{t.changes.map(c=><span key={c.field}>{c.field} · {display(c.field,c.after)}</span>)}</div>
      {t.warnings.map(w=><div key={w} className="warning">{w}</div>)}
      {t.mentions.length>0 && <small>Check quoted prices: {t.mentions.join(', ')}</small>}
      {Object.entries(t.evidence).map(([k,v])=><small key={k}>{k} · “{v}”</small>)}
      <small>{t.engine} · {Math.round(t.elapsed_ms)} ms</small>
    </div>)}
  </div>
}

export default function App() {
  const [lib,setLib]=useState(null)
  const [events,setEvents]=useState([])
  function capture(snapshot,type,title,extra={}) {
    const time=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})
    setEvents(list=>[...list.slice(-99),{snapshot,type,title,time,...extra}])
  }
  function restore(snapshot) {
    reset()
    setSession(snapshot)
  }
  const [page,setPage]=useState('Consultation')
  const [session,setSession]=useState(blank)
  const [text,setText]=useState('')
  const [speaker,setSpeaker]=useState('Customer')
  const [model,setModel]=useState(false)
  const [recording,setRecording]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [selected,setSelected]=useState(null)
  useEffect(()=>{
    let active=true
    Promise.all([api('library'),api('catalog')]).then(async([data,frames])=>{
      const first=await api('turn',{text:data.demo})
      if(active) {
        setLib({...data,frames})
        const initial={...blank,source:'sample',needs:first.needs,log:[{...first,text:data.demo,speaker:'Customer'}]}
        setSession(initial)
        capture(initial,'Turn','Sample request')
      }
    }).catch(err=>{if(active)setError(err.message)})
    return ()=>{active=false}
  },[])
  async function run(task) {
    setError('');setBusy(true)
    try {await task()} catch(err){setError(err.message)} finally{setBusy(false)}
  }
  function reset() {
    setSession(blank);setText('');setSpeaker('Customer');setError('');setPage('Consultation')
  }
  function send(message,source) {
    if ((!message.trim() && !source) || busy || recording) return
    run(async()=>{
      if(source && source!=='sample') message=(await api('transcripts/'+source)).text
      const prior=source ? blank : session
      const role=source?'Transcript':speaker
      const response=await api('turn',{text:message,speaker:role,previous:prior.needs,use_model:model})
      const keepCheck=role==='Associate' && !response.warnings.length
      const next={...prior,needs:response.needs,confirmed:keepCheck && prior.confirmed,result:keepCheck?prior.result:null,source:source||prior.source,
        log:[...prior.log,{...response,text:message,speaker:role}]}
      setSession(next)
      capture(next,'Turn',role+' · '+(response.warnings.length ? response.warnings.length+' alerts' : response.engine))
      setText('')
    })
  }
  function choose(id) {
    if(!id) return reset()
    if(id==='sample') return send(lib.demo,id)
    send('',id)
  }
  function edit(k,v) {
    setSession({...session,needs:{...session.needs,[k]:v},confirmed:false,result:null})
  }
  function confirm() {
    const invalid = document.querySelector('.fields input:invalid')
    if (invalid) {invalid.reportValidity();return}
    run(async()=>{
      const result=await api('check',session.needs)
      const reviewed={...session,result,confirmed:true}
      setSession(reviewed)
      capture(reviewed,'Catalog check',result.action)
    })
  }
  if(!lib)return <main>{error||'Opening Caralays…'}</main>
  return <>
    <header><nav>
      <div className="brand"><AudioLines/>Caralays</div>
      <div className="tabs">{pages.map(([title,Icon])=><button key={title} disabled={busy||recording} className={page===title?'active':''} onClick={()=>setPage(title)}><Icon size={17}/>{title}</button>)}</div>
      <span className="source"><i/>{lib.source}</span>
    </nav></header>
    <main>
      {lib.hosted && <small className="demoNote">Public demo · Use fictional details only. Local voice and Qwen are available in the desktop setup.</small>}
      {error && <div role="alert" className="warning">{error}</div>}
      {page==='Replay' && <Replay events={events} restore={restore} clear={()=>setEvents([])}/>}
      {page==='Evaluate' && <Evaluation frames={lib.frames}/>}
      {page==='Catalog' && <Catalog frames={lib.frames} select={setSelected}/>}
      {page==='Consultation' && <>
        <div className="spread heading"><div><h1>Store consultation</h1>
          <small>{lib.count} frames · Simulated stock and delivery · Frame prices only</small></div>
          <button disabled={busy||recording} onClick={reset}><Plus size={18}/>New consultation</button>
        </div>
        <Action session={session}/>
        <fieldset className="grid" disabled={busy}>
          <section className="panel talk">
            <div className="spread"><h2><MessageCircle/>Conversation</h2>
              <select disabled={recording} aria-label="Load conversation" value={session.source} onChange={e=>choose(e.target.value)}>
                <option value="">New session</option><option value="sample">Sample request</option>
                {lib.ids.map(id=><option value={id} key={id}>Transcript {id}</option>)}
              </select>
            </div>
            <Thread log={session.log}/>
            <div className="composer">
              <textarea aria-label="Message" placeholder={speaker==='Customer'?'Add the next customer request…':'Enter the price, discount or delivery promise…'} value={text} maxLength={20000} onChange={e=>setText(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(text)}}}/>
              <div className="spread">
                <select aria-label="Speaker" value={speaker} onChange={e=>setSpeaker(e.target.value)}><option>Customer</option><option>Associate</option></select>
                <div className="line">
                  {lib.voice && <Voice onBusy={setRecording} onError={setError} append={words=>setText(v=>(v+' '+words).trim())}/>}
                  <button className="primary" aria-label="Send message" disabled={recording||!text.trim()} onClick={()=>send(text)}><Send size={16}/></button>
                </div>
              </div>
            </div>
            {lib.voice && <small>Local microphone · Get consent first. Review each recording before sending.</small>}
            {lib.model?<label className="line"><input type="checkbox" checked={model} onChange={e=>setModel(e.target.checked)}/>Use local {lib.model} for new turns</label>:<small>Rule-based extraction · Review before confirming</small>}
          </section>
          <Review session={session} lib={lib} edit={edit} confirm={confirm} busy={busy||recording}/>
        </fieldset>
        {busy && <p role="status">Checking details…</p>}
        {session.result && session.result.matches.length>0 && <>
          <div className="spread heading"><h2><Check/>Matching frames</h2><button onClick={()=>setPage('Catalog')}>View catalog<ChevronRight size={16}/></button></div>
          <div className="frames picks">{session.result.matches.map(item=><Frame key={item.id} item={item} select={setSelected}/>)}</div>
        </>}
      </>}
      {selected && <Offer item={selected} needs={session.needs} close={()=>setSelected(null)} record={(offer,discount)=>capture(session,'Offer',offer.product.name+' · '+offer.status,{offer,discount})}/>}
    </main>
  </>
}
