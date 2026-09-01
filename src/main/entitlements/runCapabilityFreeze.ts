/**
 * In-memory ACTIVE run capability freeze (VRS-188).
 * Persisted JSON on the run row is archival; only the in-memory snap sticky-allows live gates.
 */

import {
  isFallbackStartSource,
  type RunCapabilityDeferredChange,
  type ServiceRunCapabilitySnapshot
} from '../../shared/capabilities/runSnapshot'
import type { CapabilityKey, EntitlementDecision } from '../../shared/capabilities/types'
import type { ServiceRun, ServiceRunStartSource } from '../../shared/serviceEvents'
import { persistRunCapabilitySnapshot } from '../../db/repositories/serviceEventRepository'
import { getEntitlementSnapshot } from './entitlementService'

let activeFreeze: ServiceRunCapabilitySnapshot | null = null
let lastDeferred: RunCapabilityDeferredChange | null = null
const listeners = new Set<(change: RunCapabilityDeferredChange | null) => void>()

export function getActiveRunCapabilitySnapshot(): ServiceRunCapabilitySnapshot | null {
  return activeFreeze
}

export function getRunCapabilityDeferredChange(): RunCapabilityDeferredChange | null {
  return lastDeferred
}

export function subscribeRunCapabilityDeferred(
  listener: (change: RunCapabilityDeferredChange | null) => void
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publishDeferred(change: RunCapabilityDeferredChange | null): void {
  lastDeferred = change
  for (const listener of listeners) {
    try {
      listener(change)
    } catch {
      // ignore subscriber errors
    }
  }
}

export function releaseRunCapabilityFreeze(): void {
  activeFreeze = null
  publishDeferred(null)
}

/**
 * Capture current public decisions into an immutable freeze for the ACTIVE run.
 * Exactly once per run. Fallback starts record preflight.completed = false.
 */
export function bindRunCapabilityFreeze(
  run: ServiceRun,
  options?: {
    capturedAtMs?: number
    preflight?: { completed: boolean; acknowledgedWarningIds?: string[] }
  }
): ServiceRunCapabilitySnapshot {
  if (activeFreeze && activeFreeze.serviceRunId === run.id) {
    return activeFreeze
  }
  if (activeFreeze) {
    throw new Error('Another run capability freeze is already active')
  }
  if (run.capabilitySnapshot) {
    activeFreeze = run.capabilitySnapshot
    return activeFreeze
  }

  const publicSnap = getEntitlementSnapshot()
  const startSource = run.startSource as ServiceRunStartSource
  const preflightCompleted = options?.preflight?.completed ?? !isFallbackStartSource(startSource)
  const snapshot: ServiceRunCapabilitySnapshot = {
    formatVersion: 1,
    serviceRunId: run.id,
    capturedAtMs: options?.capturedAtMs ?? Date.now(),
    startSource,
    source: {
      resolveGeneration: publicSnap.resolveGeneration,
      providerKind: publicSnap.providerKind,
      catalogueRevision: publicSnap.catalogueRevision,
      context: { ...publicSnap.context },
      issuedAtMs: publicSnap.issuedAtMs,
      expiresAtMs: publicSnap.expiresAtMs,
      offlineValidUntilMs: publicSnap.offlineValidUntilMs
    },
    decisions: { ...publicSnap.decisions },
    preflight: {
      completed: preflightCompleted,
      acknowledgedWarningIds: options?.preflight?.acknowledgedWarningIds ?? []
    }
  }

  persistRunCapabilitySnapshot(run.id, snapshot)
  activeFreeze = snapshot
  publishDeferred(null)
  return snapshot
}

export function getFrozenDecision(key: CapabilityKey): EntitlementDecision | null {
  return activeFreeze?.decisions[key] ?? null
}

/**
 * Sticky-allow for live continuity: ALLOWED if freeze said ALLOWED or current says ALLOWED.
 * Does not invent ALLOWED when both deny.
 */
export function isStickyAllowed(
  frozen: EntitlementDecision | null | undefined,
  current: EntitlementDecision | null | undefined
): boolean {
  return frozen?.outcome === 'ALLOWED' || current?.outcome === 'ALLOWED'
}

/** Recompute deferred notice when live entitlements change under an ACTIVE freeze. */
export function refreshRunCapabilityDeferredFromCurrent(
  currentDecisions: Readonly<Record<string, EntitlementDecision>>
): RunCapabilityDeferredChange | null {
  if (!activeFreeze) {
    publishDeferred(null)
    return null
  }
  const lost: string[] = []
  for (const [key, frozen] of Object.entries(activeFreeze.decisions)) {
    if (frozen.outcome !== 'ALLOWED') continue
    const cur = currentDecisions[key]
    if (!cur || cur.outcome !== 'ALLOWED') {
      lost.push(key)
    }
  }
  if (lost.length === 0) {
    publishDeferred(null)
    return null
  }
  const change: RunCapabilityDeferredChange = {
    serviceRunId: activeFreeze.serviceRunId,
    keys: lost,
    detail:
      'Entitlements changed. Active service outputs stay available until End Service; new premium actions use the updated state.',
    capturedAtMs: Date.now()
  }
  publishDeferred(change)
  return change
}
