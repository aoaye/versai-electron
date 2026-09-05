/**
 * Production control contracts (VRS-230).
 * Versioned registry of commands, queries, events, cues, targets, results, and feedback.
 * Transports (VRS-231+) and adapters (VRS-234–236) must consume this registry —
 * they must not invent transport-specific mutations or write renderer stores directly.
 */

import type { CapabilityKey } from '../capabilities/types'
import type { OperatorActionKind } from '../serviceEvents'
import type { ServiceTimeUs } from '../serviceClockMapping'

export const PRODUCTION_CONTROL_REGISTRY_VERSION = 1 as const

/** Stable namespaced command id (e.g. `live.take`). */
export type ProductionCommandId = string

/** Stable namespaced query id (e.g. `status.outputs`). */
export type ProductionQueryId = string

/** Stable namespaced event / feedback channel id. */
export type ProductionEventId = string

/**
 * How dangerous the command is for live services.
 * Feeds VRS-232 permission scopes; Core Free live commands stay available manually regardless.
 */
export type LiveSafetyClass = 'safe' | 'live_mutating' | 'armed_only' | 'admin'

/** Idempotency policy declared per command. */
export type IdempotencyPolicy =
  | 'none'
  /** Caller must supply a key; duplicates return the prior result. */
  | 'required'
  /** Optional key; when present, duplicates return the prior result. */
  | 'optional'

export type ProductionFailureKind =
  | 'validation'
  | 'capability'
  | 'target'
  | 'state'
  | 'rate'
  | 'timeout'
  | 'cancellation'
  | 'internal'

export type ProductionTargetKind =
  | 'agenda_item'
  | 'slide'
  | 'output'
  | 'timer'
  | 'section'
  | 'service_run'
  | 'none'

export interface ProductionTargetRef {
  kind: ProductionTargetKind
  id: string | null
}

export interface ProductionParamField {
  name: string
  type: 'string' | 'number' | 'boolean' | 'enum'
  required: boolean
  enumValues?: readonly string[]
  description: string
}

/**
 * Domain action this command adapts (VRS-094 / VRS-161 operator kinds).
 * Null for queries or commands without a factual operator-action analogue.
 */
export type ProductionDomainAction = OperatorActionKind | null

export interface ProductionCommandDefinition {
  id: ProductionCommandId
  kind: 'command'
  title: string
  description: string
  params: readonly ProductionParamField[]
  targetKinds: readonly ProductionTargetKind[]
  capabilityKey: CapabilityKey
  liveSafetyClass: LiveSafetyClass
  idempotency: IdempotencyPolicy
  /** When true, the command may be repeated without an idempotency key (e.g. next). */
  repeatable: boolean
  domainAction: ProductionDomainAction
  /** Factual service-event types expected on success (documentation for VRS-161 wiring). */
  emitsFacts: readonly string[]
}

export interface ProductionQueryDefinition {
  id: ProductionQueryId
  kind: 'query'
  title: string
  description: string
  params: readonly ProductionParamField[]
  capabilityKey: CapabilityKey | null
  /** Feedback / event ids this query snapshot can populate. */
  feedbackIds: readonly ProductionEventId[]
}

export interface ProductionEventDefinition {
  id: ProductionEventId
  kind: 'event'
  title: string
  description: string
  /** Feedback values are always derived from application state — never command inputs. */
  derivedFromState: true
}

export type ProductionRegistryEntry =
  | ProductionCommandDefinition
  | ProductionQueryDefinition
  | ProductionEventDefinition

export interface ProductionControlRegistry {
  version: typeof PRODUCTION_CONTROL_REGISTRY_VERSION
  label: string
  commands: readonly ProductionCommandDefinition[]
  queries: readonly ProductionQueryDefinition[]
  events: readonly ProductionEventDefinition[]
}

export type ProductionCommandSource =
  | 'manual'
  | 'local_api'
  | 'companion'
  | 'midi'
  | 'lighting'
  | 'timecode'
  | 'automation'

