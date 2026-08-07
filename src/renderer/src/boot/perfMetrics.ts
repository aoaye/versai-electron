/**
 * Light Epic 16 / VRS-068 performance helpers (dev diagnostics, not a UI dashboard).
 * Prefer diagLog + these timers over ad-hoc console.time.
 */

export type PerfMetricName = 'search_ms' | 'slide_transition_ms' | 'memory_sample'

export function elapsedMs(startedAt: number, now: () => number = () => performance.now()): number {
  return Math.max(0, Math.round(now() - startedAt))
}

/** Start a high-resolution timer; call end() to get elapsed ms. */
export function startPerfTimer(now: () => number = () => performance.now()): {
  end: () => number
} {
  const t0 = now()
  return {
    end: () => elapsedMs(t0, now)
  }
}

export interface MemoryUsageSample {
  rss: number
  heapTotal: number
  heapUsed: number
  external: number
  arrayBuffers: number
  /** Optional Chromium renderer heap (when performance.memory is available). */
  jsHeapUsedSize?: number
  jsHeapTotalSize?: number
}

export function formatMemorySample(sample: MemoryUsageSample): Record<string, number> {
  const out: Record<string, number> = {
    rss: sample.rss,
    heapTotal: sample.heapTotal,
    heapUsed: sample.heapUsed,
    external: sample.external,
    arrayBuffers: sample.arrayBuffers
  }
  if (typeof sample.jsHeapUsedSize === 'number') {
    out.jsHeapUsedSize = sample.jsHeapUsedSize
  }
  if (typeof sample.jsHeapTotalSize === 'number') {
    out.jsHeapTotalSize = sample.jsHeapTotalSize
  }
  return out
}

/** Read optional Chromium `performance.memory` without throwing in Node/tests. */
export function readJsHeapMemory(
  perf:
    | { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }
    | undefined = typeof performance !== 'undefined'
    ? (performance as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } })
    : undefined
): Pick<MemoryUsageSample, 'jsHeapUsedSize' | 'jsHeapTotalSize'> {
  const mem = perf?.memory
  if (!mem) return {}
  return {
    jsHeapUsedSize: mem.usedJSHeapSize,
    jsHeapTotalSize: mem.totalJSHeapSize
  }
}
