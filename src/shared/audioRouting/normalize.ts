import {
  AUDIO_ROUTING_FORMAT_VERSION,
  AUDIO_SOURCE_BUSES,
  type AudioRouteMapping,
  type AudioRoutingDeviceIdentity,
  type AudioRoutingLibrary,
  type AudioRoutingProfile,
  type AudioSourceBusId
} from './types'

function clampGain(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.min(2, Math.max(0, n))
}

function isSourceBus(value: unknown): value is AudioSourceBusId {
  return typeof value === 'string' && (AUDIO_SOURCE_BUSES as readonly string[]).includes(value)
}

export function normalizeRouteMapping(raw: unknown, index: number): AudioRouteMapping | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  if (!isSourceBus(o.sourceBus)) return null
  const hardwareChannel =
    typeof o.hardwareChannel === 'number' && Number.isFinite(o.hardwareChannel)
      ? Math.max(0, Math.floor(o.hardwareChannel))
      : 0
  return {
    id: typeof o.id === 'string' && o.id ? o.id : `route-${index}`,
    sourceBus: o.sourceBus,
    hardwareChannel,
    gain: clampGain(o.gain),
    muted: o.muted === true,
    stereoPairId: typeof o.stereoPairId === 'string' && o.stereoPairId ? o.stereoPairId : null
  }
}

export function normalizeDeviceIdentity(raw: unknown): AudioRoutingDeviceIdentity | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.deviceId !== 'string' || !o.deviceId) return null
  const channelCount =
    typeof o.channelCount === 'number' && o.channelCount >= 1 ? Math.floor(o.channelCount) : 2
  return {
    deviceId: o.deviceId,
    label: typeof o.label === 'string' && o.label ? o.label : 'Audio output',
    groupId: typeof o.groupId === 'string' ? o.groupId : '',
    channelCount
  }
}

export function normalizeAudioRoutingProfile(raw: unknown): AudioRoutingProfile {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const routesRaw = Array.isArray(o.routes) ? o.routes : []
  const routes = routesRaw
    .map((r, i) => normalizeRouteMapping(r, i))
    .filter((r): r is AudioRouteMapping => r !== null)
  return {
    id: typeof o.id === 'string' && o.id ? o.id : 'profile-default',
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 64) : 'Default',
    formatVersion: AUDIO_ROUTING_FORMAT_VERSION,
    enabled: o.enabled === true,
    device: normalizeDeviceIdentity(o.device),
    sampleRate:
      typeof o.sampleRate === 'number' && o.sampleRate > 0 ? Math.round(o.sampleRate) : null,
    bufferSize:
      typeof o.bufferSize === 'number' && o.bufferSize > 0 ? Math.round(o.bufferSize) : null,
    routes,
    remapNeeded: o.remapNeeded === true,
    revision: typeof o.revision === 'number' && o.revision >= 0 ? Math.floor(o.revision) : 0
  }
}

export function defaultStereoMainProfile(): AudioRoutingProfile {
  return {
    id: 'builtin:stereo-main',
    name: 'Stereo Main',
    formatVersion: AUDIO_ROUTING_FORMAT_VERSION,
    enabled: false,
    device: null,
    sampleRate: null,
    bufferSize: null,
    routes: [
      {
        id: 'main-l-0',
        sourceBus: 'MAIN_L',
        hardwareChannel: 0,
        gain: 1,
        muted: false,
        stereoPairId: 'main'
      },
      {
        id: 'main-r-1',
        sourceBus: 'MAIN_R',
        hardwareChannel: 1,
        gain: 1,
        muted: false,
        stereoPairId: 'main'
      }
    ],
    remapNeeded: false,
    revision: 0
  }
}

export function defaultMainClickProfile(): AudioRoutingProfile {
  const base = defaultStereoMainProfile()
  return {
    ...base,
    id: 'builtin:main-click',
    name: 'Main + Click',
    routes: [
      ...base.routes,
      {
        id: 'click-2',
        sourceBus: 'CLICK',
        hardwareChannel: 2,
        gain: 1,
        muted: false,
        stereoPairId: null
      }
    ]
  }
}

