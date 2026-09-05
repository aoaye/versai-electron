/**
 * Automation workspace import/export (VRS-237).
 * Versioned bundle; secrets never exported; apply only after review acceptance.
 */

import { createHash } from 'node:crypto'
import { assertNoForbiddenKeys } from '../localControl/schemas'
import { migrateMidiControlProfile } from '../midiControl/migrate'
import { migrateLightingControlProfile } from '../lightingControl/migrate'
import { migrateTimecodeCuesProfile } from '../timecodeCues/migrate'
import {
  AUTOMATION_WORKSPACE_BUNDLE_VERSION,
  type AutomationImportApplyResult,
  type AutomationImportDiff,
  type AutomationImportPreview,
  type AutomationWorkspaceBundleV1
} from './types'

/** Extra secret-like keys beyond local-control forbidden set — stripped on import/export. */
export const AUTOMATION_SECRET_KEYS = new Set([
  'token',
  'tokenHash',
  'tokenSalt',
  'accessToken',
  'providerToken',
  'password',
  'secret',
  'apiKey',
  'api_key',
  'bearer',
  'authorization',
  'credential',
  'credentials',
  'privateKey',
  'clientSecret'
])

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null
}

/**
 * Deep-strip secret keys; collect paths that were removed.
 * Does not mutate the input.
 */
export function stripAutomationSecrets(
  value: unknown,
  path = ''
): { value: unknown; strippedPaths: string[] } {
  if (value == null || typeof value !== 'object') {
    return { value, strippedPaths: [] }
  }
  if (Array.isArray(value)) {
    const strippedPaths: string[] = []
    const next = value.map((item, i) => {
      const child = stripAutomationSecrets(item, `${path}[${i}]`)
      strippedPaths.push(...child.strippedPaths)
      return child.value
    })
    return { value: next, strippedPaths }
  }
  const out: Record<string, unknown> = {}
  const strippedPaths: string[] = []
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const childPath = path ? `${path}.${key}` : key
    if (AUTOMATION_SECRET_KEYS.has(key)) {
      strippedPaths.push(childPath)
      continue
    }
    const nested = stripAutomationSecrets(child, childPath)
    strippedPaths.push(...nested.strippedPaths)
    out[key] = nested.value
  }
  return { value: out, strippedPaths }
}

export function buildAutomationExportBundle(input: {
  midi?: unknown
  lighting?: unknown
  timecodeCues?: unknown
  nowMs?: number
}): AutomationWorkspaceBundleV1 {
  const nowMs = input.nowMs ?? Date.now()
  const midiRaw = input.midi != null ? migrateMidiControlProfile(input.midi) : undefined
  const lightingRaw =
    input.lighting != null ? migrateLightingControlProfile(input.lighting) : undefined
  const cuesRaw =
    input.timecodeCues != null ? migrateTimecodeCuesProfile(input.timecodeCues) : undefined

  const midiStrip = midiRaw ? stripAutomationSecrets(midiRaw) : null
  const lightingStrip = lightingRaw ? stripAutomationSecrets(lightingRaw) : null
  const cuesStrip = cuesRaw ? stripAutomationSecrets(cuesRaw) : null

  return {
    version: AUTOMATION_WORKSPACE_BUNDLE_VERSION,
    exportedAtMs: nowMs,
    ...(midiStrip ? { midi: midiStrip.value as AutomationWorkspaceBundleV1['midi'] } : {}),
    ...(lightingStrip
      ? { lighting: lightingStrip.value as AutomationWorkspaceBundleV1['lighting'] }
      : {}),
    ...(cuesStrip
      ? { timecodeCues: cuesStrip.value as AutomationWorkspaceBundleV1['timecodeCues'] }
      : {})
  }
}

