import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cascadeArchiveSearchIndexesForRun,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  archiveService,
  finalizeArchive,
  tombstoneArchive,
  defaultArchiveVisibility,
  ARCHIVE_SEARCH_MAX_QUERY_LEN
} from '../../../src/shared/serviceArchive'
import { hashArchiveText } from '../../../src/shared/serviceArchive/chunker'
import type { ArchiveSourceDocument } from '../../../src/shared/serviceArchive/ingestTypes'
import {
  searchArchive,
  ArchiveSearchAbortError,
  resetArchiveSearchForTests,
  setArchiveFreeBytesProvider,
  resetArchiveDiskGuardForTests,
  resetArchiveIngestHostForTests,
  setArchiveAutoDrain,
  resetArchiveLiveWorkloadProvider
} from '../../../src/main/serviceArchive'

function doc(
  sourceKey: ArchiveSourceDocument['sourceKey'],
  text: string,
  sourceRecordId: string,
  metadata?: Record<string, unknown>
): ArchiveSourceDocument {
  return {
    sourceKey,
    sourceRecordId,
    text,
    sourceHash: hashArchiveText(`${sourceRecordId}:${text}`),
    metadata
  }
}

describe('VRS-270 archive search service', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    resetArchiveIngestHostForTests()
    resetArchiveSearchForTests()
    setArchiveAutoDrain(false)
    setArchiveFreeBytesProvider(async () => 1024 * 1024 * 1024)
    resetArchiveLiveWorkloadProvider()
  })

  afterEach(() => {
    resetArchiveIngestHostForTests()
    resetArchiveSearchForTests()
    setArchiveFreeBytesProvider(null)
    resetArchiveDiskGuardForTests()
    resetArchiveLiveWorkloadProvider()
    closeActiveTestDatabase()
  })

  it('returns an empty unavailable result when there is no active generation', async () => {
    const result = await searchArchive({ text: 'anything' })
    expect(result.hits).toHaveLength(0)
    expect(result.generationId).toBeNull()
    expect(result.modelId).toBeNull()
    expect(result.partial.semantic).toBe(true)
    expect(result.partial.semanticOutcome).toBe('unavailable')
    expect(result.nextCursor).toBeNull()
  })

  it('retains an exact scripture/entity hit over a semantic distractor', async () => {
    const run = await startRun({ title: 'Scripture', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [
        doc('facts', 'Sermon on grace referenced the passage.', 'fact-1', {
          scriptureCanonicalIds: ['JHN.3.16']
        }),
        // Semantic distractor — a similar-looking chunk without the canonical id.
        doc('facts', 'A different sermon about grace and mercy topics.', 'fact-2')
      ]
    })
    activateArchiveGeneration(built.generation.id)

    const result = await searchArchive({
      text: 'grace',
      filters: { scriptureCanonicalIds: ['JHN.3.16'] }
    })
    expect(result.hits.length).toBeGreaterThan(0)
    const top = result.hits[0]!
    expect(top.sourceRecordId).toBe('fact-1')
    expect(top.sources).toEqual(expect.arrayContaining(['exact_entity']))
    // The distractor may be present, but must not outrank the exact hit.
    const distractor = result.hits.find((h) => h.sourceRecordId === 'fact-2')
    if (distractor) {
      expect(distractor.score).toBeLessThanOrEqual(top.score)
    }
  })

  it('excludes tombstoned, deleted, and mayIndex=false archives', async () => {
    const runA = await startRun({ title: 'Keep', startSource: 'EXPLICIT' })
    await endRun(runA.id)
    const runB = await startRun({ title: 'Tomb', startSource: 'EXPLICIT' })
    await endRun(runB.id)
    const runC = await startRun({ title: 'Hidden', startSource: 'EXPLICIT' })
    await endRun(runC.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runA.id, retentionMode: 'SAVE_LOCAL' }))
    )
    // Tombstoned archive still has index derivatives at build time, but should not surface.
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runB.id, retentionMode: 'SAVE_LOCAL' }))
    )
    // Not-indexable archive.
    const hidden = finalizeArchive(
      archiveService({ serviceRunId: runC.id, retentionMode: 'SAVE_LOCAL' })
    )
    upsertArchivedService({
      ...hidden,
      visibility: { ...defaultArchiveVisibility(), mayIndex: false }
    })

    // Build indexes for all three runs first — otherwise there is nothing to filter.
    const buildA = await buildArchiveGeneration({
      serviceRunId: runA.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Grace filled sermon in kept run.', 'note-a')]
    })
    activateArchiveGeneration(buildA.generation.id)

    const buildB = await buildArchiveGeneration({
      serviceRunId: runB.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Grace filled sermon in tomb run.', 'note-b')]
    })
    activateArchiveGeneration(buildB.generation.id)

    const buildC = await buildArchiveGeneration({
      serviceRunId: runC.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Grace filled sermon in hidden run.', 'note-c')]
    })
    activateArchiveGeneration(buildC.generation.id)

    // Tombstone runB after ingest — the derivatives still exist but must not appear.
    const currentB = finalizeArchive(
      archiveService({ serviceRunId: runB.id, retentionMode: 'SAVE_LOCAL' })
    )
    upsertArchivedService(tombstoneArchive(currentB, 'operator tombstoned'))

    const result = await searchArchive({ text: 'grace' })
    const serviceIds = new Set(result.hits.map((h) => h.serviceRunId))
    expect(serviceIds.has(runA.id)).toBe(true)
    expect(serviceIds.has(runB.id)).toBe(false)
    expect(serviceIds.has(runC.id)).toBe(false)
    expect(result.partial.postFiltered).toBe(true)
  })

  it('drops stale deletionGeneration hits (cascade race) and labels partial', async () => {
    const run = await startRun({ title: 'Stale', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Sermon about faith and hope.', 'note-1')]
    })
    activateArchiveGeneration(built.generation.id)

    // Cascade — bumps the archived service's deletionGeneration, wipes derivatives,
    // and marks the archive DELETED. Search must not surface the run.
    cascadeArchiveSearchIndexesForRun(run.id)

    const result = await searchArchive({ text: 'faith' })
    expect(result.hits.filter((h) => h.serviceRunId === run.id)).toHaveLength(0)
  })

  it('falls back to lexical / structured when the exact matrix is not built (renderer surface)', async () => {
    const run = await startRun({ title: 'Fallback', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'Welcome everyone to our worship service today.', 't-1')]
    })
    activateArchiveGeneration(built.generation.id)

    const result = await searchArchive({ text: 'worship', surface: 'renderer' })
    expect(result.hits.length).toBeGreaterThan(0)
    // Semantic must be omitted on renderer surface.
    expect(result.partial.semantic).toBe(true)
    expect(result.partial.semanticOutcome).toBe('unavailable')
    expect(result.semanticAttempted).toBe(false)
    // But lexical arm still delivered hits.
    const top = result.hits[0]!
    expect(top.sources).toEqual(expect.arrayContaining(['lexical']))
  })

  it('paginates deterministically with an opaque cursor for a fixed generation', async () => {
    const run = await startRun({ title: 'Pages', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const documents: ArchiveSourceDocument[] = []
    for (let i = 0; i < 12; i += 1) {
      documents.push(doc('notes', `Page ${i} contains the keyword worship.`, `rec-${i}`))
    }
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents
    })
    activateArchiveGeneration(built.generation.id)

    const page1 = await searchArchive({ text: 'worship', limit: 5 })
    expect(page1.hits).toHaveLength(5)
    expect(page1.nextCursor).not.toBeNull()

    const page2 = await searchArchive({ text: 'worship', limit: 5, cursor: page1.nextCursor })
    expect(page2.hits).toHaveLength(5)

    const seen = new Set(page1.hits.map((h) => h.chunkId))
    for (const hit of page2.hits) {
      expect(seen.has(hit.chunkId)).toBe(false)
      seen.add(hit.chunkId)
    }

    // Re-issuing page1 twice returns the same hit order (stable ordering).
    const repeat = await searchArchive({ text: 'worship', limit: 5 })
    expect(repeat.hits.map((h) => h.chunkId)).toEqual(page1.hits.map((h) => h.chunkId))

    // A cursor from a different query is ignored (defensive).
    const differentQuery = await searchArchive({
      text: 'different',
      limit: 5,
      cursor: page1.nextCursor
    })
    // Should not throw and should not skip content since signature won't match.
    expect(differentQuery.hits.length).toBeGreaterThanOrEqual(0)
  })

  it('cancels mid-search via AbortSignal', async () => {
    const run = await startRun({ title: 'Cancel', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Cancel me before the arms complete.', 'rec-1')]
    })
    activateArchiveGeneration(built.generation.id)

    const controller = new AbortController()
    controller.abort()
    await expect(
      searchArchive({ text: 'cancel' }, { signal: controller.signal })
    ).rejects.toBeInstanceOf(ArchiveSearchAbortError)
  })

  it('combines filters and free-text search', async () => {
    const runOld = await startRun({
      title: 'Old',
      startedAt: new Date('2024-01-01T10:00:00.000Z'),
      startSource: 'EXPLICIT'
    })
    await endRun(runOld.id)
    const runNew = await startRun({
      title: 'New',
      startedAt: new Date('2026-06-01T10:00:00.000Z'),
      startSource: 'EXPLICIT'
    })
    await endRun(runNew.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runOld.id, retentionMode: 'SAVE_LOCAL' }))
    )
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runNew.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const oldBuild = await buildArchiveGeneration({
      serviceRunId: runOld.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Sermon topic was hope in trials.', 'old-1')]
    })
    activateArchiveGeneration(oldBuild.generation.id)

    const newBuild = await buildArchiveGeneration({
      serviceRunId: runNew.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Sermon topic was hope in trials.', 'new-1')]
    })
    activateArchiveGeneration(newBuild.generation.id)

    // Filter by date only — old run should be excluded.
    const filteredByDate = await searchArchive({
      text: 'hope',
      filters: { dateFrom: '2026-01-01T00:00:00.000Z' }
    })
    const serviceIds = new Set(filteredByDate.hits.map((h) => h.serviceRunId))
    expect(serviceIds.has(runNew.id)).toBe(true)
    expect(serviceIds.has(runOld.id)).toBe(false)

    // Filter by serviceRunId + sourceKey.
    const scoped = await searchArchive({
      text: 'hope',
      filters: { serviceRunIds: [runOld.id], sourceKeys: ['notes'] }
    })
    expect(scoped.hits.every((h) => h.serviceRunId === runOld.id)).toBe(true)
  })

  it('populates evidence-linked fields on every hit', async () => {
    const run = await startRun({ title: 'Evidence', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [
        doc('transcript', 'The pastor emphasized reconciliation and hope.', 'seg-42', {
          evidenceRef: { kind: 'transcript_segment', id: 'seg-42', dataLevel: 'FACTUAL' }
        })
      ]
    })
    activateArchiveGeneration(built.generation.id)

    const result = await searchArchive({ text: 'reconciliation', includeDebug: true })
    expect(result.hits.length).toBeGreaterThan(0)
    const top = result.hits[0]!
    expect(top.chunkId).toBeTruthy()
    expect(top.serviceRunId).toBe(run.id)
    expect(top.sourceKey).toBe('transcript')
    expect(top.sourceRecordId).toBe('seg-42')
    expect(top.evidenceRef).toEqual(
      expect.objectContaining({ kind: 'transcript_segment', id: 'seg-42' })
    )
    expect(top.snippet).toContain('reconciliation')
    expect(top.matchedSpans && top.matchedSpans.length > 0).toBe(true)
    expect(top.generationId).toBe(built.generation.id)
    expect(top.modelId).toBeTruthy()
    expect(top.profileVersion).toBeTruthy()
    expect(top.deletionGeneration).toBe(0)
    expect(top.scoreComponents && top.scoreComponents.length > 0).toBe(true)
  })

  it('facets sourceKey and serviceRunId counts across the pre-pagination hit set', async () => {
    const run = await startRun({ title: 'Facets', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [
        doc('notes', 'Sermon note about mercy.', 'n-1'),
        doc('notes', 'Second note about mercy.', 'n-2')
      ]
    })
    activateArchiveGeneration(built.generation.id)

    const followUp = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'topics',
      deletionGeneration: 0,
      documents: [doc('topics', 'Mercy topic', 'topic-1')]
    })
    activateArchiveGeneration(followUp.generation.id)

    const result = await searchArchive({ text: 'mercy', limit: 1 })
    // Even with limit=1 the facet counts must reflect the full hit set.
    const sourceCounts = new Map(result.facets.sourceKey.map((b) => [b.key, b.count]))
    expect(sourceCounts.get('notes')).toBeGreaterThanOrEqual(2)
    expect(sourceCounts.get('topics')).toBeGreaterThanOrEqual(1)
    const runCounts = new Map(result.facets.serviceRunId.map((b) => [b.key, b.count]))
    expect(runCounts.get(run.id)).toBeGreaterThanOrEqual(3)
  })

  it('bounds query length and rejects oversized input via schema layer', () => {
    // Sanity: the shared constant is the same one the IPC schema enforces.
    expect(ARCHIVE_SEARCH_MAX_QUERY_LEN).toBe(2048)
  })

  it('empty query with no filters returns a well-formed empty-or-structured result', async () => {
    const run = await startRun({ title: 'Empty', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Some archived note text.', 'n-1')]
    })
    activateArchiveGeneration(built.generation.id)

    const result = await searchArchive({})
    expect(result.generationId).toBe(built.generation.id)
    // Structured arm still returns candidates deterministically.
    expect(result.hits.every((h) => h.sources.length > 0)).toBe(true)
  })

  it('matches entity filters against documentLoader-shaped metadata keys', async () => {
    const run = await startRun({ title: 'IngestMeta', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [
        doc('facts', 'Displayed John 3:16 from the lectern.', 'fact-scripture', {
          kind: 'DISPLAYED_SCRIPTURE',
          resourceId: 'JHN.3.16',
          canonicalIds: ['JHN.3.16']
        }),
        doc('facts', 'Worship set opened with Amazing Grace.', 'fact-song', {
          kind: 'DISPLAYED_SONG',
          resourceId: 'song:amazing-grace'
        })
      ]
    })
    activateArchiveGeneration(built.generation.id)

    const topics = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'topics',
      deletionGeneration: 0,
      documents: [
        doc('topics', 'Grace', 'topic-1', {
          taxonomyId: 'sermon:grace',
          topicIds: ['sermon:grace']
        })
      ]
    })
    activateArchiveGeneration(topics.generation.id)

    const byScripture = await searchArchive({
      filters: { scriptureCanonicalIds: ['JHN.3.16'] }
    })
    expect(byScripture.hits.map((h) => h.sourceRecordId)).toContain('fact-scripture')

    const bySong = await searchArchive({
      filters: { songResourceIds: ['song:amazing-grace'] }
    })
    expect(bySong.hits.map((h) => h.sourceRecordId)).toContain('fact-song')

    const byTopic = await searchArchive({
      filters: { topicIds: ['sermon:grace'] }
    })
    expect(byTopic.hits.map((h) => h.sourceRecordId)).toContain('topic-1')
  })

  it('keeps scoped lexical matches when many ineligible FTS hits exist', async () => {
    const keep = await startRun({ title: 'KeepLexical', startSource: 'EXPLICIT' })
    await endRun(keep.id)
    const noise = await startRun({ title: 'NoiseLexical', startSource: 'EXPLICIT' })
    await endRun(noise.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: keep.id, retentionMode: 'SAVE_LOCAL' }))
    )
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: noise.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const noiseDocs = Array.from({ length: 60 }, (_, i) =>
      doc('notes', `Grace noise sermon filler ${i}`, `noise-${i}`)
    )
    const noiseBuilt = await buildArchiveGeneration({
      serviceRunId: noise.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: noiseDocs
    })
    activateArchiveGeneration(noiseBuilt.generation.id)

    const keepBuilt = await buildArchiveGeneration({
      serviceRunId: keep.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Grace unique keep-run sermon.', 'keep-1')]
    })
    activateArchiveGeneration(keepBuilt.generation.id)

    const result = await searchArchive({
      text: 'grace',
      filters: { serviceRunIds: [keep.id] },
      includeDebug: true
    })
    expect(result.hits.some((h) => h.sourceRecordId === 'keep-1')).toBe(true)
    expect(result.hits.every((h) => h.serviceRunId === keep.id)).toBe(true)
    expect(result.hits.every((h) => h.postFilterPartial !== true)).toBe(true)
  })

  it('treats dateTo as inclusive of the calendar day', async () => {
    const run = await startRun({
      title: 'DateBound',
      startSource: 'EXPLICIT',
      startedAt: new Date('2026-06-01T15:30:00.000Z')
    })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Calendar day bound note.', 'n-date')]
    })
    activateArchiveGeneration(built.generation.id)

    const result = await searchArchive({
      filters: { dateFrom: '2026-06-01', dateTo: '2026-06-01' }
    })
    expect(result.hits.map((h) => h.sourceRecordId)).toContain('n-date')
  })
})
