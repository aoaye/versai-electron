import type { LyricLineFeatures } from './types'

/**
 * Bounded LRU-ish cache keyed by sourceRevision → lineId → features.
 * Hard cap on total line entries; invalidate on revision change.
 */
export class LyricFeatureCache {
  private readonly maxLines: number
  private revision: string | null = null
  private readonly byLineId = new Map<string, LyricLineFeatures>()
  private readonly order: string[] = []

  constructor(maxLines: number) {
    this.maxLines = Math.max(1, maxLines)
  }

  get(sourceRevision: string, lineId: string): LyricLineFeatures | undefined {
    if (this.revision !== sourceRevision) return undefined
    return this.byLineId.get(lineId)
  }

  set(features: LyricLineFeatures): void {
    if (this.revision !== features.sourceRevision) {
      this.clear()
      this.revision = features.sourceRevision
    }

    if (this.byLineId.has(features.lineId)) {
      this.byLineId.set(features.lineId, features)
      return
    }

    while (this.byLineId.size >= this.maxLines && this.order.length > 0) {
      const evict = this.order.shift()
      if (evict) this.byLineId.delete(evict)
    }

    this.byLineId.set(features.lineId, features)
    this.order.push(features.lineId)
  }

  size(): number {
    return this.byLineId.size
  }

  clear(sourceRevision?: string): void {
    if (sourceRevision !== undefined && this.revision !== sourceRevision) {
      return
    }
    this.byLineId.clear()
    this.order.length = 0
    this.revision = null
  }
}
