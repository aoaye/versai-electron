/**
 * Live ML mutual-exclusion scheduler (VRS-323).
 * Preserves single-runner exclusion while giving ASR priority over queued embeddings.
 */

import {
  DEFAULT_MAX_QUEUED_EMBEDDINGS,
  getActiveMlHardwareClass,
  ML_CONTENTION_POLICY_VERSION,
  ML_JOB_PRIORITIES,
  type MlJobClass
} from '../../shared/transcription/mlContentionGates'

export type { MlJobClass }
export { DEFAULT_MAX_QUEUED_EMBEDDINGS, ML_JOB_PRIORITIES }

export interface ScheduleMlOptions {
  class: MlJobClass
  /** Cancel older queued jobs of the same class with this key (typically live query id). */
  supersedeKey?: string
  signal?: AbortSignal
}

export interface MlSchedulerDiagnostics {
  profile: {
    policyVersion: string
    hardwareClass: string | null
  }
  queueDepth: number
  queueDepthByClass: Record<MlJobClass, number>
  activeJob: {
    class: MlJobClass
    startedAtMs: number
    supersedeKey?: string
    waitMs: number
  } | null
  lastWaitMs: number | null
  lastRunMs: number | null
  lastCancelReason: string | null
  cancelledCount: number
  completedCount: number
  overflowRejectedCount: number
}

export class MlJobCancelledError extends Error {
  readonly code = 'ML_JOB_CANCELLED' as const
  constructor(message = 'ML job cancelled') {
    super(message)
    this.name = 'MlJobCancelledError'
  }
}

export class MlLockOverflowError extends Error {
  readonly code = 'ML_LOCK_OVERFLOW' as const
  constructor(message = 'ML embedding queue overflow') {
    super(message)
    this.name = 'MlLockOverflowError'
  }
}

interface QueuedJob {
  id: number
  class: MlJobClass
  priority: number
  supersedeKey?: string
  enqueuedAtMs: number
  signal?: AbortSignal
  cancelled: boolean
  cancelReason: string | null
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  fn: () => Promise<unknown>
}

let nextJobId = 1
let maxQueuedEmbeddings = DEFAULT_MAX_QUEUED_EMBEDDINGS
let running: QueuedJob | null = null
let draining = false
const queue: QueuedJob[] = []

let lastWaitMs: number | null = null
let lastRunMs: number | null = null
let lastCancelReason: string | null = null
let cancelledCount = 0
let completedCount = 0
let overflowRejectedCount = 0
let activeStartedAtMs: number | null = null
let activeWaitMs: number | null = null

function emptyDepthByClass(): Record<MlJobClass, number> {
  return {
    asr: 0,
    embedding: 0,
    'model-lifecycle': 0,
    'structured-gen': 0
  }
}

function cancelQueuedJob(job: QueuedJob, reason: string): void {
  if (job.cancelled) return
  job.cancelled = true
  job.cancelReason = reason
  cancelledCount += 1
  lastCancelReason = reason
  const index = queue.indexOf(job)
  if (index >= 0) queue.splice(index, 1)
  job.reject(new MlJobCancelledError(reason))
}

function cancelQueuedEmbeddings(reason: string, supersedeKey?: string): void {
  const victims = queue.filter((job) => {
    if (job.class !== 'embedding') return false
    if (supersedeKey == null) return true
    return job.supersedeKey === supersedeKey
  })
  for (const job of victims) {
    cancelQueuedJob(job, reason)
  }
}

function sortQueue(): void {
  queue.sort((a, b) => b.priority - a.priority || a.enqueuedAtMs - b.enqueuedAtMs || a.id - b.id)
}

