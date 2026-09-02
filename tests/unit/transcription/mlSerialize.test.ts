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
import {
  DEFAULT_MAX_QUEUED_EMBEDDINGS,
  getMlContentionThresholds,
  isSemanticEnrichmentAllowedForMlContention,
  ML_CONTENTION_CI,
  ML_CONTENTION_POLICY_VERSION,
  ML_JOB_PRIORITIES,
  resetMlContentionPolicyForTests,
  setActiveMlHardwareClass,
  setPackagedMlContentionGatePassed
} from '../../../src/shared/transcription/mlContentionGates'

const gatesPath = join(__dirname, '../../../scripts/live-ml-contention/thresholds.v1.json')
const sharedGatesPath = join(
  __dirname,
  '../../../src/shared/transcription/mlContentionThresholds.v1.json'
)

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('mlSerialize scheduler (VRS-323)', () => {
  beforeEach(() => {
    resetMlSchedulerForTests()
    resetMlContentionPolicyForTests()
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

    await expect(embed).rejects.toBeInstanceOf(MlJobCancelledError)
    releaseHold?.()
    await hold
    await asr
    expect(order).toEqual(['asr'])
  })

  it('runs structured-gen ahead of queued embeddings without cancelling them', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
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
    const structured = scheduleMl({ class: 'structured-gen' }, async () => {
      order.push('structured')
    })

    releaseHold?.()
    await hold
    await Promise.all([embed, structured])
    expect(order).toEqual(['structured', 'embed'])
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

  it('cancels queued work when AbortSignal fires before run', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const controller = new AbortController()
    const embed = scheduleMl(
      { class: 'embedding', signal: controller.signal },
      async () => 'should-not-run'
    )
    controller.abort()
    await expect(embed).rejects.toBeInstanceOf(MlJobCancelledError)

    releaseHold?.()
    await hold
    await expect(scheduleMl({ class: 'embedding' }, async () => 'ok')).resolves.toBe('ok')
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

  it('exposes queue diagnostics including policy profile', async () => {
    setActiveMlHardwareClass('mid')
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
    expect(getMlSchedulerDiagnostics().profile).toEqual({
      policyVersion: ML_CONTENTION_POLICY_VERSION,
      hardwareClass: 'mid'
    })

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

  it('keeps ASR wait and embed cancel within synthetic CI budgets', async () => {
    let releaseHold: (() => void) | undefined
    const hold = scheduleMl(
      { class: 'embedding' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await delay(5)

    const asrStarted = Date.now()
    const asr = scheduleMl({ class: 'asr' }, async () => 'asr')
    const embed = scheduleMl({ class: 'embedding' }, async () => 'embed')

    const cancelStarted = Date.now()
    await expect(embed).rejects.toBeInstanceOf(MlJobCancelledError)
    expect(Date.now() - cancelStarted).toBeLessThanOrEqual(
      ML_CONTENTION_CI.maxEmbedCancelMsSynthetic
    )

    releaseHold?.()
    await hold
    await asr
    expect(Date.now() - asrStarted).toBeLessThanOrEqual(ML_CONTENTION_CI.maxAsrWaitMsSynthetic + 30)
    expect(getMlSchedulerDiagnostics().lastWaitMs ?? 0).toBeLessThanOrEqual(
      ML_CONTENTION_CI.maxAsrWaitMsSynthetic
    )
  })

  it('withMlLock defaults to embedding class', async () => {
    await expect(withMlLock(async () => 7)).resolves.toBe(7)
  })
})

describe('mlContentionGates (VRS-323)', () => {
  beforeEach(() => {
    resetMlContentionPolicyForTests()
  })

  it('disables semantic enrichment until packaged contention gate passes', () => {
    expect(isSemanticEnrichmentAllowedForMlContention()).toBe(false)
    setPackagedMlContentionGatePassed(true)
    expect(isSemanticEnrichmentAllowedForMlContention()).toBe(true)
  })

  it('loads scheduler bounds from the frozen thresholds JSON', () => {
    const thresholds = getMlContentionThresholds()
    expect(DEFAULT_MAX_QUEUED_EMBEDDINGS).toBe(thresholds.scheduler.maxQueuedEmbeddings)
    expect(ML_JOB_PRIORITIES.asr).toBe(thresholds.scheduler.priorities.asr)
    expect(ML_JOB_PRIORITIES.embedding).toBe(thresholds.scheduler.priorities.embedding)
  })
})

describe('live-ml-contention thresholds.v1.json (VRS-323)', () => {
  it('keeps scripts freeze file identical to the shared runtime copy', () => {
    const scripts = readFileSync(gatesPath, 'utf8')
    const shared = readFileSync(sharedGatesPath, 'utf8')
    expect(JSON.parse(scripts)).toEqual(JSON.parse(shared))
  })

  it('freezes hardware-class gates without enabling automation', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      schemaVersion: number
      policyVersion: string
      automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
      ci: {
        maxQueueDepth: number
        maxAsrWaitMsSynthetic: number
        maxEmbedCancelMsSynthetic: number
        requireStaleEmbedCancelBeforeRun: boolean
      }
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
    expect(gates.ci.maxAsrWaitMsSynthetic).toBeGreaterThan(0)
    expect(gates.ci.maxEmbedCancelMsSynthetic).toBeGreaterThan(0)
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
