/**
 * Saved queries + evidence collections repository (VRS-272).
 *
 * CRUD for `archive_saved_queries`, `archive_collections`, and
 * `archive_collection_items`. All reads are deterministic (order by sortOrder
 * then addedAt then id). Dedupe is enforced by a unique index on
 * (collection_id, ref_identity); repository translates conflicts into an
 * `already_present` outcome so callers never silently ignore user intent.
 */

import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { getDb } from '../db'
import { archiveCollectionItems, archiveCollections, archiveSavedQueries } from '../schema'
import {
  archiveEvidenceRefIdentity,
  COLLECTION_SCHEMA_VERSION,
  SAVED_QUERY_SCHEMA_VERSION,
  reopenSavedArchiveQueryPayload,
  type AddCollectionItemInput,
  type AddCollectionItemOutcome,
  type ArchiveCollection,
  type ArchiveCollectionItem,
  type ArchiveEvidenceRef,
  type ArchiveSearchFilters,
  type CreateCollectionInput,
  type SavedArchiveQuery,
  type SavedArchiveQueryReopenResult,
  type SaveArchiveQueryInput,
  type UpdateArchiveQueryInput,
  type UpdateCollectionInput,
  type UpdateCollectionItemInput,
  type ReorderCollectionInput
} from '../../shared/serviceArchive'

export class ArchiveCollectionsError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'ArchiveCollectionsError'
    this.code = code
  }
}

/* ------------------------------------------------------------------------- */
/* Saved queries                                                              */
/* ------------------------------------------------------------------------- */

