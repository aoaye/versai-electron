/**
 * Shared, renderer/main-safe types for SMPTE LTC and MTC ingest (VRS-175).
 *
 * The service clock remains authoritative. Nothing in this module may mutate
 * or observe the service clock — it only produces normalized observations that
 * upstream mapping segments can persist and diagnostics can display.
 */

/** Supported production frame rates. */
export type TimeCodeFrameRate =
  | 23.976
  | 24
  | 25
  | 29.97 // 29.97 non-drop
  | 30

/** Encoded frame rate carrying drop-frame semantics. */
export type TimeCodeFrameRateKey = '23.976' | '24' | '25' | '29.97-ND' | '29.97-DF' | '30'

/** Origin of a time-code observation. */
export type TimeCodeProviderKind = 'LTC' | 'MTC'

/**
 * Provider lock state.
 *
 * - `DISABLED`: provider is off in settings.
 * - `DISCONNECTED`: provider is enabled but no device/port is available.
 * - `SEEKING_LOCK`: signal detected, waiting for enough frames to confirm.
 * - `LOCKED`: frames arrive on time.
 * - `FREEWHEEL`: last frame is stale but within `freewheelMs` — assume continuity.
 * - `LOST`: freewheel window exceeded; open mapping is closed.
 * - `MISMATCHED`: incoming frame rate disagrees with the operator-configured
 *   `expectedFrameRate`. Freewheel/lost semantics still apply.
 * - `INVALID`: last decoded packet failed structural validation (bad CRC,
 *   malformed QF, etc). The provider stays alive and tries the next frame.
 */
export type TimeCodeLockState =
  | 'DISABLED'
  | 'DISCONNECTED'
  | 'SEEKING_LOCK'
  | 'LOCKED'
  | 'FREEWHEEL'
  | 'LOST'
  | 'MISMATCHED'
  | 'INVALID'

/** Decoded SMPTE-style HH:MM:SS:FF components (with drop-frame bit). */
export interface TimecodeComponents {
  hours: number
  minutes: number
  seconds: number
  frames: number
  frameRate: TimeCodeFrameRate
  dropFrame: boolean
}

/**
 * A normalized observation from an LTC/MTC provider. Callers must round `arrivedAtWallMs`
 * to the highest-resolution wall time available (`performance.timeOrigin + performance.now()`
 * in the renderer). `absoluteFrame` is the SMPTE frame number from start-of-day (0..).
 */
export interface TimecodeObservation {
  provider: TimeCodeProviderKind
  /** Stable identity for the provider instance (device id or port id). */
  sourceId: string
  arrivedAtWallMs: number
  components: TimecodeComponents
  absoluteFrame: number
  /** Frame quality in [0, 1]. 1 = clean, 0 = malformed. */
  quality: number
  /** True when the observation crossed a 24h wrap since the previous frame. */
  wrappedDay: boolean
  /** Structural note — not a hard error; a soft flag for diagnostics. */
  note?: string | null
}

/** Structural error surface for provider decoders. */
export interface TimecodeProviderError {
  provider: TimeCodeProviderKind
  sourceId: string
  code:
    | 'MALFORMED_QF'
    | 'MALFORMED_SYSEX'
    | 'MALFORMED_LTC'
    | 'RATE_MISMATCH'
    | 'BAD_CRC'
    | 'DECODE_TIMEOUT'
    | 'DEVICE_DISCONNECTED'
    | 'UNSUPPORTED_RATE'
  message: string
  arrivedAtWallMs: number
}

/**
 * Read-only snapshot published for the diagnostics panel. Does not include
 * private raw text or PCM buffers — safe to render to operators.
 */
export interface TimeCodeProviderDiagnostics {
  provider: TimeCodeProviderKind
  sourceId: string | null
  state: TimeCodeLockState
  lastObservation: TimecodeObservation | null
  lastErrorCode: TimecodeProviderError['code'] | null
  lastErrorMessage: string | null
  /** Frames received since the last transition to `LOCKED`. */
  framesSinceLock: number
  /** Frame count that failed decode since the panel was opened. */
  malformedCount: number
  /** Discontinuities detected (non-monotonic jumps > threshold). */
  discontinuityCount: number
  /** `undefined` when there is no `LOCKED` history in this session. */
  detectedFrameRateKey?: TimeCodeFrameRateKey
  /** Configured expected rate (settings). */
  expectedFrameRateKey: 'auto' | TimeCodeFrameRateKey
  freewheelMs: number
  userOffsetUs: number
  /** Milliseconds since `lastObservation.arrivedAtWallMs`. */
  lastFrameAgeMs: number
  /** Rolling frame-rate estimate (frames/sec) or null before lock. */
  measuredRate: number | null
  /** Estimated drift ppm relative to declared/expected rate. */
  driftPpm: number | null
}
