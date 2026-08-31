import {
  FreewheelController,
  type FreewheelSnapshot,
  type FreewheelTransitionEvent,
  type TimeCodeFrameRateKey,
  type TimeCodeLockState,
  type TimeCodeProviderDiagnostics,
  type TimeCodeProviderKind,
  type TimecodeObservation,
  type TimecodeProviderError,
  frameRateKeyFor
} from '../../../shared/timeCode'
import { ltcFrameAdapter, mtcFrameAdapter } from '../../../shared/serviceClockAdapters'

/**
 * Renderer-side controller that turns provider events into freewheel state
 * plus service-clock mapping segments.
 *
 * IMPORTANT: this controller must not import any presentation/live/media
 * modules. It only speaks `window.api.serviceClock` and emits diagnostics.
 */

export interface TimeCodeIngestControllerParams {
  provider: TimeCodeProviderKind
  freewheelMs: number
  userOffsetUs: number
  /** `'auto'` accepts whatever rate the provider reports. */
  expectedFrameRateKey: 'auto' | TimeCodeFrameRateKey
}

export interface DiagnosticsListener {
  (diagnostics: TimeCodeProviderDiagnostics): void
}

const DEFAULT_STALE_AFTER_MS = 60

interface OpenSegmentState {
  segmentId: string
  serviceRunId: string
  sourceId: string
  frameRate: number
  dropFrame: boolean
  anchorFrame: number
  anchorServiceUs: number
}

export class TimeCodeIngestController {
  private readonly provider: TimeCodeProviderKind
  private freewheel: FreewheelController
  private diagnosticsListeners = new Set<DiagnosticsListener>()
  private open: OpenSegmentState | null = null
  private measuredRate: number | null = null
  private detectedFrameRateKey: TimeCodeFrameRateKey | undefined = undefined
  private expectedFrameRateKey: 'auto' | TimeCodeFrameRateKey
  private freewheelMs: number
  private userOffsetUs: number
  private malformedCount = 0
  private discontinuityCount = 0
  private tickHandle: ReturnType<typeof setInterval> | null = null
  /**
   * Promise-chain mutex that serializes any code path that can mutate the
   * open mapping segment (ingest, tick, recordError, markDisconnected,
   * disable). Without this, two concurrent invocations of applyTransition
   * could both observe `this.open == null` and race to append a duplicate
   * segment. All mapping mutations must run inside `enqueue()`.
   */
  private mappingChain: Promise<void> = Promise.resolve()

  constructor(params: TimeCodeIngestControllerParams) {
    this.provider = params.provider
    this.expectedFrameRateKey = params.expectedFrameRateKey
    this.freewheelMs = params.freewheelMs
    this.userOffsetUs = params.userOffsetUs
    this.freewheel = new FreewheelController(
      { freewheelMs: params.freewheelMs, staleAfterMs: DEFAULT_STALE_AFTER_MS },
      'DISCONNECTED'
    )
  }

  /** Update runtime settings without recreating the controller. */
  updateSettings(patch: {
    freewheelMs?: number
    userOffsetUs?: number
    expectedFrameRateKey?: 'auto' | TimeCodeFrameRateKey
  }): void {
    if (patch.freewheelMs != null && patch.freewheelMs !== this.freewheelMs) {
      this.freewheelMs = patch.freewheelMs
      this.freewheel.setFreewheelMs(this.freewheelMs)
    }
    if (patch.userOffsetUs != null) this.userOffsetUs = patch.userOffsetUs
    if (patch.expectedFrameRateKey) this.expectedFrameRateKey = patch.expectedFrameRateKey
    this.publish()
  }

  onDiagnostics(listener: DiagnosticsListener): () => void {
    this.diagnosticsListeners.add(listener)
    listener(this.snapshot())
    return () => {
      this.diagnosticsListeners.delete(listener)
    }
  }

  /**
   * Start a tick loop so freewheel and LOST transitions fire even when the
   * upstream provider is silent.
   */
  start(intervalMs: number = 100): void {
    this.stop()
    this.tickHandle = setInterval(() => {
      void this.tick(this.now())
    }, intervalMs)
  }

