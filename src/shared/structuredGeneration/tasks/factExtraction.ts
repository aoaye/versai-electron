/**
 * Fact extraction task (VRS-224) — constrained optional path.
 * Default policy keeps structuredExtractionEnabled=false; validators are unit-tested
 * without running real models.
 */

import type { ValidationResult } from '../types'
import type { StructuredTask } from '../types'
import {
  FACT_OCCURRENCE_KINDS,
  type FactOccurrenceKind
} from '../../serviceUnderstanding/facts/types'

export const FACT_EXTRACTION_TASK_VERSION = '1.0.0'
export const FACT_EXTRACTION_SCHEMA_VERSION = 1 as const

const ALLOWED_KINDS = new Set<string>(FACT_OCCURRENCE_KINDS)

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'createTask',
  'createEmail',
  'sendEmail',
  'sendMessage',
  'notify',
  'externalTaskId',
  'calendarEvent',
  'applyToPreview',
  'applyToLive',
  'replacementText',
  'rewrittenQuote',
  'paraphrase'
])

export interface FactExtractionWindow {
  segmentId: string
  text: string
}

export interface FactExtractionInput {
  windows: FactExtractionWindow[]
  sourceHash: string
}

export interface FactExtractionCandidate {
  kind: FactOccurrenceKind
  evidenceSegmentIds: string[]
  charStart?: number | null
  charEnd?: number | null
  /** Must equal a contiguous substring of an evidence segment's text. */
  quoteText?: string | null
  label?: string | null
  confidence: number
}

export interface FactExtractionProposal {
  schemaVersion: typeof FACT_EXTRACTION_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  candidates: FactExtractionCandidate[]
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden fact-extraction field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

function windowTextById(input: FactExtractionInput): Map<string, string> {
  return new Map(input.windows.map((w) => [w.segmentId, w.text]))
}

export function validateFactExtractionProposal(
  input: FactExtractionInput,
  raw: unknown
): ValidationResult<FactExtractionProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== FACT_EXTRACTION_SCHEMA_VERSION) errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.sourceHash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== FACT_EXTRACTION_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.candidates)) return { ok: false, errors: [...errors, 'candidates required'] }
  errors.push(...collectForbiddenFields(o))

  const knownSegments = new Set(input.windows.map((w) => w.segmentId))
  const texts = windowTextById(input)

  for (const entry of o.candidates) {
    if (!entry || typeof entry !== 'object') {
      errors.push('candidate must be an object')
      continue
    }
    const e = entry as Record<string, unknown>
    if (typeof e.kind !== 'string' || !ALLOWED_KINDS.has(e.kind)) {
      errors.push(`Unknown kind: ${String(e.kind)}`)
    }
    const spans = Array.isArray(e.evidenceSegmentIds) ? (e.evidenceSegmentIds as string[]) : []
    if (spans.length === 0) {
      errors.push('evidenceSegmentIds required')
    }
    for (const id of spans) {
      if (!knownSegments.has(id)) errors.push(`Unknown evidence segment: ${id}`)
    }
    if (typeof e.confidence !== 'number' || e.confidence < 0 || e.confidence > 1) {
      errors.push('confidence must be 0..1')
    }

    if (e.kind === 'EXACT_QUOTE' || (typeof e.quoteText === 'string' && e.quoteText.length > 0)) {
      const quoteText = typeof e.quoteText === 'string' ? e.quoteText : ''
      if (!quoteText) {
        errors.push('EXACT_QUOTE requires quoteText')
      } else {
        const conserved = spans.some((id) => (texts.get(id) ?? '').includes(quoteText))
        if (!conserved) {
          errors.push('quoteText must be byte-equivalent substring of evidence segment text')
        }
      }
    }

    // Reject fields that would create tasks/emails even nested under candidate
    errors.push(...collectForbiddenFields(e, 'candidate'))
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as FactExtractionProposal, errors: [] }
}

export const factExtractionTask: StructuredTask<FactExtractionInput, FactExtractionProposal> = {
  id: 'fact-extraction',
  version: FACT_EXTRACTION_TASK_VERSION,
  limits: { maxInputTokens: 1024, maxOutputTokens: 512, timeoutMs: 8_000 },
  buildPrompt: (input) => ({
    system:
      'Extract bounded fact candidates with exact evidence spans. Never rewrite quote text. Never create tasks, emails, or messages. Unknown kinds are forbidden.',
    user: `Source hash: ${input.sourceHash}\nWindows: ${input.windows.length}`
  }),
  validate: validateFactExtractionProposal
}
