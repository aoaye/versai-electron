import type { CapabilityDefinition, CapabilityKey } from './types'

/**
 * Compiled Core Free baseline (VRS-184).
 * A downloaded product catalogue must never remove or reduce these.
 */
export const CORE_FREE_CAPABILITY_KEYS = [
  'core.authoring.slides',
  'core.authoring.songs',
  'core.authoring.templates',
  'core.local.playback',
  'core.local.export',
  'core.local.recovery',
  'core.live.clear',
  'core.live.blackout',
  'core.live.logo',
  'core.live.freeze',
  'core.live.manual_navigation'
] as const satisfies readonly CapabilityKey[]

export type CoreFreeCapabilityKey = (typeof CORE_FREE_CAPABILITY_KEYS)[number]

export function isCoreFreeCapabilityKey(key: string): key is CoreFreeCapabilityKey {
  return (CORE_FREE_CAPABILITY_KEYS as readonly string[]).includes(key)
}

export function buildCoreFreeDefinitions(): CapabilityDefinition[] {
  const desc: Record<CoreFreeCapabilityKey, string> = {
    'core.authoring.slides': 'Native slide authoring',
    'core.authoring.songs': 'Native song authoring',
    'core.authoring.templates': 'Native display/template authoring',
    'core.local.playback': 'Local media and presentation playback',
    'core.local.export': 'Local export of projects and content',
    'core.local.recovery': 'Crash recovery and local restore',
    'core.live.clear': 'Emergency Clear output mode',
    'core.live.blackout': 'Emergency Blackout output mode',
    'core.live.logo': 'Emergency Logo output mode',
    'core.live.freeze': 'Freeze on-air output snapshot',
    'core.live.manual_navigation': 'Manual Live slide navigation'
  }
  return CORE_FREE_CAPABILITY_KEYS.map((key) => ({
    key,
    valueKind: 'boolean' as const,
    scopes: ['user', 'device', 'service_run'] as const,
    coreFree: true,
    clientVersionMin: null,
    clientVersionMax: null,
    unavailableBehaviour: 'deny' as const,
    description: desc[key]
  }))
}
