/**
 * Live ASR PCM capture worklet.
 *
 * EXPLICIT MONO MIX TAP (VRS-180): the source MediaStream may be multichannel.
 * This processor averages all input channels into a single mono buffer for the
 * existing 16 kHz transcription pipeline. That mono mix is NOT the device's
 * source topology — use AudioCaptureService.inspectDeviceTopology() for that.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channels = inputs[0]
    if (!channels || channels.length === 0) {
      return true
    }

    const frameLength = channels[0]?.length ?? 0
    if (frameLength === 0) {
      return true
    }

    const mono = new Float32Array(frameLength)
    const channelCount = channels.length
    for (let c = 0; c < channelCount; c++) {
      const channel = channels[c]
      if (!channel) continue
      for (let i = 0; i < frameLength; i++) {
        mono[i] += channel[i] / channelCount
      }
    }

    let sum = 0
    for (let i = 0; i < frameLength; i++) {
      const sample = mono[i]
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / frameLength)
    this.port.postMessage({ rms, samples: mono }, [mono.buffer])
    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)
