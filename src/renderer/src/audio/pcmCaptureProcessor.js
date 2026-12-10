/**
 * Live ASR PCM capture worklet (VRS-135 / VRS-180 / VRS-141 / VRS-175).
 *
 * EXPLICIT MONO MIX TAP: the source MediaStream may be multichannel.
 * This processor averages all input channels into a single mono buffer for the
 * existing 16 kHz transcription pipeline. That mono mix is NOT the device's
 * source topology — use AudioCaptureService.inspectDeviceTopology() for that.
 *
 * RECORDING TEE (VRS-141): when `recordingEnabled` is true (via port message),
 * also posts an interleaved Float32 buffer preserving channel count/order with
 * no downmix. ASR continues to receive only the mono tap.
 *
 * LTC CHANNEL TAP (VRS-175): when `ltcChannelIndex` is a non-negative integer,
 * post a per-channel Float32 buffer for that channel index. The ASR mono mix
 * is unchanged. When the channel index is out of range for the current stream
 * (e.g. a mono mic when the operator picked channel 4), no LTC frame is
 * posted for that block.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.recordingEnabled = false
    this.ltcChannelIndex = -1
    this.channelMode = 'mono-mix'
    this.port.onmessage = (event) => {
      if (!event?.data || typeof event.data !== 'object') return
      if ('recordingEnabled' in event.data) {
        this.recordingEnabled = Boolean(event.data.recordingEnabled)
      }
      if ('ltcChannelIndex' in event.data) {
        const value = event.data.ltcChannelIndex
        this.ltcChannelIndex = Number.isInteger(value) && value >= 0 ? value : -1
      }
      if ('channelMode' in event.data) {
        const mode = event.data.channelMode
        this.channelMode = mode === 'left-only' || mode === 'right-only' ? mode : 'mono-mix'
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
    if (this.channelMode === 'left-only' && channels[0]) {
      mono.set(channels[0])
    } else if (this.channelMode === 'right-only') {
      const target = channelCount >= 2 ? channels[1] : channels[0]
      if (target) mono.set(target)
    } else {
      for (let c = 0; c < channelCount; c++) {
        const channel = channels[c]
        if (!channel) continue
        for (let i = 0; i < frameLength; i++) {
          mono[i] += channel[i] / channelCount
        }
      }
    }

    let sum = 0
    for (let i = 0; i < frameLength; i++) {
      const sample = mono[i]
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / frameLength)

    const transfer = [mono.buffer]
    const payload = { rms, samples: mono, channelCount, endFrame: currentFrame + frameLength }

    if (this.recordingEnabled) {
      const interleaved = new Float32Array(frameLength * channelCount)
      for (let i = 0; i < frameLength; i++) {
        for (let c = 0; c < channelCount; c++) {
          const channel = channels[c]
          interleaved[i * channelCount + c] = channel ? channel[i] : 0
        }
      }
      payload.interleaved = interleaved
      transfer.push(interleaved.buffer)
    }

    if (this.ltcChannelIndex >= 0 && this.ltcChannelIndex < channelCount) {
      const source = channels[this.ltcChannelIndex]
      if (source) {
        const ltcChannel = new Float32Array(frameLength)
        ltcChannel.set(source)
        payload.ltcChannel = ltcChannel
        payload.ltcChannelIndex = this.ltcChannelIndex
        transfer.push(ltcChannel.buffer)
      }
    }

    this.port.postMessage(payload, transfer)
    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)