async function drain(): Promise<void> {
  if (draining) return
  draining = true
  try {
    while (queue.length > 0) {
      sortQueue()
      const job = queue.shift()
      if (!job) break
      if (job.cancelled) continue
      if (job.signal?.aborted) {
        cancelQueuedJob(job, 'abort_signal')
        continue
      }
      running = job
      activeStartedAtMs = Date.now()
      activeWaitMs = activeStartedAtMs - job.enqueuedAtMs
      lastWaitMs = activeWaitMs
      const runStarted = activeStartedAtMs
      try {
        const value = await job.fn()
        if (!job.cancelled) {
          completedCount += 1
          job.resolve(value)
        }
      } catch (error) {
        if (!job.cancelled) {
          job.reject(error instanceof Error ? error : new Error(String(error)))
        }
      } finally {
        lastRunMs = Date.now() - runStarted
        running = null
        activeStartedAtMs = null
        activeWaitMs = null
      }
    }
  } finally {
    draining = false
    if (queue.length > 0) {
      void drain()
    }
  }
}

export function getMlSchedulerDiagnostics(): MlSchedulerDiagnostics {
  const queueDepthByClass = emptyDepthByClass()
  for (const job of queue) {
    queueDepthByClass[job.class] += 1
  }
  return {
    profile: {
      policyVersion: ML_CONTENTION_POLICY_VERSION,
      hardwareClass: getActiveMlHardwareClass()
    },
    queueDepth: queue.length,
    queueDepthByClass,
    activeJob:
      running && activeStartedAtMs != null
        ? {
            class: running.class,
            startedAtMs: activeStartedAtMs,
            supersedeKey: running.supersedeKey,
            waitMs: activeWaitMs ?? 0
          }
        : null,
    lastWaitMs,
    lastRunMs,
    lastCancelReason,
    cancelledCount,
    completedCount,
    overflowRejectedCount
  }
}

export function setMaxQueuedEmbeddingsForTests(value: number): void {
  maxQueuedEmbeddings = value
}

export function resetMlSchedulerForTests(): void {
  queue.length = 0
  running = null
  draining = false
  nextJobId = 1
  maxQueuedEmbeddings = DEFAULT_MAX_QUEUED_EMBEDDINGS
  lastWaitMs = null
  lastRunMs = null
  lastCancelReason = null
  cancelledCount = 0
  completedCount = 0
  overflowRejectedCount = 0
  activeStartedAtMs = null
  activeWaitMs = null
}

/**
 * Schedule mutually exclusive ML work. ASR preempts queued embeddings; stale embeds cancel.
 * Running jobs are never preempted (mutual exclusion retained).
 */
export function scheduleMl<T>(options: ScheduleMlOptions, fn: () => Promise<T>): Promise<T> {
  if (options.signal?.aborted) {
    return Promise.reject(new MlJobCancelledError('abort_signal'))
  }

  if (options.class === 'asr') {
    cancelQueuedEmbeddings('asr_priority')
  } else if (options.class === 'embedding' && options.supersedeKey) {
    cancelQueuedEmbeddings('superseded', options.supersedeKey)
  }

  if (options.class === 'embedding') {
    const queuedEmbeddings = queue.filter((job) => job.class === 'embedding').length
    if (queuedEmbeddings >= maxQueuedEmbeddings) {
      overflowRejectedCount += 1
      return Promise.reject(new MlLockOverflowError())
    }
  }

  return new Promise<T>((resolve, reject) => {
    const job: QueuedJob = {
      id: nextJobId++,
      class: options.class,
      priority: ML_JOB_PRIORITIES[options.class],
      supersedeKey: options.supersedeKey,
      enqueuedAtMs: Date.now(),
      signal: options.signal,
      cancelled: false,
      cancelReason: null,
      resolve: (value) => resolve(value as T),
      reject,
      fn
    }

    if (options.signal) {
      options.signal.addEventListener(
        'abort',
        () => {
          if (queue.includes(job)) {
            cancelQueuedJob(job, 'abort_signal')
          }
        },
        { once: true }
      )
    }

    queue.push(job)
    sortQueue()
    void drain()
  })
}

/**
 * Back-compat FIFO helper. Prefer `scheduleMl` with an explicit job class.
 * Defaults to embedding priority unless options override.
 */
export async function withMlLock<T>(
  fn: () => Promise<T>,
  options?: Partial<ScheduleMlOptions>
): Promise<T> {
  return scheduleMl(
    {
      class: options?.class ?? 'embedding',
      supersedeKey: options?.supersedeKey,
      signal: options?.signal
    },
    fn
  )
}
