/**
 * VRS-272 — collection export builders (reference-only vs self-contained).
 *
 * The manifest builder is a pure shared function; these tests exercise it
 * directly with hand-built resolutions so the invariants (missing markers,
 * scope recording, JSON determinism) are covered without booting the DB.
 */

import {
  ARCHIVE_CONTRACT_VERSION,
  COLLECTION_SCHEMA_VERSION,
  EXPORT_MANIFEST_SCHEMA_VERSION,
  SAVED_QUERY_SCHEMA_VERSION,
  buildCollectionExportManifest,
  renderCollectionExportJson,
  renderCollectionExportMarkdown,
  type ArchiveCollection,
  type ArchiveCollectionItem,
  type ExportServiceMetadata
} from '../../../src/shared/serviceArchive'

function makeCollection(overrides?: Partial<ArchiveCollection>): ArchiveCollection {
  return {
    id: 'col-1',
    schemaVersion: COLLECTION_SCHEMA_VERSION,
    name: 'Weekly research',
    description: 'Curated evidence for Sunday planning.',
    itemCount: 2,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-02T00:00:00.000Z',
    ...overrides
  }
}

function makeItem(overrides: Partial<ArchiveCollectionItem>): ArchiveCollectionItem {
  return {
    id: 'item-1',
    collectionId: 'col-1',
    ref: { kind: 'transcript_segment', id: 'seg-1' },
    manualNote: null,
    sortOrder: 10,
    addedAt: '2026-02-02T00:00:00.000Z',
    updatedAt: '2026-02-02T00:00:00.000Z',
    ...overrides
  }
}

function svcMeta(overrides?: Partial<ExportServiceMetadata>): ExportServiceMetadata {
  return {
    serviceRunId: 'run-1',
    title: 'Sunday Morning',
    startedAt: '2026-02-01T10:00:00.000Z',
    endedAt: '2026-02-01T11:30:00.000Z',
    lifecycleState: 'FINALIZED',
    deletionGeneration: 0,
    sourceHashes: { transcript: 'hash-abc' },
    ...overrides
  }
}

describe('buildCollectionExportManifest (VRS-272)', () => {
  it('produces a reference-only manifest with no resolvedText for any item', () => {
    const collection = makeCollection()
    const items = [
      makeItem({ id: 'a', sortOrder: 10 }),
      makeItem({
        id: 'b',
        sortOrder: 20,
        manualNote: 'follow up',
        ref: { kind: 'note_version', id: 'note-1', version: 1 }
      })
    ]
    const resolutions = new Map<string, { service: ExportServiceMetadata | null }>([
      ['a', { service: svcMeta() }],
      ['b', { service: svcMeta({ title: 'Wednesday PM' }) }]
    ])
    const manifest = buildCollectionExportManifest({
      collection,
      items,
      resolutions,
      scope: 'reference_only',
      exportedAt: '2026-02-03T00:00:00.000Z'
    })
    expect(manifest.scope).toBe('reference_only')
    expect(manifest.missingRefCount).toBe(0)
    expect(manifest.items).toHaveLength(2)
    for (const item of manifest.items) {
      expect(item).not.toHaveProperty('resolvedText')
      expect(item.citation).toContain(`${item.ref.kind}:${item.ref.id}`)
    }
    expect(manifest.schemaVersion).toBe(EXPORT_MANIFEST_SCHEMA_VERSION)
    expect(manifest.archiveContractVersion).toBe(ARCHIVE_CONTRACT_VERSION)
    expect(manifest.collectionSchemaVersion).toBe(COLLECTION_SCHEMA_VERSION)
    expect(manifest.savedQuerySchemaVersion).toBe(SAVED_QUERY_SCHEMA_VERSION)
    expect(manifest.invariants).toEqual({
      localOnly: true,
      requiresAccount: false,
      requiresNetwork: false,
      reportsAppLevelEncryption: false
    })
  })

  it('records self-contained scope and only carries resolvedText when opted in', () => {
    const items = [
      makeItem({ id: 'seg', ref: { kind: 'transcript_segment', id: 'seg-1' } }),
      makeItem({ id: 'note', ref: { kind: 'note_version', id: 'note-1' } })
    ]
    const resolutions = new Map([
      ['seg', { service: svcMeta(), resolvedText: 'And behold, the LORD said…' }],
      // Explicit null resolvedText represents a mayExport = false redaction.
      ['note', { service: svcMeta(), resolvedText: null }]
    ])
    const manifest = buildCollectionExportManifest({
      collection: makeCollection(),
      items,
      resolutions,
      scope: 'self_contained',
      exportedAt: '2026-02-03T00:00:00.000Z'
    })
    expect(manifest.scope).toBe('self_contained')
    expect(manifest.items[0]!.resolvedText).toBe('And behold, the LORD said…')
    expect(manifest.items[1]!.resolvedText).toBeNull()
  })

  it('surfaces missing/deleted refs as explicit markers', () => {
    const items = [
      makeItem({ id: 'ok', ref: { kind: 'transcript_segment', id: 'seg-1' } }),
      makeItem({ id: 'gone', ref: { kind: 'note_version', id: 'note-2' } }),
      makeItem({ id: 'orphan', ref: { kind: 'note_version', id: 'note-3' } })
    ]
    const resolutions = new Map([
      ['ok', { service: svcMeta() }],
      ['gone', { service: svcMeta(), missingReason: 'evidence_deleted' as const }],
      ['orphan', { service: null, missingReason: 'archive_missing' as const }]
    ])
    const manifest = buildCollectionExportManifest({
      collection: makeCollection({ itemCount: 3 }),
      items,
      resolutions,
      scope: 'reference_only',
      exportedAt: '2026-02-03T00:00:00.000Z'
    })
    expect(manifest.missingRefCount).toBe(2)
    expect(manifest.items[1]!.missingReason).toBe('evidence_deleted')
    expect(manifest.items[2]!.missingReason).toBe('archive_missing')
    expect(manifest.items[2]!.service).toBeNull()
  })

  it('attaches saved-query context when supplied', () => {
    const manifest = buildCollectionExportManifest({
      collection: makeCollection({ itemCount: 0 }),
      items: [],
      resolutions: new Map(),
      scope: 'reference_only',
      exportedAt: '2026-02-03T00:00:00.000Z',
      savedQuery: {
        id: 'q-1',
        name: 'Sunday research',
        text: 'grace',
        filters: { sourceKeys: ['transcript'] }
      }
    })
    expect(manifest.savedQuery?.name).toBe('Sunday research')
    expect(manifest.savedQuery?.filters.sourceKeys).toEqual(['transcript'])
  })
})

