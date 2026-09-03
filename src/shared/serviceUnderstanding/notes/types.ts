import { z } from 'zod'

export const NOTES_FEATURE_ID = 'service-understanding' as const
export const NOTES_TASK_ID = 'service-notes' as const
/** Pinned default service-notes profile. */
export const NOTES_CONFIG_VERSION = 'service-notes-v1' as const

export const NOTE_SECTION_LEVELS = ['CHUNK', 'SERMON', 'SERVICE'] as const
export type NoteSectionLevel = (typeof NOTE_SECTION_LEVELS)[number]

export const NOTE_VERSION_STATUSES = ['DRAFT', 'ACCEPTED', 'SUPERSEDED'] as const
export type NoteVersionStatus = (typeof NOTE_VERSION_STATUSES)[number]

export const NOTE_DOCUMENT_STATUSES = ['DRAFT', 'ACCEPTED'] as const
export type NoteDocumentStatus = (typeof NOTE_DOCUMENT_STATUSES)[number]

export const NOTE_BLOCK_KINDS = [
  'claim',
  'factual_list',
  'exact_quote',
  'manual_locked',
  'uncertainty'
] as const
export type NoteBlockKind = (typeof NOTE_BLOCK_KINDS)[number]

export const NOTE_FACTUAL_LIST_KINDS = ['scripture', 'song'] as const
export type NoteFactualListKind = (typeof NOTE_FACTUAL_LIST_KINDS)[number]

export const NOTE_OVERRIDE_KINDS = [
  'accept',
  'edit_claim',
  'mark_unsupported',
  'lock_manual',
  'unlock_manual',
  'revert_section'
] as const
export type NoteOverrideKind = (typeof NOTE_OVERRIDE_KINDS)[number]

export const NOTE_CONFLICT_KINDS = [
  'stale_target',
  'missing_target',
  'invalid_citation',
  'invalid_factual_list',
  'invalid_quote',
  'validation_rejected'
] as const
export type NoteConflictKind = (typeof NOTE_CONFLICT_KINDS)[number]

export interface NoteClaim {
  id: string
  text: string
  evidenceIds: string[]
  unsupported?: boolean
}

export interface NoteFactualList {
  id: string
  listKind: NoteFactualListKind
  /** Fact occurrence ids from VRS-224 only — never invented. */
  factOccurrenceIds: string[]
}

export interface NoteExactQuote {
  id: string
  factOccurrenceId: string
  /** Byte-equal to fact.payload.quoteText. */
  quoteText: string
  evidenceIds: string[]
}

export interface NoteManualLocked {
  id: string
  text: string
}

export interface NoteUncertainty {
  id: string
  text: string
  evidenceIds?: string[]
}

export type NoteBlock =
  | { kind: 'claim'; claim: NoteClaim }
  | { kind: 'factual_list'; factualList: NoteFactualList }
  | { kind: 'exact_quote'; exactQuote: NoteExactQuote }
  | { kind: 'manual_locked'; manual: NoteManualLocked }
  | { kind: 'uncertainty'; uncertainty: NoteUncertainty }

export interface NoteSection {
  id: string
  level: NoteSectionLevel
  title: string
  startServiceUs: number
  endServiceUs: number
  childSectionIds: string[]
  blocks: NoteBlock[]
  /** Evidence pack id for CHUNK sections. */
  packId?: string | null
}

export interface NoteProvenance {
  featureId: typeof NOTES_FEATURE_ID
  taskId: typeof NOTES_TASK_ID
  configVersion: string
  sourceHashes: Record<string, string>
}

export interface ServiceNoteDocument {
  id: string
  serviceRunId: string
  status: NoteDocumentStatus
  configVersion: string
  sections: NoteSection[]
  provenance: NoteProvenance
}

export interface NoteOverride {
  id: string
  noteVersionId: string
  kind: NoteOverrideKind
  targetSectionId?: string | null
  targetClaimId?: string | null
  payload: Record<string, unknown>
  createdAt: Date
}

export interface NoteConflict {
  id: string
  overrideId: string
  kind: NoteConflictKind
  detail: string
  createdAt: Date
}

