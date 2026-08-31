import type { TimeCodeLockState, TimecodeObservation, TimecodeProviderError } from './types'

/**
 * Freewheel FSM.
 *
 * DISCONNECTED ─(disable)→ DISABLED
 *              ─(open)→ SEEKING_LOCK ─(N valid frames)→ LOCKED
 * LOCKED ─(frame stale > 0 but ≤ freewheelMs)→ FREEWHEEL
 *        ─(frame stale > freewheelMs)→ LOST → closes open mapping
 *        ─(rate disagrees w/ expected)→ MISMATCHED (still counts as observed)
 *        ─(structural error)→ INVALID (does not close mapping alone)
 *
 * The FSM is pure — it never mutates the service clock. Callers observe the
 * transition and are responsible for mapping segment lifecycle.
 */

export interface FreewheelParams {
  /** Milliseconds without a frame before transitioning LOCKED → FREEWHEEL. */
  staleAfterMs?: number
  /** Milliseconds of freewheel before transitioning FREEWHEEL → LOST. */
  freewheelMs: number
  /** Consecutive good frames required to leave SEEKING_LOCK → LOCKED. */
  lockAfterFrames?: number
}

const DEFAULT_STALE_AFTER_MS = 60
const DEFAULT_LOCK_AFTER_FRAMES = 2

export type FreewheelTransitionEvent =
  | {
      kind: 'ENTER_LOCK'
      observation: TimecodeObservation
    }
  | {
      /**
       * FREEWHEEL → LOCKED recovery. Mapping consumers must NOT close/reopen
       * the open segment for this event; it is a state-only transition so
       * the existing service-clock mapping remains continuous across a brief
       * signal dropout that was covered by the freewheel window.
       */
      kind: 'RECOVER_LOCK'
      observation: TimecodeObservation
    }
  | {
      kind: 'DISCONTINUITY'
      observation: TimecodeObservation
      previous: TimecodeObservation
    }
  | {
      kind: 'ENTER_FREEWHEEL'
      lastObservation: TimecodeObservation
    }
  | {
      kind: 'LOST'
      lastObservation: TimecodeObservation | null
      reason: 'FREEWHEEL_EXPIRED' | 'DISCONNECTED'
    }
  | {
      kind: 'RATE_MISMATCH'
      observation: TimecodeObservation
    }
  | {
      kind: 'INVALID'
      error: TimecodeProviderError
    }

export interface FreewheelSnapshot {
  state: TimeCodeLockState
  lastObservation: TimecodeObservation | null
  framesSinceLock: number
  discontinuityCount: number
  malformedCount: number
  lastErrorCode: TimecodeProviderError['code'] | null
  lastErrorMessage: string | null
  /** ms since last observation, computed at read time. */
  lastFrameAgeMs: number
}

/**
 * Discontinuity threshold: |Δframe - expectedΔ| > this is flagged. Half a
 * second is generous but avoids false positives from single dropped frames.
 */
const DISCONTINUITY_FRAME_THRESHOLD_MS = 500

export class FreewheelController {
  private state: TimeCodeLockState
  private lastObservation: TimecodeObservation | null = null
  private consecutiveGoodFrames = 0
  private framesSinceLock = 0
  private malformedCount = 0
  private discontinuityCount = 0
  private lastError: TimecodeProviderError | null = null
  private readonly staleAfterMs: number
  private freewheelMs: number
  private readonly lockAfterFrames: number

  constructor(params: FreewheelParams, initialState: TimeCodeLockState = 'DISCONNECTED') {
    this.staleAfterMs = params.staleAfterMs ?? DEFAULT_STALE_AFTER_MS
    this.freewheelMs = params.freewheelMs
    this.lockAfterFrames = params.lockAfterFrames ?? DEFAULT_LOCK_AFTER_FRAMES
    this.state = initialState
  }

  getState(): TimeCodeLockState {
    return this.state
  }

  /** Update freewheel budget without discarding observation / lock continuity. */
  setFreewheelMs(freewheelMs: number): void {
    this.freewheelMs = freewheelMs
  }

  getSnapshot(nowMs: number): FreewheelSnapshot {
    const age = this.lastObservation ? Math.max(0, nowMs - this.lastObservation.arrivedAtWallMs) : 0
    return {
      state: this.state,
      lastObservation: this.lastObservation,
      framesSinceLock: this.framesSinceLock,
      discontinuityCount: this.discontinuityCount,
      malformedCount: this.malformedCount,
      lastErrorCode: this.lastError?.code ?? null,
      lastErrorMessage: this.lastError?.message ?? null,
      lastFrameAgeMs: age
    }
  }

  /** Called when the provider is disabled in settings. */
  disable(nowMs: number): FreewheelTransitionEvent | null {
    if (this.state === 'DISABLED') return null
    const wasLive = this.hasOpenMapping()
    this.state = 'DISABLED'
    this.consecutiveGoodFrames = 0
    if (wasLive) {
      return { kind: 'LOST', lastObservation: this.lastObservation, reason: 'DISCONNECTED' }
    }
    void nowMs
    return null
  }

  /** Called when the provider's underlying device/port is opened. */
  connect(): void {
    if (this.state === 'DISABLED') return
    if (this.state === 'DISCONNECTED' || this.state === 'LOST') {
      this.state = 'SEEKING_LOCK'
      this.consecutiveGoodFrames = 0
    }
  }

  /** Called when the device/port disappears. Closes any open mapping. */
  disconnect(): FreewheelTransitionEvent | null {
    if (this.state === 'DISABLED' || this.state === 'DISCONNECTED') return null
    const hadOpen = this.hasOpenMapping()
    this.state = 'DISCONNECTED'
    this.consecutiveGoodFrames = 0
    if (hadOpen) {
      return { kind: 'LOST', lastObservation: this.lastObservation, reason: 'DISCONNECTED' }
    }
    return null
  }

