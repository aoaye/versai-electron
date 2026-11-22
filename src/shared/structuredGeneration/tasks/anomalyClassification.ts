/**
 * Lyric anomaly classification task (VRS-213 schema).
 */

import type { SourceDocument } from '../sourceSpans'
import { buildSourceDocument } from '../sourceSpans'
import type { SourceAtom } from '../sourceSpans'
import type { StructuredTask, ValidationResult } from '../types'

export const ANOMALY_CLASSIFICATION_TASK_VERSION = '1.0.0'
export const ANOMALY_CLASSIFICATION_SCHEMA_VERSION = 1 as const

export const ANOMALY_CODES = [
  'duplicate_section',
  'inconsistent_label',
  'long_line',
  'suspicious_gap',
  'unknown'
] as const

export type AnomalyCode = (typeof ANOMALY_CODES)[number]

export interface AnomalyClassificationProposal {
  schemaVersion: typeof ANOMALY_CLASSIFICATION_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  anomalies: Array<{
    code: AnomalyCode
    severity: 'info' | 'warning'
    sourceSpanIds: string[]
    explanation: string
  }>
}

export interface AnomalyClassificationInput {
  document: SourceDocument
  ambiguousCandidates?: Array<{
    code: AnomalyCode
    sourceSpanIds: string[]
    hint: string
  }>
}

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'replacementText',
  'lyrics',
  'text',
  'content',
  'mergedLyrics',
  'deleteSection',
  'resolvedFontScale',
  'fits'
])

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden mutation field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function validateAnomalyClassificationProposal(
  input: AnomalyClassificationInput,
  raw: unknown
): ValidationResult<AnomalyClassificationProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== ANOMALY_CLASSIFICATION_SCHEMA_VERSION)
    errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.document.hash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== ANOMALY_CLASSIFICATION_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.anomalies)) return { ok: false, errors: [...errors, 'anomalies required'] }
  errors.push(...collectForbiddenFields(o))

  const known = new Set(input.document.atoms.map((a) => a.id))
  for (const entry of o.anomalies) {
    if (!entry || typeof entry !== 'object') {
      errors.push('Invalid anomaly entry')
      continue
    }
    const e = entry as Record<string, unknown>
    if (!ANOMALY_CODES.includes(e.code as AnomalyCode))
      errors.push(`Invalid anomaly code: ${e.code}`)
    if (e.severity !== 'info' && e.severity !== 'warning') errors.push('Invalid severity')
    const spans = Array.isArray(e.sourceSpanIds) ? (e.sourceSpanIds as string[]) : []
    for (const id of spans) {
      if (!known.has(id)) errors.push(`Unknown span in anomaly: ${id}`)
    }
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as AnomalyClassificationProposal, errors: [] }
}

export const anomalyClassificationTask: StructuredTask<
  AnomalyClassificationInput,
  AnomalyClassificationProposal
> = {
  id: 'anomaly-classification',
  version: ANOMALY_CLASSIFICATION_TASK_VERSION,
  limits: { maxInputTokens: 2048, maxOutputTokens: 512, timeoutMs: 10_000 },
  buildPrompt: (input) => {
    const atomLines = input.document.atoms.map((a) => `${a.id}: ${a.text}`).join('\n')
    const candidateLines =
      input.ambiguousCandidates
        ?.map(
          (candidate) =>
            `${candidate.code}: ${candidate.sourceSpanIds.join(',')} — ${candidate.hint}`
        )
        .join('\n') ?? 'none'
    return {
      system:
        'Classify lyric anomalies from the closed code set. Return JSON with schemaVersion=1, taskVersion="1.0.0", and sourceHash matching the input. Reference only known atom span IDs; never suggest lyric repairs, merges, or deletions.',
      user: `Source hash: ${input.document.hash}\nAtoms:\n${atomLines}\nAmbiguous candidates:\n${candidateLines}`
    }
  },
  validate: validateAnomalyClassificationProposal
}

export function anomalyClassificationFixture(atoms: SourceAtom[]): AnomalyClassificationInput {
  return { document: buildSourceDocument(atoms) }
}
