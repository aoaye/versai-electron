/**
 * Automation workspace contracts (VRS-237).
 * Aggregate read model over Local Control / MIDI / lighting / cues — no secrets.
 */

import type { MidiControlProfile, MidiDeviceMatchState } from '../midiControl/types'
import type { LightingControlProfile, LightingPhase } from '../lightingControl/types'
import type { CuePhase, TimecodeCuesProfile } from '../timecodeCues/types'
import type { ProductionCommandResult } from '../productionControl/types'

export const AUTOMATION_WORKSPACE_BUNDLE_VERSION = 1 as const

export type AutomationConflictKind =
  | 'midi_mapping_overlap'
  | 'lighting_universe_ambiguity'
  | 'cue_idempotency_clash'
  | 'midi_device_ambiguous'

export interface AutomationConflict {
  id: string
  kind: AutomationConflictKind
  severity: 'warning' | 'error'
  title: string
  detail: string
  /** Related entity ids (mappingId, endpointId, cueId, …). */
  entityIds: string[]
}

export interface AutomationLocalControlSummary {
  settingsEnabled: boolean
  listening: boolean
  bindMode: string
  host: string
  port: number
  activeConnections: number
  pairedClientCount: number
  authenticatedConnectionCount: number
}

export interface AutomationMidiSummary {
  settingsEnabled: boolean
  profileEnabled: boolean
  adminAllowed: boolean
  deviceCount: number
  mappingCount: number
  devices: Array<{
    bindingId: string
    role: string
    matchState: MidiDeviceMatchState
    nameHint: string | null
  }>
  mappings: Array<{
    mappingId: string
    bindingId: string
    commandId: string
    label: string | null
    feedbackEventId: string | null
    feedbackOutputPortId: string | null
    hasFeedbackOut: boolean
  }>
}

export interface AutomationFeedbackPath {
  id: string
  source: 'midi' | 'production_control'
  title: string
  detail: string
}

export interface AutomationLightingSummary {
  settingsEnabled: boolean
  profileEnabled: boolean
  armed: boolean
  phase: LightingPhase | string
  adminAllowed: boolean
  endpointCount: number
  lookCount: number
  endpoints: Array<{
    endpointId: string
    protocol: string
    universe: number
    label: string | null
  }>
  looks: Array<{ lookId: string; title: string; patchCount: number }>
  lastError: string | null
}

export interface AutomationCuesSummary {
  settingsEnabled: boolean
  profileEnabled: boolean
  armed: boolean
  phase: CuePhase | string
  adminAllowed: boolean
  sequenceCount: number
  armedSequenceId: string | null
  armedServiceRunId: string | null
  sequences: Array<{
    sequenceId: string
    title: string
    cueCount: number
    armed: boolean
  }>
  lastError: string | null
}

export interface AutomationCapabilitySnapshot {
  midiAllowed: boolean
  lightingAllowed: boolean
  timecodeCuesAllowed: boolean
}

/** Public aggregate — never includes tokens, hashes, or credential material. */
export interface AutomationWorkspaceSnapshot {
  capturedAtMs: number
  localControl: AutomationLocalControlSummary
  midi: AutomationMidiSummary
  lighting: AutomationLightingSummary
  cues: AutomationCuesSummary
  capabilities: AutomationCapabilitySnapshot
  conflicts: AutomationConflict[]
  /** Feedback paths operators can inspect (MIDI out + production-control derived events). */
  feedbackPaths: AutomationFeedbackPath[]
}

export interface AutomationWorkspaceBundleV1 {
  version: typeof AUTOMATION_WORKSPACE_BUNDLE_VERSION
  exportedAtMs: number
  midi?: MidiControlProfile
  lighting?: LightingControlProfile
  timecodeCues?: TimecodeCuesProfile
}

export type AutomationImportDiffKind =
  | 'midi_profile'
  | 'lighting_profile'
  | 'timecode_cues_profile'
  | 'secret_stripped'
  | 'version_mismatch'

export interface AutomationImportDiff {
  id: string
  kind: AutomationImportDiffKind
  title: string
  detail: string
  /** When true, apply requires this id in acceptedDiffIds. */
  requiresAcceptance: boolean
}

export interface AutomationImportPreview {
  ok: boolean
  bundleVersion: number | null
  diffs: AutomationImportDiff[]
  strippedSecretPaths: string[]
  errors: string[]
  /** Sanitized bundle ready for apply (secrets removed). */
  sanitizedBundle: AutomationWorkspaceBundleV1 | null
  /**
   * Opaque content binding for apply — hash of canonical sanitized bundle.
   * Apply must present the same token so raw cannot be swapped after review.
   */
  previewToken: string | null
}

export interface AutomationImportApplyResult {
  ok: boolean
  appliedDiffIds: string[]
  errors: string[]
}

export interface AutomationDryRunCommandResult {
  mode: 'dry_run'
  result: ProductionCommandResult
}

export interface AutomationDryRunCueTickResult {
  mode: 'dry_run'
  sequenceId: string
  serviceUs: number | null
  fires: Array<{ cueId: string; commandId: string; idempotencyKey: string }>
  skips: Array<{ cueId: string; reason: string }>
  suspend: boolean
  /** Requests that would have been executed — never dispatched. */
  wouldExecute: Array<{
    commandId: string
    cueId: string
    idempotencyKey: string
    correlationId: string
  }>
}
