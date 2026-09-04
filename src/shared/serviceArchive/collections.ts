/**
 * Evidence collections (VRS-272).
 *
 * A collection is a user-curated ordered list of stable
 * `ArchiveEvidenceRef`s (Epic 38 ids) plus optional manual notes. Collections
 * NEVER duplicate transcript text — they store references. Text materialisation
 * is only performed at explicit self-contained export time.
 *
 * Ordering is preserved via a deterministic `sortOrder` per item. Duplicate refs
 * (same kind + id) are rejected by policy; the store `addItem` returns an
 * `alreadyPresent` outcome instead of silently ignoring the request.
 */

import { z } from 'zod'
import { archiveEvidenceRefSchema } from './schemas'
import { type ArchiveEvidenceRef } from './types'

/** Pinned contract version for collection serialization / migration. */
export const COLLECTION_SCHEMA_VERSION = 1 as const

/** Bounds — cheap defensive caps for browse-list projections. */
export const COLLECTION_NAME_MAX_LEN = 200 as const
export const COLLECTION_DESCRIPTION_MAX_LEN = 2000 as const
export const COLLECTION_MANUAL_NOTE_MAX_LEN = 4000 as const
export const COLLECTION_MAX_ITEMS = 500 as const
export const COLLECTION_MAX_PER_INSTALL = 200 as const

/** Persisted collection root. */
export interface ArchiveCollection {
  id: string
  schemaVersion: typeof COLLECTION_SCHEMA_VERSION
  name: string
  description: string | null
  createdAt: string
  updatedAt: string
  /** Item count materialised on the row for cheap browse projection. */
  itemCount: number
}

/** Persisted collection item. */
export interface ArchiveCollectionItem {
  id: string
  collectionId: string
  ref: ArchiveEvidenceRef
  /**
   * Optional manual note written by the operator. Free text — never confused
   * with source evidence because it is stored on the item, not on the ref.
   */
  manualNote: string | null
  /**
   * Deterministic order key. Small integer, monotonically increasing per add;
   * gaps are allowed so reorder/insertion is a single write.
   */
  sortOrder: number
  addedAt: string
  updatedAt: string
}

/** Add-item result: honest about duplicates + upserts. */
export type AddCollectionItemOutcome =
  | { status: 'added'; item: ArchiveCollectionItem }
  | { status: 'already_present'; item: ArchiveCollectionItem }

/** Add-item input. */
export interface AddCollectionItemInput {
  collectionId: string
  ref: ArchiveEvidenceRef
  manualNote?: string | null
}

/** Update-item input (partial). */
export interface UpdateCollectionItemInput {
  itemId: string
  manualNote?: string | null
  sortOrder?: number
}

/** Reorder input — supplies the full desired order for the collection. */
export interface ReorderCollectionInput {
  collectionId: string
  itemIds: readonly string[]
}

/** Create/update inputs. */
export interface CreateCollectionInput {
  name: string
  description?: string | null
}

export interface UpdateCollectionInput {
  id: string
  name?: string
  description?: string | null
}

/* ------------------------------------------------------------------------- */
/* Deterministic ref equality                                                  */
/* ------------------------------------------------------------------------- */

/**
 * Two evidence refs are "the same" when their kind + id + version + analysisRunId
 * agree. dataLevel is descriptive and does not participate in equality.
 */
export function archiveEvidenceRefEquals(a: ArchiveEvidenceRef, b: ArchiveEvidenceRef): boolean {
  return (
    a.kind === b.kind &&
    a.id === b.id &&
    (a.version ?? null) === (b.version ?? null) &&
    (a.analysisRunId ?? null) === (b.analysisRunId ?? null)
  )
}

/**
 * Stable identity key for a ref inside a collection — used for dedupe and
 * lookup. Falsy fields are elided from the key so refs without a
 * version/analysisRun still hash consistently.
 */
export function archiveEvidenceRefIdentity(ref: ArchiveEvidenceRef): string {
  const version = ref.version ?? ''
  const analysis = ref.analysisRunId ?? ''
  return `${ref.kind}|${ref.id}|${version}|${analysis}`
}

/* ------------------------------------------------------------------------- */
/* Zod schemas                                                                */
/* ------------------------------------------------------------------------- */

export const createCollectionInputSchema = z
  .object({
    name: z.string().min(1).max(COLLECTION_NAME_MAX_LEN),
    description: z.string().max(COLLECTION_DESCRIPTION_MAX_LEN).nullable().optional()
  })
  .strict()

export const updateCollectionInputSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(COLLECTION_NAME_MAX_LEN).optional(),
    description: z.string().max(COLLECTION_DESCRIPTION_MAX_LEN).nullable().optional()
  })
  .strict()

export const addCollectionItemInputSchema = z
  .object({
    collectionId: z.string().min(1).max(128),
    ref: archiveEvidenceRefSchema,
    manualNote: z.string().max(COLLECTION_MANUAL_NOTE_MAX_LEN).nullable().optional()
  })
  .strict()

export const updateCollectionItemInputSchema = z
  .object({
    itemId: z.string().min(1).max(128),
    manualNote: z.string().max(COLLECTION_MANUAL_NOTE_MAX_LEN).nullable().optional(),
    sortOrder: z.number().int().nonnegative().optional()
  })
  .strict()

export const reorderCollectionInputSchema = z
  .object({
    collectionId: z.string().min(1).max(128),
    itemIds: z.array(z.string().min(1).max(128)).max(COLLECTION_MAX_ITEMS)
  })
  .strict()
