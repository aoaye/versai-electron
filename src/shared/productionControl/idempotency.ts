import type { ProductionCommandResult } from './types'

/**
 * In-memory idempotency cache for non-repeatable / keyed commands.
 * Transports share one logical cache per session (VRS-231 will own persistence).
 */
export class ProductionIdempotencyCache {
  private readonly entries = new Map<string, ProductionCommandResult>()

  static cacheKey(commandId: string, idempotencyKey: string): string {
    return `${commandId}\0${idempotencyKey}`
  }

  get(commandId: string, idempotencyKey: string): ProductionCommandResult | null {
    return this.entries.get(ProductionIdempotencyCache.cacheKey(commandId, idempotencyKey)) ?? null
  }

  set(commandId: string, idempotencyKey: string, result: ProductionCommandResult): void {
    this.entries.set(ProductionIdempotencyCache.cacheKey(commandId, idempotencyKey), result)
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}
