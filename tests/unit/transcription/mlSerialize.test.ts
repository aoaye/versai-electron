import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  getMlSchedulerDiagnostics,
  MlJobCancelledError,
  MlLockOverflowError,
  resetMlSchedulerForTests,
  scheduleMl,
  setMaxQueuedEmbeddingsForTests,
  withMlLock
} from '../../../src/main/transcription/mlSerialize'

const gatesPath = join(__dirname, '../../../scripts/live-ml-contention/thresholds.v1.json')

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('mlSerialize scheduler (VRS-323)', () => {
  beforeEach(() => {
    resetMlSchedulerForTests()
  })

  it('runs jobs mutually exclusively in FIFO order for the same class', async () => {
    const order: number[] = []
    const a = scheduleMl({ class: 'embedding' }, async () => {
      order.push(1)
      await delay(20)
      order.push(2)
      return 'a'
    })
    const b = scheduleMl({ class: 'embedding' }, async () => {
      order.push(3)
      return 'b'
    })
    await expect(Promise.all([a, b])).resolves.toEqual(['a', 'b'])
    expect(order).toEqual([1, 2, 3])
  })

  it('runs queued ASR before queued embeddings', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'embedding' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const order: string[] = []
    const embed = scheduleMl({ class: 'embedding' }, async () => {
      order.push('embed')
    })
    const asr = scheduleMl({ class: 'asr' }, async () => {
      order.push('asr')
    })

    // ASR cancels the queued embed before either runs after the hold.
    await expect(embed).rejects.toBeInstanceOf(MlJobCancelledError)
    releaseHold?.()
    await hold
    await asr
    expect(order).toEqual(['asr'])
  })

  it('cancels stale queued embeddings with the same supersedeKey', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const stale = scheduleMl({ class: 'embedding', supersedeKey: 'q1' }, async () => 'stale')
    const fresh = scheduleMl({ class: 'embedding', supersedeKey: 'q1' }, async () => 'fresh')

    await expect(stale).rejects.toMatchObject({ code: 'ML_JOB_CANCELLED' })
    releaseHold?.()
    await hold
    await expect(fresh).resolves.toBe('fresh')
    expect(getMlSchedulerDiagnostics().lastCancelReason).toBe('superseded')
  })

  it('removes only cancelled jobs from the queue when superseding', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const keepA = scheduleMl({ class: 'embedding', supersedeKey: 'a' }, async () => 'a')
    const staleB = scheduleMl({ class: 'embedding', supersedeKey: 'b' }, async () => 'stale-b')
    const keepC = scheduleMl({ class: 'embedding', supersedeKey: 'c' }, async () => 'c')
    const freshB = scheduleMl({ class: 'embedding', supersedeKey: 'b' }, async () => 'fresh-b')

    await expect(staleB).rejects.toBeInstanceOf(MlJobCancelledError)
    expect(getMlSchedulerDiagnostics().queueDepth).toBe(3)

    releaseHold?.()
    await hold
    await expect(Promise.all([keepA, freshB, keepC])).resolves.toEqual(['a', 'fresh-b', 'c'])
  })

  it('rejects overflowed embedding enqueue without leaking the lock', async () => {
    setMaxQueuedEmbeddingsForTests(1)
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const queued = scheduleMl({ class: 'embedding' }, async () => 'ok')
    const overflow = scheduleMl({ class: 'embedding' }, async () => 'nope')
    await expect(overflow).rejects.toBeInstanceOf(MlLockOverflowError)

    releaseHold?.()
    await hold
    await expect(queued).resolves.toBe('ok')
    await expect(scheduleMl({ class: 'embedding' }, async () => 'again')).resolves.toBe('again')
    expect(getMlSchedulerDiagnostics().overflowRejectedCount).toBe(1)
  })

  it('releases the lock when a job fails', async () => {
    await expect(
      scheduleMl({ class: 'embedding' }, async () => {
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    await expect(scheduleMl({ class: 'embedding' }, async () => 'recovered')).resolves.toBe(
      'recovered'
    )
  })

  it('exposes queue diagnostics for depth, wait, cancel, and active job', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)
    expect(getMlSchedulerDiagnostics().activeJob?.class).toBe('asr')

    const embed = scheduleMl({ class: 'embedding' }, async () => 'e')
    expect(getMlSchedulerDiagnostics().queueDepth).toBe(1)
    expect(getMlSchedulerDiagnostics().queueDepthByClass.embedding).toBe(1)

    releaseHold?.()
    await hold
    await embed
    const diag = getMlSchedulerDiagnostics()
    expect(diag.completedCount).toBeGreaterThanOrEqual(2)
    expect(diag.lastWaitMs).not.toBeNull()
    expect(diag.lastRunMs).not.toBeNull()
    expect(diag.activeJob).toBeNull()
  })

  it('withMlLock defaults to embedding class', async () => {
    await expect(withMlLock(async () => 7)).resolves.toBe(7)
  })
})

describe('live-ml-contention thresholds.v1.json (VRS-323)', () => {
  it('freezes hardware-class gates without enabling automation', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      schemaVersion: number
      policyVersion: string
      automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
      ci: { maxQueueDepth: number; requireStaleEmbedCancelBeforeRun: boolean }
      scheduler: { maxQueuedEmbeddings: number; priorities: Record<string, number> }
      hardwareClasses: Record<
        string,
        {
          maxAsrP95RegressionMs: number
          maxAsrRtfRegression: number
          maxEmbedP95Ms: number
          maxQueueWaitMs: number
          maxRssDeltaBytes: number
        }
      >
      packaged: { onGateFail: string; platforms: string[] }
    }
    expect(gates.schemaVersion).toBe(1)
    expect(gates.policyVersion).toBe('v1')
    expect(gates.automation.allowAutoSelect).toBe(false)
    expect(gates.automation.allowAutoDisplayScripture).toBe(false)
    expect(gates.ci.requireStaleEmbedCancelBeforeRun).toBe(true)
    expect(gates.scheduler.maxQueuedEmbeddings).toBe(8)
    expect(gates.scheduler.priorities.asr).toBeGreaterThan(gates.scheduler.priorities.embedding)
    for (const cls of ['low', 'mid', 'high'] as const) {
      const budget = gates.hardwareClasses[cls]
      expect(budget.maxAsrP95RegressionMs).toBeGreaterThan(0)
      expect(budget.maxEmbedP95Ms).toBeGreaterThan(0)
      expect(budget.maxQueueWaitMs).toBeGreaterThan(0)
      expect(budget.maxRssDeltaBytes).toBeGreaterThan(0)
    }
    expect(gates.packaged.onGateFail).toBe('disable_semantic_enrichment')
  })
})
