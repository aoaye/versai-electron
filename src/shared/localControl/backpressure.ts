/**
 * Bounded outbound queue — drop-oldest under pressure.
 * Slow clients get a gap signal and must resynchronize via snapshot.
 */

export interface BoundedOutboundQueueStats {
  enqueued: number
  dropped: number
  depth: number
}

export class BoundedOutboundQueue<T> {
  private readonly items: T[] = []
  private dropped = 0
  private enqueued = 0

  constructor(private readonly capacity: number) {
    if (capacity < 1) throw new Error('capacity must be >= 1')
  }

  /** Returns number of dropped items from this push (0 or more). */
  push(item: T): number {
    this.enqueued += 1
    let droppedNow = 0
    while (this.items.length >= this.capacity) {
      this.items.shift()
      this.dropped += 1
      droppedNow += 1
    }
    this.items.push(item)
    return droppedNow
  }

  shift(): T | undefined {
    return this.items.shift()
  }

  clear(): void {
    this.items.length = 0
  }

  get depth(): number {
    return this.items.length
  }

  get stats(): BoundedOutboundQueueStats {
    return { enqueued: this.enqueued, dropped: this.dropped, depth: this.items.length }
  }
}
