/**
 * Capped concurrent queue for on-demand media thumbnail generation (VRS-066 / VRS-068).
 * Pure — no DOM/Electron imports.
 */

export interface ThumbnailQueueOptions {
  concurrency?: number
  /** Max pending ids (queued, not yet started). Oldest dropped when exceeded. */
  maxQueueDepth?: number
  process: (id: string) => Promise<void>
}

export interface ThumbnailQueue {
  enqueue: (id: string) => void
  /** Drop a pending id (e.g. media deleted). In-flight work may still finish. */
  cancel: (id: string) => void
  clear: () => void
  /** IDs currently queued or in-flight (for tests). */
  pendingSize: () => number
  /** Waiting-only count (excludes in-flight). */
  queuedSize: () => number
  /** In-flight worker count (for tests). */
  activeCount: () => number
}

const DEFAULT_MAX_QUEUE_DEPTH = 64

export function createThumbnailQueue(options: ThumbnailQueueOptions): ThumbnailQueue {
  const concurrency = Math.max(1, options.concurrency ?? 2)
  const maxQueueDepth = Math.max(1, options.maxQueueDepth ?? DEFAULT_MAX_QUEUE_DEPTH)
  const seen = new Set<string>()
  const inFlight = new Set<string>()
  const queue: string[] = []
  let active = 0

  const pump = (): void => {
    while (active < concurrency && queue.length > 0) {
      const id = queue.shift()!
      active++
      inFlight.add(id)
      void Promise.resolve(options.process(id))
        .catch(() => {
          /* caller logs failures */
        })
        .finally(() => {
          active--
          inFlight.delete(id)
          seen.delete(id)
          pump()
        })
    }
  }

  return {
    enqueue(id: string) {
      if (!id || seen.has(id)) return
      seen.add(id)
      queue.push(id)
      while (queue.length > maxQueueDepth) {
        const dropped = queue.shift()!
        seen.delete(dropped)
      }
      pump()
    },
    cancel(id: string) {
      if (!id || inFlight.has(id)) return
      const idx = queue.indexOf(id)
      if (idx >= 0) {
        queue.splice(idx, 1)
        seen.delete(id)
      }
    },
    clear() {
      for (const id of queue) {
        seen.delete(id)
      }
      queue.length = 0
      // Keep in-flight ids in `seen` until they finish so they aren't re-queued mid-run.
    },
    pendingSize: () => seen.size,
    queuedSize: () => queue.length,
    activeCount: () => active
  }
}
