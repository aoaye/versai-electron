/**
 * Slide grouping proposal task (VRS-212 schema).
 */

import type { SourceDocument } from '../sourceSpans'
import {
  buildSourceDocument,
  validateMonotonicSpanOrder,
  validateSpanCoverage
} from '../sourceSpans'
import type { SourceAtom } from '../sourceSpans'
import type { StructuredTask, ValidationResult } from '../types'

export const SLIDE_GROUPING_TASK_VERSION = '1.0.0'
export const SLIDE_GROUPING_SCHEMA_VERSION = 1 as const

export interface SlideGroupingProposal {
  schemaVersion: typeof SLIDE_GROUPING_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  groups: Array<{
    sourceSpanIds: string[]
    rationale?: string
  }>
  warnings: Array<{
    code: string
    sourceSpanIds: string[]
    explanation: string
  }>
}

export interface SlideGroupingInput {
  document: SourceDocument
}

export function validateSlideGroupingProposal(
  input: SlideGroupingInput,
  raw: unknown
): ValidationResult<SlideGroupingProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== SLIDE_GROUPING_SCHEMA_VERSION) errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.document.hash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== SLIDE_GROUPING_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.groups)) return { ok: false, errors: [...errors, 'groups required'] }

  const used: string[] = []
  for (const group of o.groups) {
    if (!group || typeof group !== 'object') continue
    const ids = (group as Record<string, unknown>).sourceSpanIds
    if (Array.isArray(ids)) used.push(...(ids as string[]))
  }
  errors.push(...validateSpanCoverage(input.document.atoms, used))
  errors.push(...validateMonotonicSpanOrder(input.document.atoms, used))
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as SlideGroupingProposal, errors: [] }
}

export const slideGroupingTask: StructuredTask<SlideGroupingInput, SlideGroupingProposal> = {
  id: 'slide-grouping',
  version: SLIDE_GROUPING_TASK_VERSION,
  limits: { maxInputTokens: 2048, maxOutputTokens: 1024, timeoutMs: 15_000 },
  buildPrompt: (input) => ({
    system: 'Propose semantic slide groups using source span IDs only.',
    user: `Source hash: ${input.document.hash}`
  }),
  validate: validateSlideGroupingProposal
}

export function slideGroupingFixture(atoms: SourceAtom[]): SlideGroupingInput {
  return { document: buildSourceDocument(atoms) }
}
