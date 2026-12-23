import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'

const TARGET_RATE = 16000

function resampleTo16k(chunks, inputRate) {
  const total = chunks.reduce((sum, arr) => sum + arr.length, 0)
  const merged = new Float32Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  if (!inputRate || inputRate === TARGET_RATE) return merged
  const ratio = inputRate / TARGET_RATE
  const outLength = Math.max(1, Math.floor(merged.length / ratio))
  const output = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio))
    let sum = 0
    let count = 0
    for (let j = start; j < end; j++) {
      sum += merged[j]
      count++
    }
    output[i] = count ? sum / count : merged[start] || 0
  }
  return output
}

async function speech(chunks, language, consented, inputRate) {
  const pcm = resampleTo16k(chunks, inputRate)
  const response = await fetch(
    '/api/speech?language=' + language + '&consent=' + (consented ? 'true' : 'false'),
    {
      method: 'POST',
      headers: consented ? { 'X-Recording-Consent': 'true' } : {},
      body: new Blob([pcm.buffer], { type: 'application/octet-stream' }),
    },
  )
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail)
  return data.text
}

function flush(rec) {
  const chunks = rec.chunks
  const minSamples = (rec.inputRate || TARGET_RATE) / 2.5
  const send = rec.samples >= minSamples && (!rec.live || rec.heard)
  rec.samples = 0
  rec.quiet = 0
  rec.heard = false
  rec.chunks = []
  if (!send) return
  rec.queue = rec.queue
    .then(async () => {
      const words = await speech(chunks, rec.language, rec.consented, rec.inputRate)
      if (!words) return
      if (rec.live) rec.session = await rec.submit(words, rec.session)
      else rec.append(words)
    })
    .catch((e) => rec.onError(e.message))
}

function collect(rec, samples) {
  rec.chunks.push(samples)
  rec.samples += samples.length
  const power = samples.reduce((sum, x) => sum + x * x, 0) / samples.length
  const level = Math.min(1, Math.sqrt(power) * 7)
  if (rec.onLevel) rec.onLevel(level)
  if (!rec.live) return
  if (power > 0.00018) {
    rec.heard = true
    rec.quiet = 0
  } else {
    rec.quiet += samples.length
  }
  const sr = rec.inputRate || TARGET_RATE
  if ((rec.heard && rec.quiet > sr * 1.1) || rec.samples >= sr * 12) flush(rec)
}

function getBrowserRecognition() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export default function Voice({
  append,
  onError,
  onBusy,
  live,
  submit,
  session,
  consented,
  engine = 'whisper',
  language = 'en',
  onInterim,
  onLevel,
}) {
  const current = useRef(null)
  const recognitionRef = useRef(null)
  const [stage, setStage] = useState('idle')

  function release() {
    if (recognitionRef.current) {
      const rec = recognitionRef.current
      recognitionRef.current = null
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      try {
        rec.stop()
      } catch {
        /* ignore stop race */
      }
      if (onInterim) onInterim('')
    }
    const rec = current.current
    if (!rec) return null
    current.current = null
    clearTimeout(rec.timer)
    rec.stream?.getTracks().forEach((track) => track.stop())
    rec.node?.disconnect()
    rec.context.close().catch(() => {})
    if (onLevel) onLevel(0)
    return rec
  }

  useEffect(
    () => () => {
      release()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  async function stop() {
    if (recognitionRef.current) {
      release()
      setStage('idle')
      onBusy(false)
      return
    }
    const rec = release()
    if (!rec) return
    setStage('processing')
    if (!rec.live && rec.samples < (rec.inputRate || TARGET_RATE) / 2.5) {
      onError('Speak for at least half a second before stopping.')
    }
    flush(rec)
    await rec.queue
    setStage('idle')
    onBusy(false)
  }

  function startBrowserSpeech() {
    const SpeechRec = getBrowserRecognition()
    if (!SpeechRec) {
      onError('Browser live speech is not supported here. Switch to Local Whisper or type.')
      setStage('idle')
      onBusy(false)
      return
    }
    const rec = new SpeechRec()
    rec.continuous = Boolean(live)
    rec.interimResults = true
    rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN'
    let latestSession = session
    rec.onresult = async (event) => {
      let interim = ''
      let finalChunk = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript
        if (event.results[i].isFinal) finalChunk += piece + ' '
        else interim += piece
      }
      if (onInterim) onInterim(interim.trim())
      const trimmed = finalChunk.trim()
      if (trimmed) {
        if (live) latestSession = await submit(trimmed, latestSession)
        else append(trimmed)
      }
    }
    rec.onerror = (event) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        onError('Speech recognition error: ' + event.error)
      }
    }
    rec.onend = () => {
      if (recognitionRef.current === rec) {
        recognitionRef.current = null
        if (onInterim) onInterim('')
        setStage('idle')
        onBusy(false)
      }
    }
    recognitionRef.current = rec
    try {
      rec.start()
      setStage('recording')
    } catch {
      release()
      setStage('idle')
      onBusy(false)
      onError('Could not start browser speech recognition.')
    }
  }

  async function start() {
    if (!consented) {
      onError('Confirm recording consent before starting the microphone.')
      return
    }
    onError('')
    setStage('starting')
    onBusy(true)
    if (engine === 'browser') {
      startBrowserSpeech()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      const context = new AudioContext({ sampleRate: TARGET_RATE })
      const rec = {
        context,
        inputRate: context.sampleRate,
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
        onLevel,
        stream,
      }
      current.current = rec
      await context.resume()
      await context.audioWorklet.addModule('/capture.js')
      if (rec !== current.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      rec.node = new AudioWorkletNode(context, 'mono-capture')
      rec.node.port.onmessage = (e) => {
        if (rec === current.current) collect(rec, e.data)
      }
      const source = context.createMediaStreamSource(stream)
      source.connect(rec.node)
      stream.getAudioTracks()[0].onended = stop
      rec.timer = setTimeout(stop, live ? 180000 : 30000)
      setStage('recording')
    } catch {
      release()
      setStage('idle')
      onBusy(false)
      onError('Microphone unavailable. Check permission or type the message.')
    }
  }

  return stage === 'idle' ? (
    <button
      type="button"
      className="gIconBtn"
      aria-label="Record a turn"
      disabled={!consented}
      title={
        !consented
          ? 'Confirm recording consent first'
          : engine === 'browser'
            ? 'Start live browser speech recognition'
            : live
              ? 'Start hands-free local Whisper'
              : 'Record local Whisper dictation'
      }
      onClick={start}
    >
      <Mic size={18} />
    </button>
  ) : (
    <button type="button" className="gStopBtn" disabled={stage !== 'recording'} onClick={stop}>
      <Square size={11} />
      {stage === 'recording' ? 'Stop' : 'Transcribing…'}
    </button>
  )
}
