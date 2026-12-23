import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'

const rate = 16000

async function speech(chunks, language, consented) {
  const response = await fetch('/api/speech?language=' + language + '&consent=' + (consented ? 'true' : 'false'), {
    method: 'POST',
    headers: consented ? { 'X-Recording-Consent': 'true' } : {},
    body: new Blob(chunks, { type: 'application/octet-stream' }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail)
  return data.text
}

function flush(rec) {
  const chunks = rec.chunks
  const send = rec.samples >= rate / 3 && (!rec.live || rec.heard)
  rec.samples = 0
  rec.quiet = 0
  rec.heard = false
  rec.chunks = []
  if (!send) return
  rec.queue = rec.queue
    .then(async () => {
      const words = await speech(chunks, rec.language, rec.consented)
      if (rec.live) rec.session = await rec.submit(words, rec.session)
      else rec.append(words)
    })
    .catch((e) => rec.onError(e.message))
}

function collect(rec, samples) {
  rec.chunks.push(samples)
  rec.samples += samples.length
  if (!rec.live) return
  const power = samples.reduce((sum, x) => sum + x * x, 0) / samples.length
  if (power > 0.00025) {
    rec.heard = true
    rec.quiet = 0
  } else {
    rec.quiet += samples.length
  }
  if ((rec.heard && rec.quiet > rate * 0.85) || rec.samples >= rate * 12) flush(rec)
}

export default function Voice({ append, onError, onBusy, live, submit, session }) {
  const current = useRef(null)
  const [stage, setStage] = useState('idle')
  const [language, setLanguage] = useState('auto')
  const [consented, setConsented] = useState(false)
  function release() {
    const rec = current.current
    if (!rec) return
    current.current = null
    clearTimeout(rec.timer)
    rec.stream?.getTracks().forEach((track) => track.stop())
    rec.node?.disconnect()
    rec.context.close()
    return rec
  }
  useEffect(
    () => () => {
      release()
    },
    [],
  )
  async function stop() {
    const rec = release()
    if (!rec) return
    setStage('processing')
    if (!rec.live && rec.samples < rate / 3) onError('Record a longer message.')
    flush(rec)
    await rec.queue
    setStage('idle')
    onBusy(false)
  }
  async function start() {
    if (!consented) {
      onError('Confirm recording consent before starting the microphone.')
      return
    }
    onError('')
    setStage('starting')
    onBusy(true)
    try {
      const rec = {
        context: new AudioContext({ sampleRate: rate }),
        chunks: [],
        samples: 0,
        quiet: 0,
        queue: Promise.resolve(),
        live,
        submit,
        session,
        language,
        consented,
        append,
        onError,
      }
      current.current = rec
      await rec.context.resume()
      await rec.context.audioWorklet.addModule('/capture.js')
      rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (rec !== current.current) {
        rec.stream.getTracks().forEach((t) => t.stop())
        return
      }
      rec.node = new AudioWorkletNode(rec.context, 'mono-capture')
      rec.node.port.onmessage = (e) => {
        if (rec === current.current) collect(rec, e.data)
      }
      rec.context.createMediaStreamSource(rec.stream).connect(rec.node).connect(rec.context.destination)
      rec.stream.getAudioTracks()[0].onended = stop
      rec.timer = setTimeout(stop, live ? 180000 : 30000)
      setStage('recording')
    } catch {
      release()
      setStage('idle')
      onBusy(false)
      onError('Microphone unavailable. Check permission or type the message.')
    }
  }
  return (
    <>
      <label className="line" title="Explicit speaker consent required before audio transcription">
        <input
          type="checkbox"
          aria-label="Recording consent confirmed"
          checked={consented}
          disabled={stage !== 'idle'}
          onChange={(e) => setConsented(e.target.checked)}
        />
        <small>Consent</small>
      </label>
      <select
        className="language"
        aria-label="Recording language"
        disabled={stage !== 'idle'}
        value={language}
        onChange={(e) => setLanguage(e.target.value)}
      >
        <option value="auto">Auto</option>
        <option value="hi">Hindi</option>
        <option value="en">English</option>
      </select>
      {stage === 'idle' ? (
        <button
          aria-label="Record a turn"
          disabled={!consented}
          title={
            !consented
              ? 'Confirm recording consent first'
              : live
                ? 'Start hands-free turns'
                : 'Record up to 30 seconds'
          }
          onClick={start}
        >
          <Mic size={16} />
        </button>
      ) : (
        <button className="stop" disabled={stage !== 'recording'} onClick={stop}>
          <Square size={12} />
          {stage === 'recording' ? 'Stop' : '…'}
        </button>
      )}
    </>
  )
}
