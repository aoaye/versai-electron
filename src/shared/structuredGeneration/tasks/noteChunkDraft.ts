/**
 * Note chunk draft task (VRS-225) — optional structured path.
 * Default policy keeps structuredNotesEnabled=false; validators are unit-tested
 * without running real models.
 */

import type { ValidationResult } from '../types'
import type { StructuredTask } from '../types'

export const NOTE_CHUNK_DRAFT_TASK_VERSION = '1.0.0'
export const NOTE_CHUNK_DRAFT_SCHEMA_VERSION = 1 as const

const FORBIDDEN_PROPOSAL_KEYS = new Set([
  'createTask',
  'createEmail',
  'sendEmail',
  'sendMessage',
  'notify',
  'applyToPreview',
  'applyToLive',
  'rewrittenQuote',
  'paraphrase',
  'inventedScripture',
  'inventedSong'
])

export interface NoteChunkDraftPackSummary {
  packId: string
  allowlistedEvidenceIds: string[]
  tipSnippets: Array<{ segmentId: string; text: string }>
}

export interface NoteChunkDraftInput {
  packs: NoteChunkDraftPackSummary[]
  sourceHash: string
}

export interface NoteChunkDraftClaim {
  text: string
  evidenceIds: string[]
  packId: string
}

export interface NoteChunkDraftProposal {
  schemaVersion: typeof NOTE_CHUNK_DRAFT_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  claims: NoteChunkDraftClaim[]
}

function collectForbiddenFields(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  const errors: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PROPOSAL_KEYS.has(key)) {
      errors.push(`Forbidden note-chunk-draft field: ${nextPath}`)
    }
    if (nested && typeof nested === 'object') {
      errors.push(...collectForbiddenFields(nested, nextPath))
    }
  }
  return errors
}

export function validateNoteChunkDraftProposal(
  input: NoteChunkDraftInput,
  raw: unknown
): ValidationResult<NoteChunkDraftProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Output is not an object'] }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== NOTE_CHUNK_DRAFT_SCHEMA_VERSION) errors.push('schemaVersion mismatch')
  if (o.sourceHash !== input.sourceHash) errors.push('sourceHash mismatch')
  if (o.taskVersion !== NOTE_CHUNK_DRAFT_TASK_VERSION) errors.push('taskVersion mismatch')
  if (!Array.isArray(o.claims)) return { ok: false, errors: [...errors, 'claims required'] }
  errors.push(...collectForbiddenFields(o))

  const allowByPack = new Map(input.packs.map((p) => [p.packId, new Set(p.allowlistedEvidenceIds)]))
  const knownPacks = new Set(input.packs.map((p) => p.packId))

  for (const entry of o.claims) {
    if (!entry || typeof entry !== 'object') {
      errors.push('claim must be an object')
      continue
    }
    const e = entry as Record<string, unknown>
    if (typeof e.text !== 'string' || !e.text.trim()) errors.push('claim text required')
    if (typeof e.packId !== 'string' || !knownPacks.has(e.packId)) {
      errors.push(`Unknown packId: ${String(e.packId)}`)
    }
    const evidenceIds = Array.isArray(e.evidenceIds) ? (e.evidenceIds as string[]) : []
    if (evidenceIds.length === 0) errors.push('claim evidenceIds required')
    const allow = allowByPack.get(String(e.packId)) ?? new Set<string>()
    for (const id of evidenceIds) {
      if (!allow.has(id)) errors.push(`Claim cites non-allowlisted evidence: ${id}`)
    }
    errors.push(...collectForbiddenFields(e, 'claim'))
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: raw as NoteChunkDraftProposal, errors: [] }
}

export const noteChunkDraftTask: StructuredTask<NoteChunkDraftInput, NoteChunkDraftProposal> = {
  id: 'note-chunk-draft',
  version: NOTE_CHUNK_DRAFT_TASK_VERSION,
  limits: { maxInputTokens: 1024, maxOutputTokens: 512, timeoutMs: 8_000 },
  buildPrompt: (input) => ({
    system:
      'Draft bounded chunk note claims. Cite only allowlisted evidence IDs. Never invent scripture/song lists or rewrite quotes. Never control Live.',
    user: `Source hash: ${input.sourceHash}\nPacks: ${input.packs.length}`
  }),
  validate: validateNoteChunkDraftProposal
}
