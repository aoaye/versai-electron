import { AUDIO_QUEUE_CAPACITY_SAMPLES, type AudioCaptureStats } from '../../shared/audioCapture'
import { DropOldestPcmQueue } from '../../shared/dropOldestPcmQueue'
import { getVadPipeline } from './vadPipeline'

export type AudioFrameConsumer = (pcm16: Int16Array, capturedEndMs?: number) => void

/**
 * Main-process PCM16 inbox. Drained frames feed the VAD pipeline (VRS-136).
 * Until VRS-137 attaches a PCM subscriber, audio is still drained so an idle
 * engine does not inflate drop counts.
 */
export class AudioCaptureGateway {
  private readonly queue: DropOldestPcmQueue
  private consumerPaused = false
  private consumer: AudioFrameConsumer | null = null
  private vadInstalled = false
  private capturedEndMs: number | undefined

  constructor(capacitySamples: number = AUDIO_QUEUE_CAPACITY_SAMPLES) {
    this.queue = new DropOldestPcmQueue(capacitySamples)
  }

  /** Install the default VAD drain consumer once (idempotent). */
  ensureVadConsumer(): void {
    if (this.vadInstalled) return
    this.vadInstalled = true
    this.consumer = getVadPipeline().consumeFrame
    this.drainIfRunning()
  }

  pushFrame(pcm16: Int16Array, capturedEndMs?: number): void {
    this.capturedEndMs = capturedEndMs
    this.queue.push(pcm16)
    this.drainIfRunning()
  }

  setConsumer(consumer: AudioFrameConsumer | null): void {
    this.consumer = consumer
    this.vadInstalled = false
    this.drainIfRunning()
  }

  setConsumerPaused(paused: boolean): void {
    this.consumerPaused = paused
    this.queue.clear()
    if (!paused) this.drainIfRunning()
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
    this.vadInstalled = false
  }

  private drainIfRunning(): void {
    if (this.consumerPaused) return
    if (this.queue.size === 0) return
    const frame = this.queue.drain(this.queue.size)
    if (this.consumer && frame.length > 0) {
      this.consumer(frame, this.capturedEndMs)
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
