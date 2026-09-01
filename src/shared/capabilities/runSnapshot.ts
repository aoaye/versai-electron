/**
 * Immutable per-service-run capability freeze (VRS-188).
 * Captured at startRun; sticky-allows local capabilities until the run ends.
 */

import type { EntitlementDecision } from './types'
import type { EntitlementProviderKind, EntitlementSubjectContext } from '../entitlements/types'
import type { ServiceRunStartSource } from '../serviceEvents'

export const RUN_CAPABILITY_SNAPSHOT_FORMAT = 1 as const

export interface ServiceRunCapabilityPreflight {
  /** False when the run was created by fallback (FIRST_LIVE / RECORDING / TRANSCRIPTION). */
  completed: boolean
  /** Filled by VRS-182 when explicit Start proceeds with warnings. */
  acknowledgedWarningIds: string[]
}

export interface ServiceRunCapabilitySourceRef {
  resolveGeneration: number
  providerKind: EntitlementProviderKind
  catalogueRevision: string
  context: EntitlementSubjectContext
  issuedAtMs: number | null
  expiresAtMs: number | null
  offlineValidUntilMs: number | null
}

export interface ServiceRunCapabilitySnapshot {
  formatVersion: typeof RUN_CAPABILITY_SNAPSHOT_FORMAT
  serviceRunId: string
  capturedAtMs: number
  startSource: ServiceRunStartSource
  source: ServiceRunCapabilitySourceRef
  decisions: Readonly<Record<string, EntitlementDecision>>
  preflight: ServiceRunCapabilityPreflight
}

export interface RunCapabilityDeferredChange {
  serviceRunId: string
  keys: string[]
  detail: string
  capturedAtMs: number
}

export function isFallbackStartSource(source: ServiceRunStartSource): boolean {
  return source !== 'EXPLICIT'
}

export function parseRunCapabilitySnapshot(raw: unknown): ServiceRunCapabilitySnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.formatVersion !== RUN_CAPABILITY_SNAPSHOT_FORMAT) return null
  if (typeof o.serviceRunId !== 'string' || typeof o.capturedAtMs !== 'number') return null
  if (typeof o.startSource !== 'string') return null
  if (!o.source || typeof o.source !== 'object') return null
  if (!o.decisions || typeof o.decisions !== 'object') return null
  if (!o.preflight || typeof o.preflight !== 'object') return null
  const preflight = o.preflight as Record<string, unknown>
  if (typeof preflight.completed !== 'boolean') return null
  return o as unknown as ServiceRunCapabilitySnapshot
}

export function serializeRunCapabilitySnapshot(snapshot: ServiceRunCapabilitySnapshot): string {
  return JSON.stringify(snapshot)
}