export interface NoteVersion {
  id: string
  serviceRunId: string
  version: number
  status: NoteVersionStatus
  featureId: typeof NOTES_FEATURE_ID
  taskId: typeof NOTES_TASK_ID
  configVersion: string
  analysisRunId: string | null
  document: ServiceNoteDocument
  sourceHashes: Record<string, string>
  createdAt: Date
}

export interface NoteVersionSummary {
  noteVersionId: string
  serviceRunId: string
  version: number
  status: NoteVersionStatus
  sectionCount: number
  claimCount: number
  overrideCount: number
  conflictCount: number
}

export interface BuildNotesResult {
  version: NoteVersion
  conflicts: NoteConflict[]
}

/** Minimal tip transcript segment for pack builders. */
export interface NoteTranscriptSegment {
  id: string
  text: string
  startServiceUs: number | null
  endServiceUs: number | null
}

/** Minimal timeline segment for pack windowing. */
export interface NoteTimelineSegment {
  id: string
  kind: string
  phase: string | null
  startServiceUs: number
  endServiceUs: number | null
}

/** Minimal topic occurrence for pack allowlists. */
export interface NoteTopicOccurrence {
  id: string
  taxonomyId: string
  startServiceUs: number
  endServiceUs: number
}

/** Minimal fact occurrence for factual lists / quotes. */
export interface NoteFactOccurrence {
  id: string
  kind: string
  status: string
  startServiceUs: number
  endServiceUs: number
  payload: {
    label?: string
    resourceId?: string | null
    quoteText?: string | null
  }
}

export const noteClaimSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
    evidenceIds: z.array(z.string().min(1)).min(1),
    unsupported: z.boolean().optional()
  })
  .strict()

export const noteFactualListSchema = z
  .object({
    id: z.string().min(1),
    listKind: z.enum(NOTE_FACTUAL_LIST_KINDS),
    factOccurrenceIds: z.array(z.string().min(1))
  })
  .strict()

export const noteExactQuoteSchema = z
  .object({
    id: z.string().min(1),
    factOccurrenceId: z.string().min(1),
    quoteText: z.string().min(1),
    evidenceIds: z.array(z.string().min(1))
  })
  .strict()

export const noteManualLockedSchema = z
  .object({
    id: z.string().min(1),
    text: z.string()
  })
  .strict()

export const noteUncertaintySchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
    evidenceIds: z.array(z.string().min(1)).optional()
  })
  .strict()

export const noteBlockSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('claim'), claim: noteClaimSchema }).strict(),
  z.object({ kind: z.literal('factual_list'), factualList: noteFactualListSchema }).strict(),
  z.object({ kind: z.literal('exact_quote'), exactQuote: noteExactQuoteSchema }).strict(),
  z.object({ kind: z.literal('manual_locked'), manual: noteManualLockedSchema }).strict(),
  z.object({ kind: z.literal('uncertainty'), uncertainty: noteUncertaintySchema }).strict()
])

export const noteSectionSchema = z
  .object({
    id: z.string().min(1),
    level: z.enum(NOTE_SECTION_LEVELS),
    title: z.string(),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative(),
    childSectionIds: z.array(z.string().min(1)),
    blocks: z.array(noteBlockSchema),
    packId: z.string().nullable().optional()
  })
  .strict()

export const serviceNoteDocumentSchema = z
  .object({
    id: z.string().min(1),
    serviceRunId: z.string().min(1),
    status: z.enum(NOTE_DOCUMENT_STATUSES),
    configVersion: z.string().min(1),
    sections: z.array(noteSectionSchema),
    provenance: z
      .object({
        featureId: z.literal(NOTES_FEATURE_ID),
        taskId: z.literal(NOTES_TASK_ID),
        configVersion: z.string().min(1),
        sourceHashes: z.record(z.string(), z.string())
      })
      .strict()
  })
  .strict()

export const appendNoteOverrideInputSchema = z
  .object({
    serviceRunId: z.string().min(1),
    kind: z.enum(NOTE_OVERRIDE_KINDS),
    targetSectionId: z.string().nullable().optional(),
    targetClaimId: z.string().nullable().optional(),
    payload: z.record(z.string(), z.unknown()).optional()
  })
  .strict()

export type AppendNoteOverrideInput = z.infer<typeof appendNoteOverrideInputSchema>
