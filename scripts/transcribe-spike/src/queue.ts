import { SAMPLE_RATE } from './schema'

export interface QueueStats {
  droppedChunks: number
  droppedAudioMs: number
  droppedBytes: number
}

export class DropOldestPcmQueue {
  private readonly capacitySamples: number
  private buffer: Float32Array
  private length = 0
  readonly stats: QueueStats = { droppedChunks: 0, droppedAudioMs: 0, droppedBytes: 0 }

  constructor(capacityMs: number) {
    this.capacitySamples = Math.max(1, Math.round((capacityMs / 1000) * SAMPLE_RATE))
    this.buffer = new Float32Array(this.capacitySamples)
  }

  push(chunk: Float32Array): void {
    if (chunk.length === 0) return
    if (chunk.length >= this.capacitySamples) {
      const overflow = chunk.length - this.capacitySamples
      this.recordDrop(overflow)
      this.buffer.set(chunk.subarray(chunk.length - this.capacitySamples))
      this.length = this.capacitySamples
      return
    }
    const free = this.capacitySamples - this.length
    if (chunk.length > free) {
      const drop = chunk.length - free
      this.recordDrop(drop)
      this.buffer.copyWithin(0, drop, this.length)
      this.length -= drop
    }
    this.buffer.set(chunk, this.length)
    this.length += chunk.length
  }

  drain(maxSamples: number): Float32Array {
    const n = Math.min(maxSamples, this.length)
    const out = this.buffer.slice(0, n)
    this.buffer.copyWithin(0, n, this.length)
    this.length -= n
    return out
  }

  snapshot(): Float32Array {
    return this.buffer.slice(0, this.length)
  }

  size(): number {
    return this.length
  }

  private recordDrop(samples: number): void {
    if (samples <= 0) return
    this.stats.droppedChunks += 1
    this.stats.droppedAudioMs += (samples / SAMPLE_RATE) * 1000
    this.stats.droppedBytes += samples * 4
  }
}
