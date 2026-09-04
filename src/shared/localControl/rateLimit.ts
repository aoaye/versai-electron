/** Sliding-window rate limiter (per connection). */

export class SlidingWindowRateLimiter {
  private readonly timestamps: number[] = []

  constructor(
    private readonly limitPerSec: number,
    private readonly windowMs = 1000
  ) {}

  /** Returns true when the event is allowed. */
  allow(nowMs: number = Date.now()): boolean {
    const cutoff = nowMs - this.windowMs
    while (this.timestamps.length > 0 && this.timestamps[0]! < cutoff) {
      this.timestamps.shift()
    }
    if (this.timestamps.length >= this.limitPerSec) {
      return false
    }
    this.timestamps.push(nowMs)
    return true
  }
}
