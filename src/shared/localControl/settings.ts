import {
  LOCAL_CONTROL_DEFAULT_PORT,
  LOCAL_CONTROL_MAX_CONNECTIONS_LAN,
  LOCAL_CONTROL_MAX_CONNECTIONS_LOOPBACK,
  LOCAL_CONTROL_MAX_PAYLOAD_BYTES,
  LOCAL_CONTROL_OUTBOUND_QUEUE_CAPACITY,
  LOCAL_CONTROL_RATE_LIMIT_PER_SEC
} from './protocolVersion'

export type LocalControlBindMode = 'loopback' | 'lan'

export interface LocalControlSettings {
  /** Off by default — service does not listen until explicitly enabled. */
  enabled: boolean
  /** LAN bind requires explicit `lan` plus `lanExposureAcknowledgedAtMs`. */
  bindMode: LocalControlBindMode
  port: number
  maxPayloadBytes: number
  rateLimitPerSec: number
  outboundQueueCapacity: number
  /**
   * Operator acknowledgement timestamp for LAN exposure (bind addresses + firewall guidance).
   * Required before `bindMode` may be `lan`.
   */
  lanExposureAcknowledgedAtMs: number | null
}

export function defaultLocalControlSettings(): LocalControlSettings {
  return {
    enabled: false,
    bindMode: 'loopback',
    port: LOCAL_CONTROL_DEFAULT_PORT,
    maxPayloadBytes: LOCAL_CONTROL_MAX_PAYLOAD_BYTES,
    rateLimitPerSec: LOCAL_CONTROL_RATE_LIMIT_PER_SEC,
    outboundQueueCapacity: LOCAL_CONTROL_OUTBOUND_QUEUE_CAPACITY,
    lanExposureAcknowledgedAtMs: null
  }
}

export function normalizeLocalControlSettings(raw: unknown): LocalControlSettings {
  const defaults = defaultLocalControlSettings()
  if (!raw || typeof raw !== 'object') return defaults
  const o = raw as Record<string, unknown>
  const port =
    typeof o.port === 'number' && Number.isInteger(o.port) && o.port >= 1024 && o.port <= 65535
      ? o.port
      : defaults.port
  const maxPayloadBytes =
    typeof o.maxPayloadBytes === 'number' && o.maxPayloadBytes > 0
      ? Math.min(Math.floor(o.maxPayloadBytes), LOCAL_CONTROL_MAX_PAYLOAD_BYTES)
      : defaults.maxPayloadBytes
  const rateLimitPerSec =
    typeof o.rateLimitPerSec === 'number' && o.rateLimitPerSec > 0
      ? Math.min(Math.floor(o.rateLimitPerSec), 120)
      : defaults.rateLimitPerSec
  const outboundQueueCapacity =
    typeof o.outboundQueueCapacity === 'number' && o.outboundQueueCapacity >= 3
      ? Math.min(Math.floor(o.outboundQueueCapacity), 256)
      : defaults.outboundQueueCapacity
  const lanExposureAcknowledgedAtMs =
    typeof o.lanExposureAcknowledgedAtMs === 'number' &&
    Number.isFinite(o.lanExposureAcknowledgedAtMs) &&
    o.lanExposureAcknowledgedAtMs > 0
      ? Math.floor(o.lanExposureAcknowledgedAtMs)
      : null
  const wantLan = o.bindMode === 'lan'
  return {
    enabled: o.enabled === true,
    bindMode: wantLan && lanExposureAcknowledgedAtMs != null ? 'lan' : 'loopback',
    port,
    maxPayloadBytes,
    rateLimitPerSec,
    outboundQueueCapacity,
    lanExposureAcknowledgedAtMs
  }
}

/** Deep-merge a partial settings patch onto current normalized settings. */
export function mergeLocalControlSettings(current: unknown, patch: unknown): LocalControlSettings {
  const base = normalizeLocalControlSettings(current)
  if (!patch || typeof patch !== 'object') return base
  return normalizeLocalControlSettings({ ...base, ...(patch as Record<string, unknown>) })
}

export function localControlBindHost(bindMode: LocalControlBindMode): string {
  return bindMode === 'lan' ? '0.0.0.0' : '127.0.0.1'
}

export function localControlMaxConnections(bindMode: LocalControlBindMode): number {
  return bindMode === 'lan'
    ? LOCAL_CONTROL_MAX_CONNECTIONS_LAN
    : LOCAL_CONTROL_MAX_CONNECTIONS_LOOPBACK
}
