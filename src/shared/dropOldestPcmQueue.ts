import { AUDIO_QUEUE_CAPACITY_SAMPLES } from './audioCapture'

export interface DropOldestPcmQueueStats {
  droppedFrames: number
  droppedSamples: number
}

/**
 * Bounded PCM16 ring that drops oldest samples when the consumer lags.
 * Frame = one incoming push. `droppedFrames` counts pushes that discarded queued audio.
 */
export class DropOldestPcmQueue {
  private readonly capacitySamples: number
  private buffer: Int16Array
  private length = 0
  readonly stats: DropOldestPcmQueueStats = { droppedFrames: 0, droppedSamples: 0 }

  constructor(capacitySamples: number = AUDIO_QUEUE_CAPACITY_SAMPLES) {
    this.capacitySamples = Math.max(1, Math.floor(capacitySamples))
    this.buffer = new Int16Array(this.capacitySamples)
  }

  get capacity(): number {
    return this.capacitySamples
  }

  get size(): number {
    return this.length
  }

  get droppedFrames(): number {
    return this.stats.droppedFrames
  }

  push(chunk: Int16Array): void {
    if (chunk.length === 0) return

    if (chunk.length >= this.capacitySamples) {
      const overflow = this.length + (chunk.length - this.capacitySamples)
      this.recordDrop(Math.max(this.length, overflow), true)
      this.buffer.set(chunk.subarray(chunk.length - this.capacitySamples))
      this.length = this.capacitySamples
      return
    }

    const free = this.capacitySamples - this.length
    if (chunk.length > free) {
      const drop = chunk.length - free
      this.recordDrop(drop, true)
      this.buffer.copyWithin(0, drop, this.length)
      this.length -= drop
    }

    this.buffer.set(chunk, this.length)
    this.length += chunk.length
  }

  drain(maxSamples: number): Int16Array {
    const n = Math.min(Math.max(0, Math.floor(maxSamples)), this.length)
    const out = this.buffer.slice(0, n)
    this.buffer.copyWithin(0, n, this.length)
    this.length -= n
    return out
  }

  clear(): void {
    this.length = 0
  }

  private recordDrop(samples: number, asFrame: boolean): void {
    if (samples <= 0) return
    this.stats.droppedSamples += samples
    if (asFrame) this.stats.droppedFrames += 1
  }
}