describe('renderCollectionExportJson (VRS-272)', () => {
  it('is deterministic across runs for the same input', () => {
    const manifest = buildCollectionExportManifest({
      collection: makeCollection(),
      items: [makeItem({ id: 'a' }), makeItem({ id: 'b', sortOrder: 20 })],
      resolutions: new Map([
        ['a', { service: svcMeta() }],
        ['b', { service: svcMeta() }]
      ]),
      scope: 'reference_only',
      exportedAt: '2026-02-03T00:00:00.000Z'
    })
    const json1 = renderCollectionExportJson(manifest)
    const json2 = renderCollectionExportJson(manifest)
    expect(json1).toBe(json2)
    expect(json1.trim().startsWith('{')).toBe(true)
  })
})

describe('renderCollectionExportMarkdown (VRS-272)', () => {
  it('marks scope, invariants, and missing refs distinctly', () => {
    const items = [
      makeItem({
        id: 'a',
        manualNote: 'preach this line',
        ref: { kind: 'transcript_segment', id: 'seg-1' }
      }),
      makeItem({ id: 'b', ref: { kind: 'note_version', id: 'note-1' } })
    ]
    const resolutions = new Map([
      ['a', { service: svcMeta() }],
      ['b', { service: svcMeta(), missingReason: 'evidence_deleted' as const }]
    ])
    const manifest = buildCollectionExportManifest({
      collection: makeCollection(),
      items,
      resolutions,
      scope: 'reference_only',
      exportedAt: '2026-02-03T00:00:00.000Z'
    })
    const md = renderCollectionExportMarkdown(manifest)
    expect(md).toMatch(/Scope: \*\*Reference-only\*\*/)
    expect(md).toMatch(/Missing refs: 1/)
    expect(md).toMatch(/Manual note:\*\* preach this line/)
    expect(md).toMatch(/Missing: referenced evidence was deleted/i)
    expect(md).toMatch(/never uploaded automatically/i)
  })

  it('includes source text only in self-contained scope', () => {
    const items = [makeItem({ id: 'a', ref: { kind: 'transcript_segment', id: 'seg-1' } })]
    const refMd = renderCollectionExportMarkdown(
      buildCollectionExportManifest({
        collection: makeCollection(),
        items,
        resolutions: new Map([['a', { service: svcMeta(), resolvedText: 'the text' }]]),
        scope: 'reference_only',
        exportedAt: '2026-02-03T00:00:00.000Z'
      })
    )
    expect(refMd).not.toMatch(/Source text/)
    const selfMd = renderCollectionExportMarkdown(
      buildCollectionExportManifest({
        collection: makeCollection(),
        items,
        resolutions: new Map([['a', { service: svcMeta(), resolvedText: 'the text' }]]),
        scope: 'self_contained',
        exportedAt: '2026-02-03T00:00:00.000Z'
      })
    )
    expect(selfMd).toMatch(/Scope: \*\*Self-contained\*\*/)
    expect(selfMd).toMatch(/Source text/)
    expect(selfMd).toMatch(/the text/)
  })
})