function mapSavedQuery(row: typeof archiveSavedQueries.$inferSelect): SavedArchiveQuery {
  const filters = safeParseFilters(row.filtersJson)
  return {
    id: row.id,
    schemaVersion: SAVED_QUERY_SCHEMA_VERSION,
    name: row.name,
    text: row.text,
    filters,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function safeParseFilters(json: string): ArchiveSearchFilters {
  try {
    const parsed = JSON.parse(json) as ArchiveSearchFilters
    if (parsed && typeof parsed === 'object') return parsed
  } catch {
    /* fall through */
  }
  return {}
}

export function listSavedArchiveQueries(): SavedArchiveQuery[] {
  const db = getDb()
  const rows = db
    .select()
    .from(archiveSavedQueries)
    .orderBy(desc(archiveSavedQueries.updatedAt), asc(archiveSavedQueries.id))
    .all()
  return rows.map(mapSavedQuery)
}

export function getSavedArchiveQuery(id: string): SavedArchiveQuery | null {
  const db = getDb()
  const row = db.select().from(archiveSavedQueries).where(eq(archiveSavedQueries.id, id)).get()
  return row ? mapSavedQuery(row) : null
}

export function createSavedArchiveQuery(input: SaveArchiveQueryInput): SavedArchiveQuery {
  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  const trimmedName = input.name.trim()
  if (trimmedName.length === 0) {
    throw new ArchiveCollectionsError('invalid_name', 'Saved query name must not be empty.')
  }
  const existing = db
    .select({ id: archiveSavedQueries.id })
    .from(archiveSavedQueries)
    .where(eq(archiveSavedQueries.name, trimmedName))
    .get()
  if (existing) {
    throw new ArchiveCollectionsError(
      'duplicate_name',
      `A saved query named "${trimmedName}" already exists.`
    )
  }
  db.insert(archiveSavedQueries)
    .values({
      id,
      schemaVersion: SAVED_QUERY_SCHEMA_VERSION,
      name: trimmedName,
      text: input.text,
      filtersJson: JSON.stringify(input.filters),
      createdAt: now,
      updatedAt: now
    })
    .run()
  return {
    id,
    schemaVersion: SAVED_QUERY_SCHEMA_VERSION,
    name: trimmedName,
    text: input.text,
    filters: input.filters,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  }
}

export function updateSavedArchiveQuery(input: UpdateArchiveQueryInput): SavedArchiveQuery {
  const db = getDb()
  const existing = db
    .select()
    .from(archiveSavedQueries)
    .where(eq(archiveSavedQueries.id, input.id))
    .get()
  if (!existing) {
    throw new ArchiveCollectionsError('not_found', 'Saved query not found.')
  }
  const now = new Date()
  const nextName = input.name?.trim() ?? existing.name
  if (nextName.length === 0) {
    throw new ArchiveCollectionsError('invalid_name', 'Saved query name must not be empty.')
  }
  if (nextName !== existing.name) {
    const clash = db
      .select({ id: archiveSavedQueries.id })
      .from(archiveSavedQueries)
      .where(eq(archiveSavedQueries.name, nextName))
      .get()
    if (clash) {
      throw new ArchiveCollectionsError(
        'duplicate_name',
        `A saved query named "${nextName}" already exists.`
      )
    }
  }
  const nextText = input.text ?? existing.text
  const nextFilters = input.filters ?? safeParseFilters(existing.filtersJson)
  db.update(archiveSavedQueries)
    .set({
      name: nextName,
      text: nextText,
      filtersJson: JSON.stringify(nextFilters),
      updatedAt: now
    })
    .where(eq(archiveSavedQueries.id, input.id))
    .run()
  return {
    id: input.id,
    schemaVersion: SAVED_QUERY_SCHEMA_VERSION,
    name: nextName,
    text: nextText,
    filters: nextFilters,
    createdAt: existing.createdAt.toISOString(),
    updatedAt: now.toISOString()
  }
}

export function deleteSavedArchiveQuery(id: string): boolean {
  const db = getDb()
  const res = db.delete(archiveSavedQueries).where(eq(archiveSavedQueries.id, id)).run()
  return res.changes > 0
}

/**
 * Reopen a saved query into typed inputs. Uses the shared
 * `reopenSavedArchiveQueryPayload` so incompatible versions are reported to
 * the caller as a structured result rather than silently truncated.
 */
export function reopenSavedArchiveQuery(id: string): SavedArchiveQueryReopenResult & {
  savedQueryId: string
} {
  const record = getSavedArchiveQuery(id)
  if (!record) {
    return {
      ok: false,
      code: 'invalid_shape',
      message: `Saved query ${id} not found.`,
      savedQueryId: id
    }
  }
  const parsed = reopenSavedArchiveQueryPayload({
    schemaVersion: record.schemaVersion,
    name: record.name,
    text: record.text,
    filters: record.filters
  })
  return { ...parsed, savedQueryId: id }
}

/* ------------------------------------------------------------------------- */
/* Collections                                                                */
/* ------------------------------------------------------------------------- */

function mapCollection(row: typeof archiveCollections.$inferSelect): ArchiveCollection {
  return {
    id: row.id,
    schemaVersion: COLLECTION_SCHEMA_VERSION,
    name: row.name,
    description: row.description,
    itemCount: row.itemCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function mapCollectionItem(row: typeof archiveCollectionItems.$inferSelect): ArchiveCollectionItem {
  let ref: ArchiveEvidenceRef
  try {
    ref = JSON.parse(row.refJson) as ArchiveEvidenceRef
  } catch {
    ref = { kind: row.refKind as ArchiveEvidenceRef['kind'], id: row.refId }
  }
  return {
    id: row.id,
    collectionId: row.collectionId,
    ref,
    manualNote: row.manualNote,
    sortOrder: row.sortOrder,
    addedAt: row.addedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

export function listArchiveCollections(): ArchiveCollection[] {
  const db = getDb()
  const rows = db
    .select()
    .from(archiveCollections)
    .orderBy(desc(archiveCollections.updatedAt), asc(archiveCollections.id))
    .all()
  return rows.map(mapCollection)
}

export function getArchiveCollection(id: string): ArchiveCollection | null {
  const db = getDb()
  const row = db.select().from(archiveCollections).where(eq(archiveCollections.id, id)).get()
  return row ? mapCollection(row) : null
}

export function createArchiveCollection(input: CreateCollectionInput): ArchiveCollection {
  const db = getDb()
  const trimmedName = input.name.trim()
  if (trimmedName.length === 0) {
    throw new ArchiveCollectionsError('invalid_name', 'Collection name must not be empty.')
  }
  const clash = db
    .select({ id: archiveCollections.id })
    .from(archiveCollections)
    .where(eq(archiveCollections.name, trimmedName))
    .get()
  if (clash) {
    throw new ArchiveCollectionsError(
      'duplicate_name',
      `A collection named "${trimmedName}" already exists.`
    )
  }
  const now = new Date()
  const id = randomUUID()
  db.insert(archiveCollections)
    .values({
      id,
      schemaVersion: COLLECTION_SCHEMA_VERSION,
      name: trimmedName,
      description: input.description ?? null,
      itemCount: 0,
      createdAt: now,
      updatedAt: now
    })
    .run()
  return {
    id,
    schemaVersion: COLLECTION_SCHEMA_VERSION,
    name: trimmedName,
    description: input.description ?? null,
    itemCount: 0,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  }
}

export function updateArchiveCollection(input: UpdateCollectionInput): ArchiveCollection {
  const db = getDb()
  const existing = db
    .select()
    .from(archiveCollections)
    .where(eq(archiveCollections.id, input.id))
    .get()
  if (!existing) {
    throw new ArchiveCollectionsError('not_found', 'Collection not found.')
  }
  const nextName = input.name?.trim() ?? existing.name
  if (nextName.length === 0) {
    throw new ArchiveCollectionsError('invalid_name', 'Collection name must not be empty.')
  }
  if (nextName !== existing.name) {
    const clash = db
      .select({ id: archiveCollections.id })
      .from(archiveCollections)
      .where(eq(archiveCollections.name, nextName))
      .get()
    if (clash) {
      throw new ArchiveCollectionsError(
        'duplicate_name',
        `A collection named "${nextName}" already exists.`
      )
    }
  }
  const nextDescription = input.description === undefined ? existing.description : input.description
  const now = new Date()
  db.update(archiveCollections)
    .set({ name: nextName, description: nextDescription, updatedAt: now })
    .where(eq(archiveCollections.id, input.id))
    .run()
  return {
    id: existing.id,
    schemaVersion: COLLECTION_SCHEMA_VERSION,
    name: nextName,
    description: nextDescription,
    itemCount: existing.itemCount,
    createdAt: existing.createdAt.toISOString(),
    updatedAt: now.toISOString()
  }
}

export function deleteArchiveCollection(id: string): boolean {
  const db = getDb()
  const res = db.delete(archiveCollections).where(eq(archiveCollections.id, id)).run()
  return res.changes > 0
}

export function listArchiveCollectionItems(collectionId: string): ArchiveCollectionItem[] {
  const db = getDb()
  const rows = db
    .select()
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.collectionId, collectionId))
    .orderBy(
      asc(archiveCollectionItems.sortOrder),
      asc(archiveCollectionItems.addedAt),
      asc(archiveCollectionItems.id)
    )
    .all()
  return rows.map(mapCollectionItem)
}

function refreshCollectionItemCount(collectionId: string): void {
  const db = getDb()
  const rows = db
    .select({ id: archiveCollectionItems.id })
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.collectionId, collectionId))
    .all()
  db.update(archiveCollections)
    .set({ itemCount: rows.length, updatedAt: new Date() })
    .where(eq(archiveCollections.id, collectionId))
    .run()
}

export function addArchiveCollectionItem(input: AddCollectionItemInput): AddCollectionItemOutcome {
  const db = getDb()
  const collection = db
    .select()
    .from(archiveCollections)
    .where(eq(archiveCollections.id, input.collectionId))
    .get()
  if (!collection) {
    throw new ArchiveCollectionsError('not_found', 'Collection not found.')
  }
  const identity = archiveEvidenceRefIdentity(input.ref)
  const existing = db
    .select()
    .from(archiveCollectionItems)
    .where(
      and(
        eq(archiveCollectionItems.collectionId, input.collectionId),
        eq(archiveCollectionItems.refIdentity, identity)
      )
    )
    .get()
  if (existing) {
    return { status: 'already_present', item: mapCollectionItem(existing) }
  }
  // Deterministic sortOrder: append at max(sortOrder) + 10 with gaps for reorder.
  const maxRow = db
    .select({ sortOrder: archiveCollectionItems.sortOrder })
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.collectionId, input.collectionId))
    .orderBy(desc(archiveCollectionItems.sortOrder))
    .limit(1)
    .get()
  const nextSort = (maxRow?.sortOrder ?? 0) + 10
  const now = new Date()
  const id = randomUUID()
  db.insert(archiveCollectionItems)
    .values({
      id,
      collectionId: input.collectionId,
      refKind: input.ref.kind,
      refId: input.ref.id,
      refJson: JSON.stringify(input.ref),
      refIdentity: identity,
      manualNote: input.manualNote ?? null,
      sortOrder: nextSort,
      addedAt: now,
      updatedAt: now
    })
    .run()
  refreshCollectionItemCount(input.collectionId)
  return {
    status: 'added',
    item: {
      id,
      collectionId: input.collectionId,
      ref: input.ref,
      manualNote: input.manualNote ?? null,
      sortOrder: nextSort,
      addedAt: now.toISOString(),
      updatedAt: now.toISOString()
    }
  }
}

