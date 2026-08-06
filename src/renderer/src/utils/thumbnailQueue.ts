/**
 * Capped concurrent queue for on-demand media thumbnail generation (VRS-066).
 * Pure — no DOM/Electron imports.
 */

export interface ThumbnailQueueOptions {
  concurrency?: number
  process: (id: string) => Promise<void>
}

export interface ThumbnailQueue {
  enqueue: (id: string) => void
  clear: () => void
  /** IDs currently queued or in-flight (for tests). */
  pendingSize: () => number
  /** In-flight worker count (for tests). */
  activeCount: () => number
}

export function createThumbnailQueue(options: ThumbnailQueueOptions): ThumbnailQueue {
  const concurrency = Math.max(1, options.concurrency ?? 2)
  const seen = new Set<string>()
  const queue: string[] = []
  let active = 0

  const pump = (): void => {
    while (active < concurrency && queue.length > 0) {
      const id = queue.shift()!
      active++
      void Promise.resolve(options.process(id))
        .catch(() => {
          /* caller logs failures */
        })
        .finally(() => {
          active--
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
      pump()
    },
    clear() {
      queue.length = 0
      // Keep in-flight ids in `seen` until they finish so they aren't re-queued mid-run.
    },
    pendingSize: () => seen.size,
    activeCount: () => active
  }
}