export interface ProductionCommandRequest {
  commandId: ProductionCommandId
  params: Readonly<Record<string, unknown>>
  target: ProductionTargetRef
  /** Required when the command's idempotency policy is `required`. */
  idempotencyKey: string | null
  correlationId: string
  source: ProductionCommandSource
  /** Wall-clock ms when the client issued the request. */
  issuedAtMs: number
  /** Optional cancel token id; checked by later executors. */
  cancelTokenId: string | null
}

export interface ProductionCommandSuccess {
  ok: true
  commandId: ProductionCommandId
  correlationId: string
  idempotencyKey: string | null
  /** True when this result was replayed from the idempotency cache. */
  replayed: boolean
  domainAction: ProductionDomainAction
  detail: string
  completedAtMs: number
}

export interface ProductionCommandFailure {
  ok: false
  commandId: ProductionCommandId
  correlationId: string
  idempotencyKey: string | null
  kind: ProductionFailureKind
  code: string
  message: string
  completedAtMs: number
}

export type ProductionCommandResult = ProductionCommandSuccess | ProductionCommandFailure

/**
 * Authoritative application state snapshot used for availability, targets, and feedback.
 * Populated by later tickets from stores / main — never from feedback channels.
 */
export interface ProductionStateSnapshot {
  atMs: number
  serviceRunId: string | null
  liveItemId: string | null
  liveSlideId: string | null
  previewItemId: string | null
  previewSlideId: string | null
  outputMode: 'live' | 'blackout' | 'logo' | 'clear'
  agendaItemIds: readonly string[]
  slideIdsByItem: Readonly<Record<string, readonly string[]>>
  sectionIds: readonly string[]
  timerIds: readonly string[]
  outputIds: readonly string[]
  /** Capability decisions keyed by CapabilityKey. */
  capabilityAllowed: Readonly<Record<string, boolean>>
  /** When false, automation transports are degraded; manual remains available. */
  automationAvailable: boolean
  serviceTimeUs: ServiceTimeUs | null
  /** Lighting arm state (VRS-235); false when lighting is disabled/disarmed. */
  lightingArmed: boolean
  /** Lighting runtime phase string for feedback. */
  lightingPhase: string | null
  /** Last lighting adapter/status error, if any. */
  lightingLastError: string | null
  /** Timecode cue sequence armed (VRS-236); false when disabled/disarmed. */
  cueArmed: boolean
  /** Cue scheduler phase string for feedback. */
  cuePhase: string | null
  /** Last cue scheduler error, if any. */
  cueLastError: string | null
}

export interface ProductionAvailabilityEntry {
  commandId: ProductionCommandId
  available: boolean
  reason: string | null
  /** Manual UI may still invoke Core Free commands when automation is degraded. */
  manualAlwaysAvailable: boolean
}

export interface ProductionAvailabilitySnapshot {
  atMs: number
  automationAvailable: boolean
  entries: readonly ProductionAvailabilityEntry[]
}

export interface ProductionFeedbackValue {
  eventId: ProductionEventId
  value: string | number | boolean | null
  /** Stamp so transports can suppress echo (VRS-234). */
  stateAtMs: number
  correlationHint: string | null
}

export type ProductionCueTrigger =
  | { kind: 'service_time'; serviceUs: ServiceTimeUs }
  | {
      kind: 'mapped_external'
      /** Opaque observation id from VRS-174 mapping — not clock authority. */
      observationId: string
      mappedServiceUs: ServiceTimeUs
      uncertaintyUs: ServiceTimeUs
    }

export type ProductionCueArmState = 'disarmed' | 'armed' | 'fired' | 'cancelled'

export interface ProductionCue {
  id: string
  title: string
  commandId: ProductionCommandId
  params: Readonly<Record<string, unknown>>
  target: ProductionTargetRef
  trigger: ProductionCueTrigger
  armState: ProductionCueArmState
  idempotencyKey: string
}
