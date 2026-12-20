/**
 * Lyric structure/formatting task (VRS-211 schema, VRS-209 validator).
 */

import type { SourceAtom, SourceDocument } from '../sourceSpans'
import {
  buildSourceDocument,
  validateMonotonicSpanOrder,
  validateSpanCoverage
} from '../sourceSpans'
import type { StructuredPrompt, StructuredTask, ValidationResult } from '../types'
import { segmentGraphemes } from '../../textSegmenter'

export const LYRIC_FORMATTING_TASK_VERSION = '1.0.0'
export const LYRIC_FORMATTING_SCHEMA_VERSION = 1 as const

export type LyricSectionType = 'verse' | 'chorus' | 'bridge' | 'tag' | 'intro' | 'outro' | 'unknown'

export interface LyricFormattingProposal {
  schemaVersion: typeof LYRIC_FORMATTING_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  sections: Array<{
    proposedType: LyricSectionType
    label?: string
    sourceSpanIds: string[]
    slides: Array<{
      sourceSpanIds: string[]
      splitOffsets?: number[]
    }>
    repeatsDefinitionId?: string
  }>
  warnings: Array<{
    code: string
    sourceSpanIds: string[]
    explanation: string
  }>
}

export interface LyricFormattingInput {
  document: SourceDocument
}

export function buildLyricFormattingPrompt(input: LyricFormattingInput): StructuredPrompt {
  const lines = input.document.atoms.map((a) => `${a.id}: ${a.text}`).join('\n')
  return {
    system:
      'You classify lyric structure only. Return JSON matching the schema with schemaVersion=1, taskVersion="1.0.0", and sourceHash matching the input. Partition the input lines into sections in their original order. Keep each section together in one slide unless the source contains explicit stanza breaks. Preserve line boundaries and leave screen pagination to the display. Every line belongs to exactly one section and one slide. After the last line end the sections array. Do not rewrite text.',
    user: `Source hash: ${input.document.hash}\nAtoms:\n${lines}`
  }
}

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'replacementText',
  'lyrics',
  'text',
  'content',
  'rewrittenText'
])

function collectForbiddenReplacementFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden replacement field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenReplacementFields(nested, nextPath))
    }
  }
  return errors
}

function validateSplitOffsets(
  atoms: SourceAtom[],
  spanIds: string[],
  splitOffsets: unknown
): string[] {
  if (splitOffsets === undefined) return []
  if (!Array.isArray(splitOffsets)) return ['splitOffsets must be an array']
  const combined = spanIds.map((id) => atoms.find((atom) => atom.id === id)?.text ?? '').join('')
  const graphemeCount = segmentGraphemes(combined.replace(/\n$/, '')).length
  const errors: string[] = []
  for (const offset of splitOffsets) {
    if (typeof offset !== 'number' || !Number.isInteger(offset)) {
      errors.push('splitOffsets must contain integers')
      continue
    }
    if (offset < 0 || offset > graphemeCount) {
      errors.push(`splitOffsets out of grapheme range: ${offset}`)
    }
  }
  return errors
}

export function validateLyricFormattingProposal(
  input: LyricFormattingInput,
  raw: unknown
): ValidationResult<LyricFormattingProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['Output is not an object'] }
  }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== LYRIC_FORMATTING_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${LYRIC_FORMATTING_SCHEMA_VERSION}`)
  }
  if (o.sourceHash !== input.document.hash) {
    errors.push('sourceHash mismatch')
  }
  if (o.taskVersion !== LYRIC_FORMATTING_TASK_VERSION) {
    errors.push('taskVersion mismatch')
  }
  if (!Array.isArray(o.sections)) {
    return { ok: false, errors: [...errors, 'sections must be an array'] }
  }
  errors.push(...collectForbiddenReplacementFields(o))

  const assignedInOrder: string[] = []

  for (const section of o.sections) {
    if (!section || typeof section !== 'object') {
      errors.push('Invalid section entry')
      continue
    }
    const s = section as Record<string, unknown>
    const sectionSpans = Array.isArray(s.sourceSpanIds) ? (s.sourceSpanIds as string[]) : []
    errors.push(
      ...validateSpanCoverage(input.document.atoms, sectionSpans).filter(
        (message) => message.startsWith('Duplicate') || message.startsWith('Unknown')
      )
    )

    const slideSpanLists: string[][] = []
    if (Array.isArray(s.slides)) {
      for (const slide of s.slides) {
        if (!slide || typeof slide !== 'object') continue
        const slideSpans = Array.isArray((slide as Record<string, unknown>).sourceSpanIds)
          ? ((slide as Record<string, unknown>).sourceSpanIds as string[])
          : []
        errors.push(
          ...validateSpanCoverage(input.document.atoms, slideSpans).filter(
            (message) => message.startsWith('Duplicate') || message.startsWith('Unknown')
          )
        )
        errors.push(
          ...validateSplitOffsets(
            input.document.atoms,
            slideSpans,
            (slide as Record<string, unknown>).splitOffsets
          )
        )
        slideSpanLists.push(slideSpans)
      }
    }

    const spansToAssign = slideSpanLists.length > 0 ? slideSpanLists.flat() : sectionSpans
    for (const id of spansToAssign) {
      if (assignedInOrder.includes(id)) {
        errors.push(`Duplicate source span: ${id}`)
        continue
      }
      assignedInOrder.push(id)
    }
  }

  errors.push(...validateSpanCoverage(input.document.atoms, assignedInOrder))
  errors.push(...validateMonotonicSpanOrder(input.document.atoms, assignedInOrder))

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    value: raw as LyricFormattingProposal,
    errors: []
  }
}

export const lyricFormattingTask: StructuredTask<LyricFormattingInput, LyricFormattingProposal> = {
  id: 'lyric-formatting',
  version: LYRIC_FORMATTING_TASK_VERSION,
  limits: { maxInputTokens: 4096, maxOutputTokens: 2048, timeoutMs: 30_000 },
  buildPrompt: buildLyricFormattingPrompt,
  validate: validateLyricFormattingProposal
}

export function lyricFormattingFixture(atoms: SourceAtom[]): LyricFormattingInput {
  return { document: buildSourceDocument(atoms) }
}
