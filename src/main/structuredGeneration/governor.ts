import type { InferencePriority } from '../../shared/structuredGeneration/types'
import { StructuredGenerationError } from '../../shared/structuredGeneration/errors'
import { withMlLock } from '../transcription/mlSerialize'

interface QueuedJob<T> {
  runId: string
  priority: InferencePriority
  signal?: AbortSignal
  run: () => Promise<T>
  resolve: (value: T) => void
  reject: (error: unknown) => void
}

const PRIORITY_RANK: Record<InferencePriority, number> = {
  'live-advisory': 3,
  interactive: 2,
  background: 1
}

export class StructuredGenerationGovernor {
  private serviceRunActive = false
  private activeRunId: string | null = null
  private readonly activeControllers = new Map<string, AbortController>()
  private readonly queue: QueuedJob<unknown>[] = []
  private draining = false

  setServiceRunActive(active: boolean): void {
    this.serviceRunActive = active
    if (active) {
      this.preemptAuthoring('Service run started')
    }
  }

  isServiceRunActive(): boolean {
    return this.serviceRunActive
  }

  getQueueDepth(): number {
    return this.queue.length + (this.activeRunId ? 1 : 0)
  }

  getActiveRunId(): string | null {
    return this.activeRunId
  }

  preemptAuthoring(reason: string): void {
    for (const [runId, controller] of this.activeControllers) {
      controller.abort(new StructuredGenerationError('PREEMPTED', reason))
      this.activeControllers.delete(runId)
    }
    const remaining: QueuedJob<unknown>[] = []
    for (const job of this.queue) {
      if (job.priority === 'live-advisory') {
        remaining.push(job)
        continue
      }
      job.reject(new StructuredGenerationError('PREEMPTED', reason))
    }
    this.queue.splice(0, this.queue.length, ...remaining)
    if (this.activeRunId && !this.activeControllers.has(this.activeRunId)) {
      this.activeRunId = null
    }
  }

  registerRunController(runId: string, controller: AbortController): void {
    this.activeControllers.set(runId, controller)
  }

  clearRunController(runId: string): void {
    this.activeControllers.delete(runId)
  }

  cancel(runId: string): boolean {
    const controller = this.activeControllers.get(runId)
    if (controller) {
      controller.abort(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
      this.activeControllers.delete(runId)
      if (this.activeRunId === runId) this.activeRunId = null
      return true
    }
    const index = this.queue.findIndex((job) => job.runId === runId)
    if (index >= 0) {
      const [job] = this.queue.splice(index, 1)
      job.reject(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
      return true
    }
    return false
  }

  async schedule<T>(
    runId: string,
    priority: InferencePriority,
    fn: () => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    if (signal?.aborted) {
      throw new StructuredGenerationError('CANCELLED', 'Run cancelled')
    }
    if (this.serviceRunActive && priority !== 'live-advisory') {
      throw new StructuredGenerationError('PREEMPTED', 'Service run is active')
    }

    return new Promise<T>((resolve, reject) => {
      const job: QueuedJob<T> = {
        runId,
        priority,
        signal,
        run: fn,
        resolve,
        reject
      }
      this.queue.push(job as QueuedJob<unknown>)
      this.queue.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority])
      void this.drainQueue()
    })
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return
    this.draining = true
    try {
      while (this.queue.length > 0 && !this.activeRunId) {
        const job = this.queue.shift()
        if (!job) break
        if (job.signal?.aborted) {
          job.reject(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
          continue
        }
        if (this.serviceRunActive && job.priority !== 'live-advisory') {
          job.reject(new StructuredGenerationError('PREEMPTED', 'Service run is active'))
          continue
        }
        this.activeRunId = job.runId
        try {
          const result = await withMlLock(async () => job.run(), { class: 'structured-gen' })
          job.resolve(result)
        } catch (error) {
          job.reject(error)
        } finally {
          if (this.activeRunId === job.runId) this.activeRunId = null
        }
      }
    } finally {
      this.draining = false
      if (this.queue.length > 0 && !this.activeRunId) {
        void this.drainQueue()
      }
    }
  }
}