  stop(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle)
      this.tickHandle = null
    }
  }

  /** Consume a decoded observation. */
  async ingest(observation: TimecodeObservation): Promise<void> {
    this.freewheel.connect()
    const observedKey = frameRateKeyFor(
      observation.components.frameRate,
      observation.components.dropFrame
    )
    if (this.detectedFrameRateKey !== observedKey) {
      this.detectedFrameRateKey = observedKey
    }
    this.updateMeasuredRate(observation)

    const expectedMatches =
      this.expectedFrameRateKey === 'auto' || this.expectedFrameRateKey === observedKey
    const events = this.freewheel.ingest(observation, expectedMatches)
    await this.enqueue(async () => {
      for (const event of events) {
        await this.applyTransition(event)
      }
      this.publish()
    })
  }

  /** Consume a structural decode error. */
  async recordError(error: TimecodeProviderError): Promise<void> {
    this.malformedCount += 1
    const event = this.freewheel.recordError(error)
    await this.enqueue(async () => {
      await this.applyTransition(event)
      this.publish()
    })
  }

  /** Announce that the underlying device/port is disconnected. */
  async markDisconnected(): Promise<void> {
    const event = this.freewheel.disconnect()
    await this.enqueue(async () => {
      if (event) await this.applyTransition(event)
      this.publish()
    })
  }

  async disable(): Promise<void> {
    const event = this.freewheel.disable(this.now())
    await this.enqueue(async () => {
      if (event) await this.applyTransition(event)
      this.publish()
    })
  }

  /** Return a read-only diagnostics snapshot. */
  snapshot(): TimeCodeProviderDiagnostics {
    const snapshot = this.freewheel.getSnapshot(this.now())
    return this.diagnosticsFromSnapshot(snapshot)
  }

  private async tick(nowMs: number): Promise<void> {
    const events = this.freewheel.tick(nowMs)
    await this.enqueue(async () => {
      for (const event of events) {
        await this.applyTransition(event)
      }
      // Lock-before-run: if the provider is already LOCKED/FREEWHEEL when
      // a service run becomes active, we still need to open a mapping segment
      // so the operator's TC feed is captured from the moment the run starts.
      // The FSM has no way to know about the service clock, so we probe here.
      if (!this.open) {
        const state = this.freewheel.getState()
        if (state === 'LOCKED' || state === 'FREEWHEEL') {
          const lastObs = this.freewheel.getSnapshot(this.now()).lastObservation
          if (lastObs) {
            await this.handleEnterLock(lastObs)
          }
        }
      }
      this.publish()
    })
  }

  /**
   * Serialize any mapping-mutating work through a promise chain so concurrent
   * ingest / tick / recordError / markDisconnected / disable callers cannot
   * both see `this.open == null` and race to append duplicate segments.
   */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.mappingChain.then(fn, fn)
    // Advance the chain regardless of outcome so one failure doesn't stall
    // subsequent work. We swallow the resolved value on the chain; callers
    // still receive it via the returned promise.
    this.mappingChain = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  private async applyTransition(event: FreewheelTransitionEvent): Promise<void> {
    switch (event.kind) {
      case 'ENTER_LOCK':
        await this.handleEnterLock(event.observation)
        break
      case 'RECOVER_LOCK':
        // Freewheel window covered a brief dropout. Keep the open segment as-is.
        break
      case 'DISCONTINUITY':
        this.discontinuityCount += 1
        await this.handleDiscontinuity(event.observation)
        break
      case 'LOST':
        await this.handleLost(event.lastObservation, event.reason)
        break
      case 'ENTER_FREEWHEEL':
        // No mapping action; segment stays open. Diagnostics reflect state.
        break
      case 'RATE_MISMATCH':
        await this.handleLost(event.observation, 'FREEWHEEL_EXPIRED')
        break
      case 'INVALID':
        this.malformedCount = Math.max(this.malformedCount, 0)
        // Close any open mapping — the decoder can no longer vouch for
        // continuity. A fresh valid frame will re-enter SEEKING_LOCK.
        if (this.open) {
          await this.handleLost(null, 'FREEWHEEL_EXPIRED')
        }
        break
    }
  }

  private async handleEnterLock(observation: TimecodeObservation): Promise<void> {
    // If a segment is already open, this is a state-only re-entry (e.g.
    // freewheel recovery that we routed through RECOVER_LOCK, or a redundant
    // lock-before-run probe). Leave the existing segment intact rather than
    // closing and reopening — that would corrupt continuity for consumers.
    if (this.open) return
    const snap = await window.api?.serviceClock?.getSnapshot?.()
    if (!snap?.success || !snap.data?.active || !snap.data.runId) {
      // No active service run — nothing to append. This is expected in Core Free /
      // offline mode. Diagnostics will still surface the LOCKED state.
      return
    }
    const offset = this.userOffsetUs
    const frameRate = normalizedRate(observation.components.frameRate)
    const anchorServiceUs = snap.data.serviceUs ?? 0
    const input = adapterFor(this.provider)({
      serviceRunId: snap.data.runId,
      sourceId: observation.sourceId,
      frameAnchor: observation.absoluteFrame,
      frameRate,
      dropFrame: observation.components.dropFrame,
      serviceUsAnchor: anchorServiceUs,
      offsetUs: offset,
      uncertaintyUs: Math.ceil(1_000_000 / frameRate),
      quality: observation.quality
    })
    const res = await window.api.serviceClock.appendMapping(input)
    if (res?.success && res.data?.id) {
      this.open = {
        segmentId: res.data.id,
        serviceRunId: snap.data.runId,
        sourceId: observation.sourceId,
        frameRate,
        dropFrame: observation.components.dropFrame,
        anchorFrame: observation.absoluteFrame,
        anchorServiceUs
      }
    }
  }

  private async handleDiscontinuity(observation: TimecodeObservation): Promise<void> {
    if (!this.open) {
      await this.handleEnterLock(observation)
      return
    }
    const snap = await window.api?.serviceClock?.getSnapshot?.()
    if (!snap?.success || !snap.data?.active || !snap.data.runId) return
    const endUs = snap.data.serviceUs ?? this.open.anchorServiceUs
    await this.closeOpen(endUs, 'DISCONTINUITY')
    await this.handleEnterLock(observation)
  }

  private async handleLost(
    _lastObservation: TimecodeObservation | null,
    reason: 'FREEWHEEL_EXPIRED' | 'DISCONNECTED'
  ): Promise<void> {
    if (!this.open) return
    const snap = await window.api?.serviceClock?.getSnapshot?.()
    const endUs = snap?.success && snap.data?.serviceUs != null ? snap.data.serviceUs : 0
    await this.closeOpen(endUs, reason)
  }

  private async closeOpen(endUs: number, reason: string): Promise<void> {
    if (!this.open) return
    const segmentId = this.open.segmentId
    this.open = null
    try {
      await window.api?.serviceClock?.closeMapping?.(segmentId, endUs)
    } catch {
      // best-effort; the mapping remains open on failure but we discard the reference
      // so the next lock opens a fresh segment.
    }
    void reason
  }

  private updateMeasuredRate(observation: TimecodeObservation): void {
    const last = this.freewheel.getSnapshot(this.now()).lastObservation
    if (!last) {
      this.measuredRate = null
      return
    }
    const dtMs = observation.arrivedAtWallMs - last.arrivedAtWallMs
    if (dtMs <= 0) return
    const dFrames = observation.absoluteFrame - last.absoluteFrame
    if (dFrames <= 0) return
    const rate = dFrames / (dtMs / 1000)
    this.measuredRate = this.measuredRate == null ? rate : this.measuredRate * 0.9 + rate * 0.1
  }

  private diagnosticsFromSnapshot(snapshot: FreewheelSnapshot): TimeCodeProviderDiagnostics {
    const state: TimeCodeLockState = snapshot.state
    const declaredRate = snapshot.lastObservation?.components.frameRate ?? null
    const driftPpm =
      this.measuredRate != null && declaredRate != null
        ? ((this.measuredRate - declaredRate) / declaredRate) * 1_000_000
        : null
    return {
      provider: this.provider,
      sourceId: snapshot.lastObservation?.sourceId ?? null,
      state,
      lastObservation: snapshot.lastObservation,
      lastErrorCode: snapshot.lastErrorCode,
      lastErrorMessage: snapshot.lastErrorMessage,
      framesSinceLock: snapshot.framesSinceLock,
      malformedCount: this.malformedCount,
      discontinuityCount: this.discontinuityCount,
      detectedFrameRateKey: this.detectedFrameRateKey,
      expectedFrameRateKey: this.expectedFrameRateKey,
      freewheelMs: this.freewheelMs,
      userOffsetUs: this.userOffsetUs,
      lastFrameAgeMs: snapshot.lastFrameAgeMs,
      measuredRate: this.measuredRate,
      driftPpm
    }
  }

  private publish(): void {
    const snapshot = this.snapshot()
    for (const listener of this.diagnosticsListeners) listener(snapshot)
  }

  private now(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.timeOrigin + performance.now()
    }
    return Date.now()
  }
}

function normalizedRate(rate: number): number {
  // Adapter rate is used for mapping projection; use the fractional value so
  // 29.97 stays 29.97 and 23.976 stays 23.976.
  return rate
}

function adapterFor(provider: TimeCodeProviderKind): typeof ltcFrameAdapter {
  return provider === 'LTC' ? ltcFrameAdapter : mtcFrameAdapter
}
