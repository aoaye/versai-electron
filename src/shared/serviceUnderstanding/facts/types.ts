import { z } from 'zod'

export const FACTS_FEATURE_ID = 'service-understanding' as const
export const FACTS_TASK_ID = 'fact-extraction' as const
/** Pinned default fact extractor profile. */
export const FACTS_CONFIG_VERSION = 'fact-extractor-v1' as const

export const FACT_OCCURRENCE_KINDS = [
  'DISPLAYED_SCRIPTURE',
  'DISPLAYED_SONG',
  'MENTIONED_SCRIPTURE',
  'EXACT_QUOTE',
  'DECISION',
  'ACTION_ITEM'
] as const
export type FactOccurrenceKind = (typeof FACT_OCCURRENCE_KINDS)[number]

export const FACT_STATUSES = ['PROPOSED', 'CONFIRMED', 'DISMISSED', 'UNRESOLVED'] as const
export type FactStatus = (typeof FACT_STATUSES)[number]

export const FACT_SOURCES = ['FACTUAL', 'INTERPRETED'] as const
export type FactSource = (typeof FACT_SOURCES)[number]

export const FACT_OVERRIDE_KINDS = ['confirm', 'dismiss', 'edit_label'] as const
export type FactOverrideKind = (typeof FACT_OVERRIDE_KINDS)[number]

export const FACT_CONFLICT_KINDS = [
  'stale_occurrence',
  'missing_occurrence',
  'invalid_confirm',
  'invalid_dismiss',
  'invalid_edit_label'
] as const
export type FactConflictKind = (typeof FACT_CONFLICT_KINDS)[number]

/**
 * Exact retained evidence for an occurrence. Interpreted candidates must cite
 * segment ids (and optionally char offsets). Displayed facts cite event ids.
 */
export interface FactEvidence {
  segmentIds: string[]
  charStart?: number | null
  charEnd?: number | null
  eventIds: string[]
}

export interface FactOccurrencePayload {
  /** Operator-facing label (reference text, song title, quote snippet, decision text). */
  label: string
  /** Canonical scripture resource id when resolved. */
  resourceId?: string | null
  /** Canonical verse ids when mention/display resolves. */
  canonicalIds?: string[]
  /** Exact quote text — must be byte-equal to retained transcript substring. */
  quoteText?: string | null
  /** Soft notes for regenerator / diagnostics. */
  notes?: string | null
  /** Presentation origin for displayed scripture provenance (AI-09). */
  triggerSource?: import('../../serviceEvents').ScriptureTriggerSource
}

export interface FactOccurrence {
  id: string
  sequence: number
  kind: FactOccurrenceKind
  status: FactStatus
  source: FactSource
  startServiceUs: number
  endServiceUs: number
  confidence: number
  payload: FactOccurrencePayload
  evidence: FactEvidence
  configVersion: string
}

export interface FactOverride {
  id: string
  factVersionId: string
  kind: FactOverrideKind
  targetOccurrenceIds: string[]
  /** For edit_label: replacement label (INTERPRETED only). */
  editLabel?: string | null
  note?: string | null
  createdAt: Date
}

export interface FactConflict {
  id: string
  overrideId: string
  kind: FactConflictKind
  detail: string
  createdAt: Date
}

export interface FactVersion {
  id: string
  serviceRunId: string
  version: number
  featureId: typeof FACTS_FEATURE_ID
  taskId: typeof FACTS_TASK_ID
  configVersion: string
  analysisRunId: string | null
  createdAt: Date
}

export interface FactExtractionResult {
  id: string
  serviceRunId: string
  version: number
  featureId: typeof FACTS_FEATURE_ID
  taskId: typeof FACTS_TASK_ID
  configVersion: string
  analysisRunId: string | null
  occurrences: FactOccurrence[]
  createdAt: Date
}

export interface FactExtractionSummary {
  factVersionId: string
  serviceRunId: string
  version: number
  occurrenceCount: number
  proposedCount: number
  confirmedCount: number
  dismissedCount: number
  unresolvedCount: number
  displayedCount: number
  interpretedCount: number
  overrideCount: number
  conflictCount: number
}

export interface ListFactOccurrencesOptions {
  afterSequence?: number
  limit?: number
}

export interface BuildFactsResult {
  extraction: FactExtractionResult
  conflicts: FactConflict[]
}

/** Minimal tip transcript segment for pure extractors. */
export interface FactTranscriptSegment {
  id: string
  text: string
  startServiceUs: number | null
  endServiceUs: number | null
}

/** Minimal timeline segment for displayed resource materialization. */
export interface FactTimelineSegment {
  id: string
  linkedResources: Array<{
    kind: string
    resourceId: string
    title?: string
    startServiceUs: number
    endServiceUs: number | null
    evidenceEventIds?: string[]
  }>
}

/** Minimal FACTUAL event shape for displayed materialization. */
export interface FactSourceEvent {
  id: string
  eventType: string
  dataLevel: string
  startMs: number
  payload: Record<string, unknown>
}

/**
 * Injected reference parser keeps shared free of DB aliases.
 * Returns ok with canonical ids / bookId, or fail.
 */
export type FactParseReferenceResult =
  | {
      ok: true
      value: {
        canonicalIds: string[]
        bookId: string | null
        /** Normalized reference label if available. */
        label?: string
      }
    }
  | { ok: false; error?: { code?: string; message?: string } }

export type FactParseReference = (text: string) => FactParseReferenceResult

export const factEvidenceSchema = z
  .object({
    segmentIds: z.array(z.string().min(1)),
    charStart: z.number().int().nonnegative().nullable().optional(),
    charEnd: z.number().int().nonnegative().nullable().optional(),
    eventIds: z.array(z.string().min(1))
  })
  .strict()

export const factOccurrencePayloadSchema = z
  .object({
    label: z.string(),
    resourceId: z.string().nullable().optional(),
    canonicalIds: z.array(z.string()).optional(),
    quoteText: z.string().nullable().optional(),
    notes: z.string().nullable().optional()
  })
  .strict()

export const factOccurrenceSchema = z
  .object({
    id: z.string().min(1),
    sequence: z.number().int().positive(),
    kind: z.enum(FACT_OCCURRENCE_KINDS),
    status: z.enum(FACT_STATUSES),
    source: z.enum(FACT_SOURCES),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative(),
    confidence: z.number().min(0).max(1),
    payload: factOccurrencePayloadSchema,
    evidence: factEvidenceSchema,
    configVersion: z.string().min(1)
  })
  .strict()

export const appendFactOverrideInputSchema = z
  .object({
    serviceRunId: z.string().min(1),
    kind: z.enum(FACT_OVERRIDE_KINDS),
    targetOccurrenceIds: z.array(z.string().min(1)).min(1),
    editLabel: z.string().nullable().optional(),
    note: z.string().nullable().optional()
  })
  .strict()

export type AppendFactOverrideInput = z.infer<typeof appendFactOverrideInputSchema>
