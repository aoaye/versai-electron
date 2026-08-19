class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channels = inputs[0]
    if (!channels || channels.length === 0) {
      return true
    }
    const channel = channels[0]
    if (!channel || channel.length === 0) {
      return true
    }
    let sum = 0
    for (let i = 0; i < channel.length; i++) {
      const sample = channel[i]
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / channel.length)
    const copy = new Float32Array(channel)
    this.port.postMessage({ rms, samples: copy }, [copy.buffer])
    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)
