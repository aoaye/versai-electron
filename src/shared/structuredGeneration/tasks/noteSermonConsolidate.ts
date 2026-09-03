/**
 * Note sermon consolidate task (VRS-225) — optional structured path.
 */

import type { ValidationResult } from '../types'
import type { StructuredTask } from '../types'

export const NOTE_SERMON_CONSOLIDATE_TASK_VERSION = '1.0.0'
export const NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION = 1 as const

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'createTask',
  'sendEmail',
  'applyToLive',
  'inventedScripture',
  'inventedSong',
  'rewrittenQuote'
])

export interface NoteSermonConsolidateInput {
  chunkSectionIds: string[]
  allowlistedEvidenceIds: string[]
  /** Fact occurrence ids already known — scripture/song lists must subset these. */
  knownFactOccurrenceIds: string[]
  sourceHash: string
}

export interface NoteSermonConsolidateProposal {
  schemaVersion: typeof NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  claims: Array<{ text: string; evidenceIds: string[] }>
  scriptureFactIds: string[]
  songFactIds: string[]
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden note-sermon-consolidate field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function validateNoteSermonConsolidateProposal(
  input: NoteSermonConsolidateInput,
  raw: unknown
): ValidationResult<NoteSermonConsolidateProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== NOTE_SERMON_CONSOLIDATE_SCHEMA_VERSION) {
    errors.push('schemaVersion mismatch')
  }
  if (o.sourceHash !== input.sourceHash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== NOTE_SERMON_CONSOLIDATE_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.claims)) return { ok: false, errors: [...errors, 'claims required'] }
  errors.push(...collectForbiddenFields(o))

  const allow = new Set(input.allowlistedEvidenceIds)
  const knownFacts = new Set(input.knownFactOccurrenceIds)

  for (const entry of o.claims) {
    if (!entry || typeof entry !== 'object') {
      errors.push('claim must be an object')
      continue
    }
    const e = entry as Record<string, unknown>
    const evidenceIds = Array.isArray(e.evidenceIds) ? (e.evidenceIds as string[]) : []
    if (evidenceIds.length === 0) errors.push('claim evidenceIds required')
    for (const id of evidenceIds) {
      if (!allow.has(id)) errors.push(`Claim cites non-allowlisted evidence: ${id}`)
    }
  }

  const scriptureFactIds = Array.isArray(o.scriptureFactIds) ? (o.scriptureFactIds as string[]) : []
  const songFactIds = Array.isArray(o.songFactIds) ? (o.songFactIds as string[]) : []
  for (const id of [...scriptureFactIds, ...songFactIds]) {
    if (!knownFacts.has(id)) {
      errors.push(`Invented scripture/song fact id rejected: ${id}`)
    }
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as NoteSermonConsolidateProposal, errors: [] }
}

export const noteSermonConsolidateTask: StructuredTask<
  NoteSermonConsolidateInput,
  NoteSermonConsolidateProposal
> = {
  id: 'note-sermon-consolidate',
  version: NOTE_SERMON_CONSOLIDATE_TASK_VERSION,
  limits: { maxInputTokens: 1024, maxOutputTokens: 512, timeoutMs: 8_000 },
  buildPrompt: (input) => ({
    system:
      'Consolidate chunk notes into a sermon section. Cite allowlisted evidence only. Scripture/song lists must use known fact IDs. Never rewrite quotes.',
    user: `Source hash: ${input.sourceHash}\nChunks: ${input.chunkSectionIds.length}`
  }),
  validate: validateNoteSermonConsolidateProposal
}
