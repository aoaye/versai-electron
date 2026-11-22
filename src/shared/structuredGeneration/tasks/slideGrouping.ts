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

export const SLIDE_GROUPING_REASON_CODES = [
  'long_line',
  'orphan_phrase',
  'unbalanced_group',
  'repeat_inconsistency',
  'safe_area_pressure'
] as const

export type SlideGroupingReasonCode = (typeof SLIDE_GROUPING_REASON_CODES)[number]

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'resolvedFontScale',
  'fontSize',
  'fits',
  'pageCount',
  'fitOverflows',
  'replacementText',
  'lyrics',
  'text',
  'content'
])

export interface SlideGroupingProposal {
  schemaVersion: typeof SLIDE_GROUPING_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  groups: Array<{
    sourceSpanIds: string[]
    rationale?: string
  }>
  warnings: Array<{
    code: SlideGroupingReasonCode | string
    sourceSpanIds: string[]
    explanation: string
  }>
}

export interface SlideGroupingInput {
  document: SourceDocument
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden projection field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function buildSlideGroupingPrompt(input: SlideGroupingInput): {
  system: string
  user: string
} {
  const lines = input.document.atoms.map((atom) => `${atom.id}: ${atom.text}`).join('\n')
  return {
    system:
      'Propose semantic slide groups using source span IDs only. Return JSON with schemaVersion=1, taskVersion="1.0.0", and sourceHash matching the input. Cover every source span ID exactly once in monotonic order. Do not set font sizes or claim fit without measurement.',
    user: `Source hash: ${input.document.hash}\nAtoms:\n${lines}`
  }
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
  errors.push(...collectForbiddenFields(o))

  const assignedInOrder: string[] = []
  for (const group of o.groups) {
    if (!group || typeof group !== 'object') {
      errors.push('Invalid group entry')
      continue
    }
    const ids = Array.isArray((group as Record<string, unknown>).sourceSpanIds)
      ? ((group as Record<string, unknown>).sourceSpanIds as string[])
      : []
    errors.push(
      ...validateSpanCoverage(input.document.atoms, ids).filter(
        (message) => message.startsWith('Duplicate') || message.startsWith('Unknown')
      )
    )
    for (const id of ids) {
      if (assignedInOrder.includes(id)) {
        errors.push(`Duplicate source span: ${id}`)
        continue
      }
      assignedInOrder.push(id)
    }
  }

  errors.push(...validateSpanCoverage(input.document.atoms, assignedInOrder))
  errors.push(...validateMonotonicSpanOrder(input.document.atoms, assignedInOrder))

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as SlideGroupingProposal, errors: [] }
}

export const slideGroupingTask: StructuredTask<SlideGroupingInput, SlideGroupingProposal> = {
  id: 'slide-grouping',
  version: SLIDE_GROUPING_TASK_VERSION,
  limits: { maxInputTokens: 2048, maxOutputTokens: 1024, timeoutMs: 15_000 },
  buildPrompt: buildSlideGroupingPrompt,
  validate: validateSlideGroupingProposal
}

export function slideGroupingFixture(atoms: SourceAtom[]): SlideGroupingInput {
  return { document: buildSourceDocument(atoms) }
}
