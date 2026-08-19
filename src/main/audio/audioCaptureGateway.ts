import { AUDIO_QUEUE_CAPACITY_SAMPLES, type AudioCaptureStats } from '../../shared/audioCapture'
import { DropOldestPcmQueue } from '../../shared/dropOldestPcmQueue'

export type AudioFrameConsumer = (pcm16: Int16Array) => void

/**
 * Main-process PCM16 inbox. Until VRS-137 attaches a real consumer, unpaused
 * mode discards drained audio so an idle engine does not inflate drop counts.
 */
export class AudioCaptureGateway {
  private readonly queue: DropOldestPcmQueue
  private consumerPaused = false
  private consumer: AudioFrameConsumer | null = null

  constructor(capacitySamples: number = AUDIO_QUEUE_CAPACITY_SAMPLES) {
    this.queue = new DropOldestPcmQueue(capacitySamples)
  }

  pushFrame(pcm16: Int16Array): void {
    this.queue.push(pcm16)
    this.drainIfRunning()
  }

  setConsumer(consumer: AudioFrameConsumer | null): void {
    this.consumer = consumer
    this.drainIfRunning()
  }

  setConsumerPaused(paused: boolean): void {
    this.consumerPaused = paused
    this.drainIfRunning()
  }

  getStats(): AudioCaptureStats {
    return {
      queueLength: this.queue.size,
      capacity: this.queue.capacity,
      droppedFrames: this.queue.droppedFrames,
      consumerPaused: this.consumerPaused
    }
  }

  drain(maxSamples: number): Int16Array {
    return this.queue.drain(maxSamples)
  }

  reset(): void {
    this.queue.clear()
    this.consumer = null
    this.consumerPaused = false
  }

  private drainIfRunning(): void {
    if (this.consumerPaused) return
    if (this.queue.size === 0) return
    const frame = this.queue.drain(this.queue.size)
    if (this.consumer && frame.length > 0) {
      this.consumer(frame)
    }
  }
}

let gateway: AudioCaptureGateway | null = null

export function getAudioCaptureGateway(): AudioCaptureGateway {
  if (!gateway) {
    gateway = new AudioCaptureGateway()
  }
  return gateway
}

export function resetAudioCaptureGateway(): void {
  gateway?.reset()
  gateway = null
}
