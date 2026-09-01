/**
 * Newest-preferring bounded video frame queue.
 * When full, drops the oldest slot so a slow NDI consumer cannot grow memory
 * or block the Live capture path.
 */
export class NewestPreferringFrameQueue<T> {
  private readonly capacity: number
  private readonly slots: T[] = []
  private dropped = 0

  constructor(capacity: number = 2) {
    this.capacity = Math.max(1, Math.floor(capacity))
  }

  get size(): number {
    return this.slots.length
  }

  get droppedFrames(): number {
    return this.dropped
  }

  push(frame: T): void {
    if (this.slots.length >= this.capacity) {
      this.slots.shift()
      this.dropped += 1
    }
    this.slots.push(frame)
  }

  /** Take the newest frame and discard older queued frames. */
  takeNewest(): T | null {
    if (this.slots.length === 0) return null
    const newest = this.slots[this.slots.length - 1]!
    if (this.slots.length > 1) {
      this.dropped += this.slots.length - 1
    }
    this.slots.length = 0
    return newest
  }

  clear(): void {
    this.slots.length = 0
  }
}
