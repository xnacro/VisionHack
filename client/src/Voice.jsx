import {useEffect, useRef, useState} from 'react'
import {Mic, Square} from 'lucide-react'

export default function Voice({append, onError, onBusy}) {
  const current = useRef(null)
  const [stage,setStage] = useState('idle')
  const [language,setLanguage] = useState('auto')
  function release() {
    const rec=current.current
    if (!rec) return
    current.current=null
    clearTimeout(rec.timer)
    rec.stream?.getTracks().forEach(track=>track.stop())
    rec.node?.disconnect()
    rec.context.close()
    return rec
  }
  useEffect(()=>()=>{release()},[])
  async function stop() {
    const rec=release()
    if (!rec) return
    setStage('processing')
    try {
      const response=await fetch('/api/speech?language='+language,{
        method:'POST',body:new Blob(rec.chunks,{type:'application/octet-stream'})
      })
      const data=await response.json()
      if (!response.ok) throw new Error(data.detail)
      append(data.text)
    } catch(e) {onError(e.message)}
    finally {setStage('idle');onBusy(false)}
  }
  async function start() {
    onError('');setStage('starting');onBusy(true)
    try {
      const rec={context:new AudioContext({sampleRate:16000}),chunks:[]}
      current.current=rec
      await rec.context.resume()
      await rec.context.audioWorklet.addModule('/capture.js')
      rec.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
      if (rec!==current.current) {
        rec.stream.getTracks().forEach(t=>t.stop())
        return
      }
      rec.node=new AudioWorkletNode(rec.context,'mono-capture')
      rec.node.port.onmessage=e=>rec.chunks.push(e.data)
      rec.context.createMediaStreamSource(rec.stream).connect(rec.node).connect(rec.context.destination)
      rec.timer=setTimeout(stop,30000)
      setStage('recording')
    } catch {
      release();setStage('idle');onBusy(false)
      onError('Microphone unavailable. Check permission or type the message.')
    }
  }
  return <>
    <select className="language" aria-label="Recording language" disabled={stage!=='idle'} value={language} onChange={e=>setLanguage(e.target.value)}>
      <option value="auto">Auto</option><option value="hi">Hindi</option><option value="en">English</option>
    </select>
    {stage==='idle'?<button aria-label="Record a turn" title="Record locally for up to 30 seconds" onClick={start}><Mic size={16}/></button>:
      <button className="stop" disabled={stage!=='recording'} onClick={stop}><Square size={12}/>{stage==='recording'?'Stop':'…'}</button>}
  </>
}
