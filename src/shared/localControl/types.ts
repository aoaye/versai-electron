import type { ProductionCommandResult } from '../productionControl/types'
import type { LocalControlPermissionScope } from './permissions'
import type { LocalControlBindMode } from './settings'

export type LocalControlAuthMode = 'not_required' | 'required' | 'unavailable'

export type LocalControlReadiness = 'ready' | 'degraded' | 'unavailable' | 'unknown'

export interface LocalControlHealthReport {
  ok: boolean
  process: 'healthy' | 'stopping'
  protocolVersions: readonly number[]
  registryVersion: number
  bindMode: LocalControlBindMode
  enabled: boolean
  listening: boolean
  host: string
  port: number
  auth: LocalControlAuthMode
  command: LocalControlReadiness
  output: LocalControlReadiness
  entitlement: LocalControlReadiness
  activeConnections: number
}

export interface LocalControlDiscoveryDocument {
  service: 'versai-local-control'
  protocolVersions: readonly number[]
  registryVersion: number
  wsPath: '/ws'
  features: readonly string[]
}

/** Client → server wire types after handshake. */
export type LocalControlClientMessageType =
  | 'hello'
  | 'auth'
  | 'pair'
  | 'command'
  | 'query'
  | 'subscribe'
  | 'unsubscribe'
  | 'ping'

export type LocalControlServerMessageType =
  | 'hello_ok'
  | 'hello_reject'
  | 'auth_ok'
  | 'auth_required'
  | 'auth_denied'
  | 'pair_ok'
  | 'pair_denied'
  | 'command_result'
  | 'query_result'
  | 'snapshot'
  | 'event'
  | 'gap'
  | 'pong'
  | 'error'
  | 'backpressure'

export interface LocalControlHelloMessage {
  v: number
  type: 'hello'
  id: string
  supportedVersions: number[]
  clientName?: string
}

export interface LocalControlAuthMessage {
  v: number
  type: 'auth'
  id: string
  token?: string
}

export interface LocalControlPairMessage {
  v: number
  type: 'pair'
  id: string
  code: string
  clientName?: string
}

export interface LocalControlCommandMessage {
  v: number
  type: 'command'
  id: string
  commandId: string
  params?: Record<string, unknown>
  target?: { kind: string; id: string | null }
  idempotencyKey?: string | null
  correlationId?: string
  cancelTokenId?: string | null
}

export interface LocalControlQueryMessage {
  v: number
  type: 'query'
  id: string
  queryId: string
  params?: Record<string, unknown>
}

export interface LocalControlSubscribeMessage {
  v: number
  type: 'subscribe'
  id: string
  eventIds: string[]
  wantSnapshot?: boolean
}

export interface LocalControlUnsubscribeMessage {
  v: number
  type: 'unsubscribe'
  id: string
  eventIds?: string[]
}

export interface LocalControlPingMessage {
  v: number
  type: 'ping'
  id: string
}

export type LocalControlClientMessage =
  | LocalControlHelloMessage
  | LocalControlAuthMessage
  | LocalControlPairMessage
  | LocalControlCommandMessage
  | LocalControlQueryMessage
  | LocalControlSubscribeMessage
  | LocalControlUnsubscribeMessage
  | LocalControlPingMessage

export interface LocalControlHelloOkMessage {
  v: number
  type: 'hello_ok'
  id: string
  protocolVersion: number
  registryVersion: number
  auth: LocalControlAuthMode
  bindMode: LocalControlBindMode
}

export interface LocalControlHelloRejectMessage {
  v: number
  type: 'hello_reject'
  id: string
  code: string
  message: string
  supportedVersions: readonly number[]
}

export interface LocalControlAuthOkMessage {
  v: number
  type: 'auth_ok'
  id: string
  clientId: string
  scopes: LocalControlPermissionScope[]
  expiresAtMs: number | null
}

export interface LocalControlPairOkMessage {
  v: number
  type: 'pair_ok'
  id: string
  clientId: string
  token: string
  scopes: LocalControlPermissionScope[]
  expiresAtMs: number | null
}

export interface LocalControlCommandResultMessage {
  v: number
  type: 'command_result'
  id: string
  result: ProductionCommandResult
}

export interface LocalControlErrorMessage {
  v: number
  type: 'error'
  id?: string
  code: string
  message: string
}

export interface LocalControlGapMessage {
  v: number
  type: 'gap'
  fromSeq: number
  toSeq: number
}

export interface LocalControlSnapshotMessage {
  v: number
  type: 'snapshot'
  id?: string
  seq: number
  values: Record<string, string | number | boolean | null>
}

export interface LocalControlEventMessage {
  v: number
  type: 'event'
  seq: number
  eventId: string
  value: string | number | boolean | null
  stateAtMs: number
}

export type LocalControlServerMessage =
  | LocalControlHelloOkMessage
  | LocalControlHelloRejectMessage
  | LocalControlAuthOkMessage
  | { v: number; type: 'auth_required' | 'auth_denied'; id: string; message?: string }
  | LocalControlPairOkMessage
  | { v: number; type: 'pair_denied'; id: string; code: string; message: string }
  | LocalControlCommandResultMessage
  | {
      v: number
      type: 'query_result'
      id: string
      queryId: string
      values: Record<string, string | number | boolean | null>
    }
  | LocalControlSnapshotMessage
  | LocalControlEventMessage
  | LocalControlGapMessage
  | { v: number; type: 'pong'; id: string }
  | LocalControlErrorMessage
  | { v: number; type: 'backpressure'; dropped: number; seq: number }
