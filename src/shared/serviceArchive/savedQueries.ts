/**
 * Saved archive queries (VRS-272).
 *
 * A saved query captures the typed archive search inputs a researcher will
 * want to reopen — text plus structured filters, both validated by the
 * existing VRS-270 Zod schemas. The persisted payload records its OWN
 * `schemaVersion` so future filter changes can migrate deterministically
 * without piggy-backing on ARCHIVE_CONTRACT_VERSION.
 *
 * Reopen is a total function: it returns either a well-typed
 * `ArchiveSearchQueryInputs` or an explicit incompatible-version error. It
 * never silently truncates or invents filters.
 */

import { z } from 'zod'
import {
  archiveSearchFiltersSchema,
  archiveSearchQuerySignature,
  ARCHIVE_SEARCH_MAX_QUERY_LEN,
  type ArchiveSearchFilters
} from './archiveSearch'

/** Pinned contract version for saved query serialization / migration. */
export const SAVED_QUERY_SCHEMA_VERSION = 1 as const

/** Maximum name length for a saved query (also enforced by IPC). */
export const SAVED_QUERY_NAME_MAX_LEN = 200 as const

/** Maximum number of saved queries per install. Keeps browse lists bounded. */
export const SAVED_QUERY_MAX_PER_INSTALL = 200 as const

/**
 * Portable search inputs captured on a saved query. Mirrors the
 * VRS-270 `ArchiveSearchQuery` surface but only the reopen-relevant fields —
 * cursor / limit / debug / surface are session-only.
 */
export interface ArchiveSearchQueryInputs {
  text: string
  filters: ArchiveSearchFilters
}

/** Persisted saved-query record. */
export interface SavedArchiveQuery {
  id: string
  schemaVersion: typeof SAVED_QUERY_SCHEMA_VERSION
  name: string
  text: string
  filters: ArchiveSearchFilters
  createdAt: string
  updatedAt: string
}

/** Input shape accepted by CRUD (schemaVersion is stamped by the store). */
export interface SaveArchiveQueryInput {
  name: string
  text: string
  filters: ArchiveSearchFilters
}

export interface UpdateArchiveQueryInput {
  id: string
  name?: string
  text?: string
  filters?: ArchiveSearchFilters
}

/** Zod schema for the persisted payload envelope (schemaVersion + inputs). */
export const savedArchiveQueryPayloadSchema = z
  .object({
    schemaVersion: z.literal(SAVED_QUERY_SCHEMA_VERSION),
    name: z.string().min(1).max(SAVED_QUERY_NAME_MAX_LEN),
    text: z.string().max(ARCHIVE_SEARCH_MAX_QUERY_LEN),
    filters: archiveSearchFiltersSchema
  })
  .strict()

export const saveArchiveQueryInputSchema = z
  .object({
    name: z.string().min(1).max(SAVED_QUERY_NAME_MAX_LEN),
    text: z.string().max(ARCHIVE_SEARCH_MAX_QUERY_LEN),
    filters: archiveSearchFiltersSchema
  })
  .strict()

export const updateArchiveQueryInputSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(SAVED_QUERY_NAME_MAX_LEN).optional(),
    text: z.string().max(ARCHIVE_SEARCH_MAX_QUERY_LEN).optional(),
    filters: archiveSearchFiltersSchema.optional()
  })
  .strict()

/** Result of reopening a persisted saved query payload. */
export type SavedArchiveQueryReopenResult =
  | { ok: true; value: ArchiveSearchQueryInputs }
  | {
      ok: false
      code: 'incompatible_version' | 'invalid_shape'
      message: string
      /** The raw persisted schemaVersion when it could be read. */
      schemaVersion?: unknown
    }

/**
 * Parse a persisted saved-query payload (excluding id/timestamps) into typed
 * inputs. Wrong schema versions and shape errors are reported explicitly rather
 * than throwing so callers can surface an honest "incompatible" state instead
 * of silently dropping filters.
 */
export function reopenSavedArchiveQueryPayload(raw: unknown): SavedArchiveQueryReopenResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, code: 'invalid_shape', message: 'Saved query payload must be an object.' }
  }
  const record = raw as Record<string, unknown>
  if (record.schemaVersion !== SAVED_QUERY_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'incompatible_version',
      message: `Saved query schemaVersion ${String(
        record.schemaVersion
      )} is not supported (expected ${SAVED_QUERY_SCHEMA_VERSION}).`,
      schemaVersion: record.schemaVersion
    }
  }
  const parsed = savedArchiveQueryPayloadSchema.safeParse(record)
  if (!parsed.success) {
    return {
      ok: false,
      code: 'invalid_shape',
      message:
        parsed.error.issues.map((issue) => issue.message).join('; ') ||
        'Saved query payload shape is invalid.'
    }
  }
  return {
    ok: true,
    value: { text: parsed.data.text, filters: parsed.data.filters }
  }
}

/** True when two saved-query inputs describe the exact same search. */
export function savedArchiveQueriesEqual(
  a: ArchiveSearchQueryInputs,
  b: ArchiveSearchQueryInputs
): boolean {
  return (
    a.text === b.text &&
    archiveSearchQuerySignature({ text: a.text, filters: a.filters }) ===
      archiveSearchQuerySignature({ text: b.text, filters: b.filters })
  )
}
