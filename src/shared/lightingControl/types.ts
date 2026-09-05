/** Lighting control contracts (VRS-235). Looks execute only through VRS-230. */

export const LIGHTING_CONTROL_PROFILE_VERSION = 1 as const
export const LIGHTING_INTEGRATION_CAPABILITY = 'integration.lighting' as const
export const LIGHTING_DEFAULT_MAX_HZ = 40 as const
/** Hard ceiling — ticket requires ≤40 Hz/universe. */
export const LIGHTING_MAX_HZ = 40 as const
export const LIGHTING_TEST_MAX_MS = 30_000 as const

export type LightingProtocol = 'artnet' | 'sacn' | 'dmx'
export type LightingFailSafe = 'hold' | 'release'
export type LightingPhase =
  | 'unavailable'
  | 'disabled'
  | 'disarmed'
  | 'armed'
  | 'sending'
  | 'testing'
  | 'degraded'
  | 'failed'

export interface LightingEndpoint {
  endpointId: string
  protocol: LightingProtocol
  /** Protocol-native universe number (Art-Net 0–32767, sACN 1–63999). */
  universe: number
  /** Optional unicast host; null = protocol default multicast/broadcast. */
  host: string | null
  port: number | null
  /** sACN priority 0–200; ignored for Art-Net. */
  priority: number
  /** OS network interface name/id hint; null = default route. */
  interfaceId: string | null
  label: string | null
}

export interface LightingLookPatch {
  endpointId: string
  /** Channel 1–512 → value 0–255. */
  channels: Record<string, number>
  fadeMs: number
}

export interface LightingLook {
  lookId: string
  title: string
  patches: LightingLookPatch[]
}

export interface LightingControlProfile {
  version: typeof LIGHTING_CONTROL_PROFILE_VERSION
  enabled: boolean
  armed: boolean
  failSafe: LightingFailSafe
  maxHz: number
  endpoints: LightingEndpoint[]
  looks: LightingLook[]
}

export interface LightingControlSettings {
  /** Off by default — no UDP until enabled. */
  enabled: boolean
}

export function defaultLightingControlSettings(): LightingControlSettings {
  return { enabled: false }
}

export function normalizeLightingControlSettings(raw: unknown): LightingControlSettings {
  if (!raw || typeof raw !== 'object') return defaultLightingControlSettings()
  const o = raw as Record<string, unknown>
  return { enabled: o.enabled === true }
}

export function emptyLightingControlProfile(): LightingControlProfile {
  return {
    version: LIGHTING_CONTROL_PROFILE_VERSION,
    enabled: false,
    armed: false,
    failSafe: 'release',
    maxHz: LIGHTING_DEFAULT_MAX_HZ,
    endpoints: [],
    looks: []
  }
}

export interface LightingRuntimeStatus {
  phase: LightingPhase
  armed: boolean
  enabled: boolean
  lastError: string | null
  testActiveUntilMs: number | null
  productionClaimed: boolean
  adapterNotes: string[]
}
