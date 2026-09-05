/**
 * VRS-326 — Operator platform / six-hour record parsing.
 *
 * Checklist values must be strict booleans. Truthy strings must never promote PASS.
 */

import type {
  Epic33PackagedOsId,
  Epic33PlatformRecord,
  Epic33PlatformRecordShape,
  Epic33SixHourRecord,
  Epic33SixHourRecordShape
} from './types'

const PACKAGED_CHECKLIST_KEYS = [
  'audienceCoreUsable',
  'stageRoutesRecover',
  'ndiSendOrHonestUnavailable',
  'audioRoutingOrHonestUnavailable',
  'recordingPolicyHonored',
  'timecodeMappingConsistent'
] as const

const SIX_HOUR_CHECKLIST_KEYS = [
  'virtualOrWallSixHourCompleted',
  'coreRemainedUsable',
  'mappingConsistentAfterAdvance',
  'budgetsWithinThresholds'
] as const

/**
 * Parse an operator platform record. Returns null when the shape is invalid —
 * including non-boolean checklist values (truthy strings must never promote PASS).
 */
export function platformRecordFromShape(
  shape: unknown,
  expectedOs: Epic33PackagedOsId
): Epic33PlatformRecord | null {
  if (!shape || typeof shape !== 'object') return null
  const s = shape as Record<string, unknown>
  if (s.schemaVersion !== 1) return null
  if (s.os !== expectedOs) return null
  if (typeof s.recordedAt !== 'string' || s.recordedAt.length === 0) return null
  if (typeof s.operator !== 'string' || s.operator.length === 0) return null
  if (typeof s.buildVersion !== 'string' || s.buildVersion.length === 0) return null
  if (typeof s.runtime !== 'string' || s.runtime.length === 0) return null
  if (s.notes !== undefined && typeof s.notes !== 'string') return null
  if (!s.checklist || typeof s.checklist !== 'object') return null
  const checklist = s.checklist as Record<string, unknown>
  for (const key of PACKAGED_CHECKLIST_KEYS) {
    if (typeof checklist[key] !== 'boolean') return null
  }
  const checklistPass = PACKAGED_CHECKLIST_KEYS.every((key) => checklist[key] === true)
  return {
    os: expectedOs,
    recordedAt: s.recordedAt,
    operator: s.operator,
    buildVersion: s.buildVersion,
    runtime: s.runtime,
    checklistPass,
    notes: typeof s.notes === 'string' ? s.notes : ''
  }
}

export function emptyPlatformRecordShape(
  os: Epic33PackagedOsId,
  overrides: Partial<Epic33PlatformRecordShape> = {}
): Epic33PlatformRecordShape {
  return {
    schemaVersion: 1,
    os,
    recordedAt: overrides.recordedAt ?? new Date().toISOString(),
    operator: overrides.operator ?? 'operator-handle',
    buildVersion: overrides.buildVersion ?? '0.0.0',
    runtime: overrides.runtime ?? 'electron',
    checklist: overrides.checklist ?? {
      audienceCoreUsable: false,
      stageRoutesRecover: false,
      ndiSendOrHonestUnavailable: false,
      audioRoutingOrHonestUnavailable: false,
      recordingPolicyHonored: false,
      timecodeMappingConsistent: false
    },
    notes: overrides.notes ?? 'edit this file after running the checklist manually'
  }
}

export function sixHourRecordFromShape(shape: unknown): Epic33SixHourRecord | null {
  if (!shape || typeof shape !== 'object') return null
  const s = shape as Record<string, unknown>
  if (s.schemaVersion !== 1) return null
  if (typeof s.recordedAt !== 'string' || s.recordedAt.length === 0) return null
  if (typeof s.operator !== 'string' || s.operator.length === 0) return null
  if (typeof s.buildVersion !== 'string' || s.buildVersion.length === 0) return null
  if (typeof s.runtime !== 'string' || s.runtime.length === 0) return null
  if (typeof s.platform !== 'string' || s.platform.length === 0) return null
  if (s.notes !== undefined && typeof s.notes !== 'string') return null
  if (!s.checklist || typeof s.checklist !== 'object') return null
  const checklist = s.checklist as Record<string, unknown>
  for (const key of SIX_HOUR_CHECKLIST_KEYS) {
    if (typeof checklist[key] !== 'boolean') return null
  }
  const checklistPass = SIX_HOUR_CHECKLIST_KEYS.every((key) => checklist[key] === true)
  return {
    recordedAt: s.recordedAt,
    operator: s.operator,
    buildVersion: s.buildVersion,
    runtime: s.runtime,
    platform: s.platform,
    checklistPass,
    notes: typeof s.notes === 'string' ? s.notes : ''
  }
}

export function emptySixHourRecordShape(
  overrides: Partial<Epic33SixHourRecordShape> = {}
): Epic33SixHourRecordShape {
  return {
    schemaVersion: 1,
    recordedAt: overrides.recordedAt ?? new Date().toISOString(),
    operator: overrides.operator ?? 'operator-handle',
    buildVersion: overrides.buildVersion ?? '0.0.0',
    runtime: overrides.runtime ?? 'electron',
    platform: overrides.platform ?? 'linux',
    checklist: overrides.checklist ?? {
      virtualOrWallSixHourCompleted: false,
      coreRemainedUsable: false,
      mappingConsistentAfterAdvance: false,
      budgetsWithinThresholds: false
    },
    notes: overrides.notes ?? 'edit after completing a sustained six-hour soak'
  }
}
