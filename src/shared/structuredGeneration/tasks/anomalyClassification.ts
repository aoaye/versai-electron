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
  buildPrompt: (input) => ({
    system: 'Classify lyric anomalies from a closed code set. Never suggest lyric repairs.',
    user: `Source hash: ${input.document.hash}`
  }),
  validate: validateAnomalyClassificationProposal
}

export function anomalyClassificationFixture(atoms: SourceAtom[]): AnomalyClassificationInput {
  return { document: buildSourceDocument(atoms) }
}
