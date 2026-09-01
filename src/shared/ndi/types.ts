/**
 * NDI output settings and runtime status (VRS-179).
 * Capability enforcement catalogue → VRS-187; soft start gate here.
 */

/** Commercial capability for starting NDI send (VRS-187 owns requireCapability). */
export const NDI_INTEGRATION_CAPABILITY = 'integration.ndi' as const

export type NdiColorRange = 'full' | 'limited'
export type NdiAudioSource = 'silence' | 'program'

/** NDI High Bandwidth SDR audio clock (VRS-178 fixture / VRS-179 AC). */
export const NDI_AUDIO_SAMPLE_RATE = 48_000

export interface NdiOutputSettings {
  /** When true, main may start the NDI sender (subject to platform + capability). */
  enabled: boolean
  /** Discoverable NDI source name. */
  sourceName: string
  width: number
  height: number
  fps: number
  /** When true, send BGRA with meaningful alpha (transparent Stream path). */
  transparent: boolean
  colorRange: NdiColorRange
  audioSource: NdiAudioSource
  /** Auto-start when enabled and Stream compositor is available. */
  startOnEnable: boolean
}

export type NdiStatusPhase =
  | 'unavailable'
  | 'disabled'
  | 'starting'
  | 'live'
  | 'degraded'
  | 'reconnecting'
  | 'failed'

export interface NdiRuntimeDiagnostics {
  framesAccepted: number
  framesDropped: number
  audioChunksAccepted: number
  lastError: string | null
  senderPid: number | null
  platformSupported: boolean
  runtimePresent: boolean
}

export interface NdiRuntimeStatus {
  phase: NdiStatusPhase
  settings: NdiOutputSettings
  diagnostics: NdiRuntimeDiagnostics
  /** Human-readable detail; never claims Live when phase is not live/degraded. */
  detail: string
}
