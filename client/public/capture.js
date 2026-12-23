class MonoCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel && channel.length) {
      // Copy frame buffer because Web Audio reuses backing memory across blocks.
      this.port.postMessage(channel.slice())
    }
    return true
  }
}

registerProcessor('mono-capture', MonoCapture)
