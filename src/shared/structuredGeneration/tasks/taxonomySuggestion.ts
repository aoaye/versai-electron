/**
 * Taxonomy ID suggestion task (VRS-214 schema).
 */

import type { SourceDocument } from '../sourceSpans'
import { buildSourceDocument } from '../sourceSpans'
import type { SourceAtom } from '../sourceSpans'
import type { StructuredTask, ValidationResult } from '../types'

export const TAXONOMY_SUGGESTION_TASK_VERSION = '1.0.0'
export const TAXONOMY_SUGGESTION_SCHEMA_VERSION = 1 as const

export const FORBIDDEN_TAXONOMY_INFERENCE_CODES = [
  'doctrinal_judgment',
  'copyright_owner',
  'licence_status',
  'sensitive_identity'
] as const

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'freeFormLabel',
  'newTaxonomyId',
  'taxonomyLabel',
  'copyright',
  'licence',
  'license',
  'doctrinal',
  'sensitiveIdentity',
  'generateBackground',
  'downloadUrl',
  'applyToPreview',
  'applyToLive',
  'replacementText',
  'lyrics'
])

export interface TaxonomySuggestionProposal {
  schemaVersion: typeof TAXONOMY_SUGGESTION_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  suggestions: Array<{
    taxonomyId: string
    confidence: number
    evidenceSpanIds: string[]
    explanation?: string
  }>
}

export interface TaxonomySuggestionInput {
  document: SourceDocument
  allowedTaxonomyIds: string[]
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden taxonomy field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function validateTaxonomySuggestionProposal(
  input: TaxonomySuggestionInput,
  raw: unknown
): ValidationResult<TaxonomySuggestionProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== TAXONOMY_SUGGESTION_SCHEMA_VERSION) errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.document.hash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== TAXONOMY_SUGGESTION_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.suggestions))
    return { ok: false, errors: [...errors, 'suggestions required'] }
  errors.push(...collectForbiddenFields(o))

  const allowed = new Set(input.allowedTaxonomyIds)
  const known = new Set(input.document.atoms.map((a) => a.id))
  for (const entry of o.suggestions) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    if (typeof e.taxonomyId !== 'string' || !allowed.has(e.taxonomyId)) {
      errors.push(`taxonomyId not allowed: ${e.taxonomyId}`)
    }
    if (typeof e.confidence !== 'number' || e.confidence < 0 || e.confidence > 1) {
      errors.push('confidence must be 0..1')
    }
    const spans = Array.isArray(e.evidenceSpanIds) ? (e.evidenceSpanIds as string[]) : []
    for (const id of spans) {
      if (!known.has(id)) errors.push(`Unknown evidence span: ${id}`)
    }
    if (typeof e.explanation === 'string') {
      const lower = e.explanation.toLowerCase()
      for (const code of FORBIDDEN_TAXONOMY_INFERENCE_CODES) {
        if (lower.includes(code.replace(/_/g, ' '))) {
          errors.push(`Forbidden inference in explanation: ${code}`)
        }
      }
      if (/copyright|licen[cs]e|doctrinal|identity/.test(lower)) {
        errors.push('Forbidden sensitive inference in explanation')
      }
    }
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as TaxonomySuggestionProposal, errors: [] }
}

export const taxonomySuggestionTask: StructuredTask<
  TaxonomySuggestionInput,
  TaxonomySuggestionProposal
> = {
  id: 'taxonomy-suggestion',
  version: TAXONOMY_SUGGESTION_TASK_VERSION,
  limits: { maxInputTokens: 1024, maxOutputTokens: 256, timeoutMs: 8_000 },
  buildPrompt: (input) => {
    const atomLines = input.document.atoms.map((a) => `${a.id}: ${a.text}`).join('\n')
    return {
      system:
        'Suggest taxonomy IDs from the allowlist only. Return JSON with schemaVersion=1, taskVersion="1.0.0", and sourceHash matching the input. Provide confidence (0..1) and evidenceSpanIds from the provided atom IDs. Never invent labels, infer copyright/licence/doctrine/identity, or propose media generation.',
      user: `Allowed: ${input.allowedTaxonomyIds.join(', ')}\nSource hash: ${input.document.hash}\nAtoms:\n${atomLines}`
    }
  },
  validate: validateTaxonomySuggestionProposal
}

export function taxonomySuggestionFixture(
  atoms: SourceAtom[],
  allowedTaxonomyIds: string[]
): TaxonomySuggestionInput {
  return { document: buildSourceDocument(atoms), allowedTaxonomyIds }
}
