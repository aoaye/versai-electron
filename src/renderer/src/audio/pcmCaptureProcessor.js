/**
 * Live ASR PCM capture worklet (VRS-135 / VRS-180 / VRS-141).
 *
 * EXPLICIT MONO MIX TAP: the source MediaStream may be multichannel.
 * This processor averages all input channels into a single mono buffer for the
 * existing 16 kHz transcription pipeline. That mono mix is NOT the device's
 * source topology — use AudioCaptureService.inspectDeviceTopology() for that.
 *
 * RECORDING TEE (VRS-141): when `recordingEnabled` is true (via port message),
 * also posts an interleaved Float32 buffer preserving channel count/order with
 * no downmix. ASR continues to receive only the mono tap.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.recordingEnabled = false
    this.port.onmessage = (event) => {
      if (event?.data && typeof event.data === 'object' && 'recordingEnabled' in event.data) {
        this.recordingEnabled = Boolean(event.data.recordingEnabled)
      }
    }
  }

  process(inputs) {
    const channels = inputs[0]
    if (!channels || channels.length === 0) {
      return true
    }

    const frameLength = channels[0]?.length ?? 0
    if (frameLength === 0) {
      return true
    }

    const channelCount = channels.length
    const mono = new Float32Array(frameLength)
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

    if (this.recordingEnabled) {
      const interleaved = new Float32Array(frameLength * channelCount)
      for (let i = 0; i < frameLength; i++) {
        for (let c = 0; c < channelCount; c++) {
          const channel = channels[c]
          interleaved[i * channelCount + c] = channel ? channel[i] : 0
        }
      }
      this.port.postMessage({ rms, samples: mono, interleaved, channelCount }, [
        mono.buffer,
        interleaved.buffer
      ])
    } else {
      this.port.postMessage({ rms, samples: mono, channelCount }, [mono.buffer])
    }
    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)
