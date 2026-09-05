import type { LightingEndpoint, LightingLook, LightingLookPatch, LightingProtocol } from './types'

export type LightingValidationFailure = {
  code: string
  message: string
}

const ARTNET_UNIVERSE_MAX = 32767
const SACN_UNIVERSE_MIN = 1
const SACN_UNIVERSE_MAX = 63999

export function validateUniverse(
  protocol: LightingProtocol,
  universe: number
): LightingValidationFailure | null {
  if (!Number.isInteger(universe)) {
    return { code: 'universe_not_integer', message: 'Universe must be an integer' }
  }
  if (protocol === 'artnet') {
    if (universe < 0 || universe > ARTNET_UNIVERSE_MAX) {
      return {
        code: 'universe_out_of_range',
        message: `Art-Net universe must be 0–${ARTNET_UNIVERSE_MAX}`
      }
    }
    return null
  }
  if (protocol === 'sacn') {
    if (universe < SACN_UNIVERSE_MIN || universe > SACN_UNIVERSE_MAX) {
      return {
        code: 'universe_out_of_range',
        message: `sACN universe must be ${SACN_UNIVERSE_MIN}–${SACN_UNIVERSE_MAX}`
      }
    }
    return null
  }
  // Direct DMX: single universe semantics — treat as 0 only until validated adapter exists.
  if (universe !== 0) {
    return {
      code: 'universe_out_of_range',
      message: 'Direct DMX adapter accepts universe 0 only (pending hardware validation)'
    }
  }
  return null
}

export function validateChannelValue(
  channel: number,
  value: number
): LightingValidationFailure | null {
  if (!Number.isInteger(channel) || channel < 1 || channel > 512) {
    return { code: 'channel_out_of_range', message: 'Channel must be an integer 1–512' }
  }
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    return { code: 'value_out_of_range', message: 'Channel value must be an integer 0–255' }
  }
  return null
}

export function validateEndpoint(endpoint: LightingEndpoint): LightingValidationFailure | null {
  if (!endpoint.endpointId) {
    return { code: 'endpoint_id_required', message: 'endpointId is required' }
  }
  if (
    endpoint.protocol !== 'artnet' &&
    endpoint.protocol !== 'sacn' &&
    endpoint.protocol !== 'dmx'
  ) {
    return { code: 'protocol_unknown', message: 'Unknown lighting protocol' }
  }
  const uni = validateUniverse(endpoint.protocol, endpoint.universe)
  if (uni) return uni
  if (endpoint.protocol === 'sacn') {
    if (!Number.isInteger(endpoint.priority) || endpoint.priority < 0 || endpoint.priority > 200) {
      return { code: 'priority_out_of_range', message: 'sACN priority must be 0–200' }
    }
  }
  return null
}

/**
 * Reject profiles that assign the same numeric universe to both Art-Net and sACN
 * as if they were interchangeable — numbering is protocol-native only.
 */
export function detectCrossProtocolUniverseAmbiguity(
  endpoints: readonly LightingEndpoint[]
): LightingValidationFailure | null {
  const artnet = new Set(endpoints.filter((e) => e.protocol === 'artnet').map((e) => e.universe))
  for (const e of endpoints) {
    if (e.protocol === 'sacn' && artnet.has(e.universe)) {
      return {
        code: 'cross_protocol_universe',
        message: `Universe ${e.universe} used for both Art-Net and sACN — numbering is not interchangeable`
      }
    }
  }
  return null
}

export function validateLookPatch(
  patch: LightingLookPatch,
  endpointIds: ReadonlySet<string>
): LightingValidationFailure | null {
  if (!endpointIds.has(patch.endpointId)) {
    return { code: 'endpoint_missing', message: `Unknown endpoint ${patch.endpointId}` }
  }
  if (!Number.isFinite(patch.fadeMs) || patch.fadeMs < 0 || patch.fadeMs > 60_000) {
    return { code: 'fade_out_of_range', message: 'fadeMs must be 0–60000' }
  }
  for (const [ch, val] of Object.entries(patch.channels)) {
    const channel = Number(ch)
    const err = validateChannelValue(channel, val)
    if (err) return err
  }
  return null
}

export function validateLook(
  look: LightingLook,
  endpoints: readonly LightingEndpoint[]
): LightingValidationFailure | null {
  if (!look.lookId) return { code: 'look_id_required', message: 'lookId is required' }
  const ids = new Set(endpoints.map((e) => e.endpointId))
  for (const patch of look.patches) {
    const err = validateLookPatch(patch, ids)
    if (err) return err
  }
  return null
}

/** Build a 512-byte DMX buffer from channel map (1-based keys). */
export function channelsToBuffer(channels: Record<string, number>): Uint8Array {
  const buf = new Uint8Array(512)
  for (const [ch, val] of Object.entries(channels)) {
    const channel = Number(ch)
    if (channel >= 1 && channel <= 512) {
      buf[channel - 1] = Math.max(0, Math.min(255, Math.floor(val)))
    }
  }
  return buf
}

export function blendBuffers(from: Uint8Array, to: Uint8Array, t: number): Uint8Array {
  const out = new Uint8Array(512)
  const clamped = Math.max(0, Math.min(1, t))
  for (let i = 0; i < 512; i++) {
    const a = from[i] ?? 0
    const b = to[i] ?? 0
    out[i] = Math.round(a + (b - a) * clamped)
  }
  return out
}
