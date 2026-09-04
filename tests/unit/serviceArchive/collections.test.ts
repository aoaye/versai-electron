/**
 * VRS-272 — saved queries + collections repository behaviour.
 */

import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import {
  addArchiveCollectionItem,
  ArchiveCollectionsError,
  createArchiveCollection,
  createSavedArchiveQuery,
  deleteSavedArchiveQuery,
  listArchiveCollectionItems,
  listArchiveCollections,
  listSavedArchiveQueries,
  removeArchiveCollectionItem,
  reopenSavedArchiveQuery,
  reorderArchiveCollection,
  updateArchiveCollectionItem,
  updateSavedArchiveQuery
} from '../../../src/db/repositories/archiveCollectionsRepository'
import {
  archiveEvidenceRefIdentity,
  SAVED_QUERY_SCHEMA_VERSION,
  type ArchiveEvidenceRef
} from '../../../src/shared/serviceArchive'

const REF_TRANSCRIPT: ArchiveEvidenceRef = {
  kind: 'transcript_segment',
  id: 'seg-1'
}
const REF_NOTE: ArchiveEvidenceRef = {
  kind: 'note_version',
  id: 'note-1',
  version: 1,
  analysisRunId: 'ar-1'
}
const REF_TOPIC: ArchiveEvidenceRef = {
  kind: 'topic_detection_version',
  id: 'topic-1',
  version: 2
}

describe('archive collections repository (VRS-272)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('creates, lists, updates, and reopens saved queries with stamped schema version', () => {
    const query = createSavedArchiveQuery({
      name: 'Weekly research',
      text: 'grace',
      filters: { sourceKeys: ['transcript'] }
    })
    expect(query.schemaVersion).toBe(SAVED_QUERY_SCHEMA_VERSION)
    expect(query.name).toBe('Weekly research')

    const list = listSavedArchiveQueries()
    expect(list).toHaveLength(1)
    expect(list[0]!.id).toBe(query.id)

    const updated = updateSavedArchiveQuery({
      id: query.id,
      text: 'peace',
      filters: { sourceKeys: ['notes'] }
    })
    expect(updated.text).toBe('peace')
    expect(updated.filters.sourceKeys).toEqual(['notes'])

    const reopen = reopenSavedArchiveQuery(query.id)
    expect(reopen.ok).toBe(true)
    if (!reopen.ok) throw new Error('expected ok reopen')
    expect(reopen.value.text).toBe('peace')
    expect(reopen.value.filters.sourceKeys).toEqual(['notes'])
    expect(reopen.savedQueryId).toBe(query.id)
  })

  it('rejects duplicate saved query names and unnamed queries', () => {
    createSavedArchiveQuery({ name: 'alpha', text: '', filters: {} })
    expect(() => createSavedArchiveQuery({ name: 'alpha', text: '', filters: {} })).toThrow(
      ArchiveCollectionsError
    )
    expect(() => createSavedArchiveQuery({ name: '   ', text: '', filters: {} })).toThrow(
      ArchiveCollectionsError
    )
  })

  it('deletes saved queries and returns false for unknown ids', () => {
    const q = createSavedArchiveQuery({ name: 'to-remove', text: '', filters: {} })
    expect(deleteSavedArchiveQuery(q.id)).toBe(true)
    expect(deleteSavedArchiveQuery(q.id)).toBe(false)
    expect(listSavedArchiveQueries()).toEqual([])
  })

  it('creates collections, preserves item order, and enforces duplicate policy', () => {
    const collection = createArchiveCollection({ name: 'Sunday research' })
    expect(collection.itemCount).toBe(0)

    const first = addArchiveCollectionItem({
      collectionId: collection.id,
      ref: REF_TRANSCRIPT
    })
    expect(first.status).toBe('added')

    const dup = addArchiveCollectionItem({
      collectionId: collection.id,
      ref: REF_TRANSCRIPT
    })
    expect(dup.status).toBe('already_present')
    expect(dup.item.id).toBe(first.item.id)

    const second = addArchiveCollectionItem({
      collectionId: collection.id,
      ref: REF_NOTE
    })
    expect(second.status).toBe('added')
    expect(second.item.sortOrder).toBeGreaterThan(first.item.sortOrder)

    const items = listArchiveCollectionItems(collection.id)
    expect(items.map((item) => item.ref.id)).toEqual(['seg-1', 'note-1'])
    expect(listArchiveCollections()[0]!.itemCount).toBe(2)
  })

  it('reorderArchiveCollection applies the requested order deterministically', () => {
    const collection = createArchiveCollection({ name: 'Reorder me' })
    addArchiveCollectionItem({ collectionId: collection.id, ref: REF_TRANSCRIPT })
    addArchiveCollectionItem({ collectionId: collection.id, ref: REF_NOTE })
    const third = addArchiveCollectionItem({ collectionId: collection.id, ref: REF_TOPIC })

    const items = listArchiveCollectionItems(collection.id)
    const reordered = reorderArchiveCollection({
      collectionId: collection.id,
      itemIds: [third.item.id, items[0]!.id, items[1]!.id]
    })
    expect(reordered.map((item) => item.ref.id)).toEqual(['topic-1', 'seg-1', 'note-1'])
    const reloaded = listArchiveCollectionItems(collection.id)
    expect(reloaded.map((item) => item.ref.id)).toEqual(['topic-1', 'seg-1', 'note-1'])
  })

  it('updateArchiveCollectionItem sets manual notes without clobbering the ref', () => {
    const collection = createArchiveCollection({ name: 'Notes' })
    const outcome = addArchiveCollectionItem({
      collectionId: collection.id,
      ref: REF_TRANSCRIPT
    })
    const updated = updateArchiveCollectionItem({
      itemId: outcome.item.id,
      manualNote: 'follow up on Rom 5'
    })
    expect(updated.manualNote).toBe('follow up on Rom 5')
    expect(archiveEvidenceRefIdentity(updated.ref)).toBe(archiveEvidenceRefIdentity(REF_TRANSCRIPT))
  })

  it('removeArchiveCollectionItem updates the collection item count', () => {
    const collection = createArchiveCollection({ name: 'Removals' })
    const outcome = addArchiveCollectionItem({
      collectionId: collection.id,
      ref: REF_TRANSCRIPT
    })
    expect(removeArchiveCollectionItem(outcome.item.id)).toBe(true)
    expect(removeArchiveCollectionItem(outcome.item.id)).toBe(false)
    expect(listArchiveCollections()[0]!.itemCount).toBe(0)
  })
})