  /**
   * Ingest a decoded frame. Returns the transition (if any) that the caller
   * must react to (e.g. openMapping / closeMapping).
   */
  ingest(
    observation: TimecodeObservation,
    expectedFrameRateMatches: boolean
  ): FreewheelTransitionEvent[] {
    if (this.state === 'DISABLED') return []
    this.lastError = null

    const events: FreewheelTransitionEvent[] = []

    if (this.state === 'DISCONNECTED' || this.state === 'LOST' || this.state === 'INVALID') {
      // Provider surfaced a frame without an explicit connect() — treat as a
      // reconnect. Also applies after INVALID: the previous open mapping (if
      // any) has already been closed by the controller in response to the
      // INVALID transition, so we start seeking a fresh lock.
      this.state = 'SEEKING_LOCK'
      this.consecutiveGoodFrames = 0
    }

    const previous = this.lastObservation

    if (!expectedFrameRateMatches) {
      this.state = 'MISMATCHED'
      this.consecutiveGoodFrames = 0
      this.lastObservation = observation
      events.push({ kind: 'RATE_MISMATCH', observation })
      return events
    }

    if (this.state === 'MISMATCHED') {
      // Rate matches again after a mismatch — start seeking lock afresh.
      this.state = 'SEEKING_LOCK'
      this.consecutiveGoodFrames = 0
    }

    if (this.state === 'SEEKING_LOCK') {
      this.consecutiveGoodFrames += 1
      if (this.consecutiveGoodFrames >= this.lockAfterFrames) {
        this.state = 'LOCKED'
        this.framesSinceLock = this.consecutiveGoodFrames
        events.push({ kind: 'ENTER_LOCK', observation })
      }
    } else if (this.state === 'LOCKED' || this.state === 'FREEWHEEL') {
      this.framesSinceLock += 1
      if (this.state === 'FREEWHEEL') {
        // A fresh valid frame restores the lock inside the freewheel window.
        // This is a state-only recovery — the mapping segment stays open, so
        // we emit RECOVER_LOCK rather than ENTER_LOCK. Callers must not close
        // and reopen the segment for a signal blip covered by freewheel.
        this.state = 'LOCKED'
        events.push({ kind: 'RECOVER_LOCK', observation })
      } else if (previous && isFrameDiscontinuity(previous, observation)) {
        this.discontinuityCount += 1
        events.push({ kind: 'DISCONTINUITY', observation, previous })
      }
    }

    this.lastObservation = observation
    return events
  }

  /**
   * Tick the FSM with the current wall clock. Callers should invoke this
   * regularly (e.g. requestAnimationFrame or a 100 ms interval) so that
   * stale-frame transitions fire even when no new frames arrive.
   */
  tick(nowMs: number): FreewheelTransitionEvent[] {
    if (this.state !== 'LOCKED' && this.state !== 'FREEWHEEL' && this.state !== 'MISMATCHED') {
      return []
    }
    const last = this.lastObservation
    if (!last) return []
    const age = nowMs - last.arrivedAtWallMs
    if (this.state === 'LOCKED' && age > this.staleAfterMs) {
      this.state = 'FREEWHEEL'
      return [{ kind: 'ENTER_FREEWHEEL', lastObservation: last }]
    }
    if (this.state === 'FREEWHEEL' && age > this.staleAfterMs + this.freewheelMs) {
      this.state = 'LOST'
      return [{ kind: 'LOST', lastObservation: last, reason: 'FREEWHEEL_EXPIRED' }]
    }
    if (this.state === 'MISMATCHED' && age > this.staleAfterMs + this.freewheelMs) {
      this.state = 'LOST'
      return [{ kind: 'LOST', lastObservation: last, reason: 'FREEWHEEL_EXPIRED' }]
    }
    return []
  }

  /** Record a structural decode error without changing lock state. */
  recordError(err: TimecodeProviderError): FreewheelTransitionEvent {
    this.malformedCount += 1
    this.lastError = err
    if (this.state === 'LOCKED') {
      this.state = 'INVALID'
    } else if (this.state === 'SEEKING_LOCK') {
      // Reset any partial run — malformed frames must not accumulate toward lock.
      this.consecutiveGoodFrames = 0
    }
    return { kind: 'INVALID', error: err }
  }

  private hasOpenMapping(): boolean {
    // INVALID is treated as "logically still open" so that disable/disconnect
    // while INVALID still emits LOST and gives the controller a chance to
    // close any lingering mapping segment. The controller closes the segment
    // proactively on INVALID; if closure already happened this is a no-op.
    return (
      this.state === 'LOCKED' ||
      this.state === 'FREEWHEEL' ||
      this.state === 'MISMATCHED' ||
      this.state === 'INVALID'
    )
  }
}

function isFrameDiscontinuity(previous: TimecodeObservation, next: TimecodeObservation): boolean {
  if (previous.provider !== next.provider || previous.sourceId !== next.sourceId) return true
  if (next.components.frameRate !== previous.components.frameRate) return true
  if (next.wrappedDay) return false
  const arrivedDeltaMs = next.arrivedAtWallMs - previous.arrivedAtWallMs
  if (arrivedDeltaMs < 0) return true
  const frameDelta = next.absoluteFrame - previous.absoluteFrame
  const expectedFrames = (arrivedDeltaMs / 1000) * next.components.frameRate
  const errorFrames = Math.abs(frameDelta - expectedFrames)
  const errorMs = (errorFrames / next.components.frameRate) * 1000
  return errorMs > DISCONTINUITY_FRAME_THRESHOLD_MS
}
