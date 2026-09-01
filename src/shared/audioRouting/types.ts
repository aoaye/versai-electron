/**
 * Multichannel audio routing profiles (VRS-181).
 * One physical output device; logical source buses → hardware channels.
 */

/** Commercial capability for activating multichannel routing (VRS-187 owns requireCapability). */
export const AUDIO_ROUTING_MULTICHANNEL_CAPABILITY = 'audio.routing.multichannel' as const

export const AUDIO_ROUTING_FORMAT_VERSION = 1 as const

/** Logical buses that may be mapped into the matrix. */
export const AUDIO_SOURCE_BUSES = [
  'MAIN_L',
  'MAIN_R',
  'CLICK',
  'CUE',
  'GUIDE',
  'STEM_1',
  'STEM_2',
  'STEM_3',
  'STEM_4'
] as const

export type AudioSourceBusId = (typeof AUDIO_SOURCE_BUSES)[number]

export interface AudioRouteMapping {
  id: string
  sourceBus: AudioSourceBusId
  /** 0-based hardware output channel index on the selected device. */
  hardwareChannel: number
  /** Linear gain 0..2 (1 = unity). */
  gain: number
  muted: boolean
  /** When set, UI treats this cell as half of a stereo pair. */
  stereoPairId: string | null
}

export interface AudioRoutingDeviceIdentity {
  deviceId: string
  label: string
  groupId: string
  channelCount: number
}

export interface AudioRoutingProfile {
  id: string
  name: string
  formatVersion: typeof AUDIO_ROUTING_FORMAT_VERSION
  /** When true and capability allows, engine may open the device. */
  enabled: boolean
  device: AudioRoutingDeviceIdentity | null
  /** Preferred context sample rate; null = device default. */
  sampleRate: number | null
  /** Preferred buffer size hint; null = device default. */
  bufferSize: number | null
  routes: AudioRouteMapping[]
  /** Set when device identity/channel count no longer matches. */
  remapNeeded: boolean
  revision: number
}

export interface AudioRoutingLibrary {
  formatVersion: typeof AUDIO_ROUTING_FORMAT_VERSION
  activeProfileId: string
  profiles: AudioRoutingProfile[]
}

export type AudioRoutingEnginePhase =
  | 'inactive'
  | 'starting'
  | 'live'
  | 'device_lost'
  | 'unavailable'
  | 'failed'

export interface AudioRoutingEngineStatus {
  phase: AudioRoutingEnginePhase
  sampleRate: number | null
  bufferSize: number | null
  /** Estimated output latency in milliseconds when known. */
  latencyMs: number | null
  testToneActive: boolean
  detail: string
  /** Peak meters 0..1 per hardware channel. */
  outputMeters: number[]
}
