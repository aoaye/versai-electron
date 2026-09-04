/** Local control transport protocol (VRS-231). Separate from production registry version. */

export const LOCAL_CONTROL_PROTOCOL_VERSION = 1 as const

export const LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS = [LOCAL_CONTROL_PROTOCOL_VERSION] as const

/** Default listen port — distinct from rendererOrigin ephemeral port. */
export const LOCAL_CONTROL_DEFAULT_PORT = 18981

export const LOCAL_CONTROL_MAX_PAYLOAD_BYTES = 64 * 1024

export const LOCAL_CONTROL_MAX_CONNECTIONS_LOOPBACK = 8

export const LOCAL_CONTROL_MAX_CONNECTIONS_LAN = 4

export const LOCAL_CONTROL_RATE_LIMIT_PER_SEC = 30

export const LOCAL_CONTROL_OUTBOUND_QUEUE_CAPACITY = 64
