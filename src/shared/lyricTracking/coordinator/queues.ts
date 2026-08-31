export interface BoundedQueueOptions {
  maxSize: number
}

/**
 * Drop-oldest bounded queue for ordered factual / committed work.
 */
export class BoundedQueue<T> {
  private readonly maxSize: number
  private readonly items: T[] = []
  private dropped = 0

  constructor(options: BoundedQueueOptions) {
    this.maxSize = Math.max(1, options.maxSize)
  }

  push(item: T): void {
    if (this.items.length >= this.maxSize) {
      this.items.shift()
      this.dropped += 1
    }
    this.items.push(item)
  }

  drain(): T[] {
    const out = this.items.splice(0, this.items.length)
    return out
  }

  size(): number {
    return this.items.length
  }

  droppedCount(): number {
    return this.dropped
  }
}

/**
 * Latest-only coalesce slot for provisional transcript updates.
 */
export class CoalesceSlot<T> {
  private value: T | null = null
  private overwrites = 0

  set(value: T): void {
    if (this.value !== null) this.overwrites += 1
    this.value = value
  }

  take(): T | null {
    const out = this.value
    this.value = null
    return out
  }

  overwriteCount(): number {
    return this.overwrites
  }

  hasValue(): boolean {
    return this.value !== null
  }
}
