import type { ProductionCommandResult } from './types'

/**
 * In-memory idempotency cache for non-repeatable / keyed commands.
 * Bounded FIFO eviction so transports cannot grow memory without limit.
 */
export class ProductionIdempotencyCache {
  private readonly entries = new Map<string, ProductionCommandResult>()

  constructor(private readonly maxEntries = 512) {}

  static cacheKey(commandId: string, idempotencyKey: string): string {
    return `${commandId}\0${idempotencyKey}`
  }

  get(commandId: string, idempotencyKey: string): ProductionCommandResult | null {
    return this.entries.get(ProductionIdempotencyCache.cacheKey(commandId, idempotencyKey)) ?? null
  }

  set(commandId: string, idempotencyKey: string, result: ProductionCommandResult): void {
    const key = ProductionIdempotencyCache.cacheKey(commandId, idempotencyKey)
    if (this.entries.has(key)) {
      this.entries.delete(key)
    }
    this.entries.set(key, result)
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}