export function updateArchiveCollectionItem(
  input: UpdateCollectionItemInput
): ArchiveCollectionItem {
  const db = getDb()
  const existing = db
    .select()
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.id, input.itemId))
    .get()
  if (!existing) {
    throw new ArchiveCollectionsError('not_found', 'Collection item not found.')
  }
  const now = new Date()
  const nextNote = input.manualNote === undefined ? existing.manualNote : input.manualNote
  const nextSort = input.sortOrder ?? existing.sortOrder
  db.update(archiveCollectionItems)
    .set({ manualNote: nextNote, sortOrder: nextSort, updatedAt: now })
    .where(eq(archiveCollectionItems.id, input.itemId))
    .run()
  db.update(archiveCollections)
    .set({ updatedAt: now })
    .where(eq(archiveCollections.id, existing.collectionId))
    .run()
  return mapCollectionItem({
    ...existing,
    manualNote: nextNote,
    sortOrder: nextSort,
    updatedAt: now
  })
}

export function removeArchiveCollectionItem(itemId: string): boolean {
  const db = getDb()
  const existing = db
    .select({ collectionId: archiveCollectionItems.collectionId })
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.id, itemId))
    .get()
  if (!existing) return false
  const res = db.delete(archiveCollectionItems).where(eq(archiveCollectionItems.id, itemId)).run()
  if (res.changes > 0) refreshCollectionItemCount(existing.collectionId)
  return res.changes > 0
}

