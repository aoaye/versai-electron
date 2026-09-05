import {
  emptyLightingControlProfile,
  LIGHTING_CONTROL_PROFILE_VERSION,
  LIGHTING_DEFAULT_MAX_HZ,
  LIGHTING_MAX_HZ,
  type LightingControlProfile,
  type LightingEndpoint,
  type LightingFailSafe,
  type LightingLook,
  type LightingLookPatch,
  type LightingProtocol
} from './types'
import { validateEndpoint, validateLook } from './validate'

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null
}

function migrateEndpoint(raw: unknown): LightingEndpoint | null {
  const o = asRecord(raw)
  if (!o || typeof o.endpointId !== 'string' || !o.endpointId) return null
  const protocol: LightingProtocol =
    o.protocol === 'sacn' || o.protocol === 'dmx' ? o.protocol : 'artnet'
  const endpoint: LightingEndpoint = {
    endpointId: o.endpointId,
    protocol,
    universe: typeof o.universe === 'number' ? o.universe : 0,
    host: typeof o.host === 'string' ? o.host : null,
    port: typeof o.port === 'number' ? o.port : null,
    priority: typeof o.priority === 'number' ? o.priority : 100,
    interfaceId: typeof o.interfaceId === 'string' ? o.interfaceId : null,
    label: typeof o.label === 'string' ? o.label : null
  }
  return validateEndpoint(endpoint) ? null : endpoint
}

function migratePatch(raw: unknown): LightingLookPatch | null {
  const o = asRecord(raw)
  if (!o || typeof o.endpointId !== 'string') return null
  const channels: Record<string, number> = {}
  if (o.channels && typeof o.channels === 'object') {
    for (const [k, v] of Object.entries(o.channels as Record<string, unknown>)) {
      if (typeof v === 'number') channels[k] = v
    }
  }
  return {
    endpointId: o.endpointId,
    channels,
    fadeMs: typeof o.fadeMs === 'number' ? o.fadeMs : 0
  }
}

function migrateLook(raw: unknown, endpoints: LightingEndpoint[]): LightingLook | null {
  const o = asRecord(raw)
  if (!o || typeof o.lookId !== 'string' || !o.lookId) return null
  const patches = Array.isArray(o.patches)
    ? o.patches.map(migratePatch).filter((p): p is LightingLookPatch => p != null)
    : []
  const look: LightingLook = {
    lookId: o.lookId,
    title: typeof o.title === 'string' ? o.title : o.lookId,
    patches
  }
  return validateLook(look, endpoints) ? null : look
}

/** Best-effort migrate; invalid entries dropped; disk content otherwise preserved. */
export function migrateLightingControlProfile(raw: unknown): LightingControlProfile {
  const empty = emptyLightingControlProfile()
  const o = asRecord(raw)
  if (!o) return empty

  const endpoints = Array.isArray(o.endpoints)
    ? o.endpoints.map(migrateEndpoint).filter((e): e is LightingEndpoint => e != null)
    : []
  const looks = Array.isArray(o.looks)
    ? o.looks.map((l) => migrateLook(l, endpoints)).filter((l): l is LightingLook => l != null)
    : []
  const failSafe: LightingFailSafe = o.failSafe === 'hold' ? 'hold' : 'release'
  const maxHz =
    typeof o.maxHz === 'number' && o.maxHz > 0
      ? Math.min(LIGHTING_MAX_HZ, Math.floor(o.maxHz))
      : LIGHTING_DEFAULT_MAX_HZ

  return {
    version: LIGHTING_CONTROL_PROFILE_VERSION,
    enabled: o.enabled === true,
    armed: o.armed === true,
    failSafe,
    maxHz,
    endpoints,
    looks
  }
}