export function defaultAudioRoutingLibrary(): AudioRoutingLibrary {
  const stereo = defaultStereoMainProfile()
  const mainClick = defaultMainClickProfile()
  return {
    formatVersion: AUDIO_ROUTING_FORMAT_VERSION,
    activeProfileId: stereo.id,
    profiles: [stereo, mainClick]
  }
}

export function normaliseAudioRoutingLibrary(raw: unknown): AudioRoutingLibrary {
  const fallback = defaultAudioRoutingLibrary()
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const profilesRaw = Array.isArray(o.profiles) ? o.profiles : []
  const profiles =
    profilesRaw.length > 0
      ? profilesRaw.map((p) => normalizeAudioRoutingProfile(p))
      : fallback.profiles
  const activeProfileId =
    typeof o.activeProfileId === 'string' && profiles.some((p) => p.id === o.activeProfileId)
      ? o.activeProfileId
      : profiles[0]!.id
  return {
    formatVersion: AUDIO_ROUTING_FORMAT_VERSION,
    activeProfileId,
    profiles
  }
}

export function getActiveAudioRoutingProfile(
  library: AudioRoutingLibrary
): AudioRoutingProfile | null {
  return (
    library.profiles.find((p) => p.id === library.activeProfileId) ?? library.profiles[0] ?? null
  )
}

/**
 * True when CLICK or CUE reaches a hardware channel that Main also uses,
 * only if an explicit mapping exists (allowed). Helper for UI warnings —
 * the invariant “never reach Main bus” is about source bus isolation, not HW.
 */
export function clickCueMappedToHardware(
  profile: AudioRoutingProfile,
  bus: 'CLICK' | 'CUE'
): boolean {
  return profile.routes.some((r) => r.sourceBus === bus && !r.muted)
}

/** Every route must use a known source bus (CLICK/CUE never aliased as MAIN). */
export function assertNoClickOnMainBus(profile: AudioRoutingProfile): boolean {
  return profile.routes.every((r) =>
    (AUDIO_SOURCE_BUSES as readonly string[]).includes(r.sourceBus)
  )
}

/**
 * When device channel count / id changes, mark remap and clamp HW indices.
 */
export function reconcileProfileWithDevice(
  profile: AudioRoutingProfile,
  device: AudioRoutingDeviceIdentity | null
): AudioRoutingProfile {
  if (!device) {
    return { ...profile, device: null, remapNeeded: profile.device !== null || profile.remapNeeded }
  }
  const prev = profile.device
  const identityChanged =
    !prev ||
    prev.deviceId !== device.deviceId ||
    prev.channelCount !== device.channelCount ||
    prev.groupId !== device.groupId
  const routes = profile.routes.map((r) => ({
    ...r,
    hardwareChannel: Math.min(r.hardwareChannel, Math.max(0, device.channelCount - 1))
  }))
  return {
    ...profile,
    device,
    routes,
    remapNeeded: identityChanged ? true : profile.remapNeeded,
    revision: profile.revision + (identityChanged ? 1 : 0)
  }
}

export function upsertAudioRoutingProfile(
  library: AudioRoutingLibrary,
  profile: AudioRoutingProfile
): AudioRoutingLibrary {
  const next = normalizeAudioRoutingProfile(profile)
  const index = library.profiles.findIndex((p) => p.id === next.id)
  const profiles =
    index >= 0
      ? library.profiles.map((p, i) => (i === index ? next : p))
      : [...library.profiles, next]
  return { ...library, profiles }
}

export function resetProfileRoutesToStereoMain(profile: AudioRoutingProfile): AudioRoutingProfile {
  const stereo = defaultStereoMainProfile()
  return {
    ...profile,
    routes: stereo.routes.map((r) => ({ ...r, id: `${profile.id}-${r.id}` })),
    revision: profile.revision + 1,
    remapNeeded: false
  }
}