/**
 * Reorder all items in a collection to the supplied `itemIds` list. Items not
 * present in `itemIds` retain their prior sortOrder (appended after the new
 * order). Missing itemIds are ignored — order is defined by the intersection.
 */
export function reorderArchiveCollection(input: ReorderCollectionInput): ArchiveCollectionItem[] {
  const db = getDb()
  const rows = db
    .select()
    .from(archiveCollectionItems)
    .where(eq(archiveCollectionItems.collectionId, input.collectionId))
    .all()
  if (rows.length === 0) return []
  const byId = new Map(rows.map((row) => [row.id, row]))
  const orderedIds = input.itemIds.filter((id) => byId.has(id))
  const remaining = rows
    .filter((row) => !orderedIds.includes(row.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const finalOrder = [...orderedIds, ...remaining.map((row) => row.id)]
  const now = new Date()
  let sort = 10
  for (const id of finalOrder) {
    db.update(archiveCollectionItems)
      .set({ sortOrder: sort, updatedAt: now })
      .where(eq(archiveCollectionItems.id, id))
      .run()
    sort += 10
  }
  db.update(archiveCollections)
    .set({ updatedAt: now })
    .where(eq(archiveCollections.id, input.collectionId))
    .run()
  return listArchiveCollectionItems(input.collectionId)
}

/**
 * Load a bounded list of items keyed by id. Preserves the persisted order so
 * exports and UI can rely on it.
 */
export function loadArchiveCollectionItemsByIds(
  itemIds: readonly string[]
): ArchiveCollectionItem[] {
  if (itemIds.length === 0) return []
  const db = getDb()
  const rows = db
    .select()
    .from(archiveCollectionItems)
    .where(inArray(archiveCollectionItems.id, [...itemIds]))
    .all()
  return rows.map(mapCollectionItem)
}