export function previewAutomationImport(raw: unknown): AutomationImportPreview {
  const errors: string[] = []
  const diffs: AutomationImportDiff[] = []
  const o = asRecord(raw)
  if (!o) {
    return {
      ok: false,
      bundleVersion: null,
      diffs: [],
      strippedSecretPaths: [],
      errors: ['Import root must be an object'],
      sanitizedBundle: null,
      previewToken: null
    }
  }

  const version = typeof o.version === 'number' ? o.version : null
  if (version == null) {
    errors.push('Missing bundle version')
  } else if (version !== AUTOMATION_WORKSPACE_BUNDLE_VERSION) {
    diffs.push({
      id: 'bundle.version_mismatch',
      kind: 'version_mismatch',
      title: 'Bundle version mismatch',
      detail: `Bundle version ${version}; workspace expects ${AUTOMATION_WORKSPACE_BUNDLE_VERSION}. Migration may drop unknown fields.`,
      requiresAcceptance: true
    })
  }

  const stripped = stripAutomationSecrets(o)
  if (stripped.strippedPaths.length > 0) {
    diffs.push({
      id: 'bundle.secrets_stripped',
      kind: 'secret_stripped',
      title: 'Secrets excluded',
      detail: `Removed ${stripped.strippedPaths.length} secret field(s): ${stripped.strippedPaths.slice(0, 8).join(', ')}${stripped.strippedPaths.length > 8 ? '…' : ''}`,
      requiresAcceptance: false
    })
  }

  const cleaned = stripped.value as Record<string, unknown>
  const forbidden = assertNoForbiddenKeys(cleaned)
  if (forbidden) {
    errors.push(forbidden)
  }

  let midi = undefined as AutomationWorkspaceBundleV1['midi']
  let lighting = undefined as AutomationWorkspaceBundleV1['lighting']
  let timecodeCues = undefined as AutomationWorkspaceBundleV1['timecodeCues']

  if (cleaned.midi != null) {
    midi = migrateMidiControlProfile(cleaned.midi)
    diffs.push({
      id: 'import.midi_profile',
      kind: 'midi_profile',
      title: 'Replace MIDI profile',
      detail: `Import ${midi.mappings.length} mapping(s) and ${midi.devices.length} device(s). Existing MIDI profile will be overwritten.`,
      requiresAcceptance: true
    })
  }
  if (cleaned.lighting != null) {
    lighting = migrateLightingControlProfile(cleaned.lighting)
    diffs.push({
      id: 'import.lighting_profile',
      kind: 'lighting_profile',
      title: 'Replace lighting profile',
      detail: `Import ${lighting.endpoints.length} endpoint(s) and ${lighting.looks.length} look(s). Existing lighting profile will be overwritten.`,
      requiresAcceptance: true
    })
  }
  if (cleaned.timecodeCues != null) {
    timecodeCues = migrateTimecodeCuesProfile(cleaned.timecodeCues)
    diffs.push({
      id: 'import.timecode_cues_profile',
      kind: 'timecode_cues_profile',
      title: 'Replace cue sequences',
      detail: `Import ${timecodeCues.sequences.length} sequence(s). Existing cue profile will be overwritten (armed state cleared).`,
      requiresAcceptance: true
    })
  }

  if (!midi && !lighting && !timecodeCues) {
    errors.push('Bundle contains no midi, lighting, or timecodeCues profiles')
  }

  const sanitizedBundle: AutomationWorkspaceBundleV1 | null =
    errors.length === 0
      ? {
          version: AUTOMATION_WORKSPACE_BUNDLE_VERSION,
          exportedAtMs:
            typeof cleaned.exportedAtMs === 'number' ? cleaned.exportedAtMs : Date.now(),
          ...(midi ? { midi } : {}),
          ...(lighting ? { lighting } : {}),
          ...(timecodeCues ? { timecodeCues } : {})
        }
      : null

  return {
    ok: errors.length === 0,
    bundleVersion: version,
    diffs,
    strippedSecretPaths: stripped.strippedPaths,
    errors,
    sanitizedBundle,
    previewToken: sanitizedBundle ? hashAutomationBundle(sanitizedBundle) : null
  }
}

/** Canonical hash binding preview → apply (prevents TOCTOU raw swap). */
export function hashAutomationBundle(bundle: AutomationWorkspaceBundleV1): string {
  return createHash('sha256').update(JSON.stringify(bundle)).digest('hex')
}

/**
 * Validate that every requiresAcceptance diff is listed in acceptedDiffIds
 * and that previewToken matches the sanitized bundle content.
 * Does not mutate profiles — caller applies sanitizedBundle when ok.
 */
export function assertImportAcceptance(
  preview: AutomationImportPreview,
  acceptedDiffIds: readonly string[],
  previewToken?: string | null
): AutomationImportApplyResult {
  if (!preview.ok || !preview.sanitizedBundle || !preview.previewToken) {
    return {
      ok: false,
      appliedDiffIds: [],
      errors: preview.errors.length ? preview.errors : ['Import preview is not valid']
    }
  }
  if (!previewToken || previewToken !== preview.previewToken) {
    return {
      ok: false,
      appliedDiffIds: [],
      errors: ['Import preview token mismatch — re-run Preview import before Apply']
    }
  }
  const expected = hashAutomationBundle(preview.sanitizedBundle)
  if (expected !== preview.previewToken) {
    return {
      ok: false,
      appliedDiffIds: [],
      errors: ['Import preview is stale — re-run Preview import']
    }
  }
  const accepted = new Set(acceptedDiffIds)
  const missing = preview.diffs
    .filter((d) => d.requiresAcceptance && !accepted.has(d.id))
    .map((d) => d.id)
  if (missing.length > 0) {
    return {
      ok: false,
      appliedDiffIds: [],
      errors: [`Review required before apply — accept: ${missing.join(', ')}`]
    }
  }
  return {
    ok: true,
    appliedDiffIds: preview.diffs.filter((d) => d.requiresAcceptance).map((d) => d.id),
    errors: []
  }
}
