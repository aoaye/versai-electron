/**
 * VRS-272 — main-process collection export service.
 *
 * Exercises the DB-backed export path: refs resolve through
 * `archived_services`, mayExport gates redact private text, missing refs are
 * marked, and self-contained scope embeds transcript text when allowed.
 */

import { randomUUID } from 'node:crypto'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { transcriptSegments, transcriptSessions } from '../../../src/db/schema'
import { endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  archiveService,
  finalizeArchive,
  defaultArchiveVisibility
} from '../../../src/shared/serviceArchive'
import { upsertArchivedService } from '../../../src/db/repositories/serviceArchiveRepository'
import {
  addArchiveCollectionItem,
  createArchiveCollection
} from '../../../src/db/repositories/archiveCollectionsRepository'
import { exportArchiveCollection } from '../../../src/main/serviceArchive/collectionExport'

async function seedRunWithSegment(options: {
  title: string
  mayExport: boolean
}): Promise<{ runId: string; segmentId: string }> {
  const run = await startRun({ title: options.title, startSource: 'EXPLICIT' })
  await endRun(run.id)

  const db = getDb()
  const sessionId = randomUUID()
  const now = new Date()
  db.insert(transcriptSessions)
    .values({
      id: sessionId,
      serviceRunId: run.id,
      providerId: 'test-provider',
      modelId: 'test-model',
      backendId: 'test-backend',
      policyId: 'test-policy',
      retentionMode: 'SAVE_LOCAL',
      status: 'ended',
      startedAt: now,
      endedAt: now,
      createdAt: now
    })
    .run()
  const segmentId = randomUUID()
  db.insert(transcriptSegments)
    .values({
      id: segmentId,
      sessionId,
      serviceRunId: run.id,
      sequence: 1,
      text: 'And behold, the LORD said.',
      contentHash: 'hash-1',
      startServiceUs: 0,
      endServiceUs: 1000,
      createdAt: now
    })
    .run()

  const archive = finalizeArchive(
    archiveService({
      serviceRunId: run.id,
      retentionMode: 'SAVE_LOCAL',
      evidenceRefs: [{ kind: 'transcript_segment', id: segmentId }]
    })
  )
  const withVisibility = {
    ...archive,
    visibility: {
      ...defaultArchiveVisibility(),
      mayExport: options.mayExport
    }
  }
  upsertArchivedService(withVisibility)
  return { runId: run.id, segmentId }
}

describe('exportArchiveCollection (VRS-272)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('renders a reference-only Markdown export with citations but no source text', async () => {
    const { segmentId } = await seedRunWithSegment({
      title: 'Sunday Morning',
      mayExport: true
    })
    const collection = createArchiveCollection({ name: 'Sunday research' })
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'transcript_segment', id: segmentId },
      manualNote: 'Illustrate courage'
    })

    const result = exportArchiveCollection({
      collectionId: collection.id,
      format: 'markdown',
      scope: 'reference_only'
    })
    expect(result.manifest.scope).toBe('reference_only')
    expect(result.manifest.missingRefCount).toBe(0)
    expect(result.manifest.items[0]!.service?.title).toBe('Sunday Morning')
    expect(result.contents).toMatch(/Illustrate courage/)
    // Reference-only exports must never embed the raw transcript text.
    expect(result.contents).not.toMatch(/And behold, the LORD said/)
    expect(result.filename).toMatch(/reference-only\.md$/)
    expect(result.mimeType).toBe('text/markdown')
  })

  it('embeds source text in self-contained JSON when the archive allows export', async () => {
    const { segmentId } = await seedRunWithSegment({
      title: 'Wednesday PM',
      mayExport: true
    })
    const collection = createArchiveCollection({ name: 'Deep dive' })
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'transcript_segment', id: segmentId }
    })

    const result = exportArchiveCollection({
      collectionId: collection.id,
      format: 'json',
      scope: 'self_contained'
    })
    expect(result.manifest.scope).toBe('self_contained')
    expect(result.manifest.items[0]!.resolvedText).toBe('And behold, the LORD said.')
    expect(result.contents).toMatch(/And behold, the LORD said/)
    expect(result.privateTextRedacted).toBe(0)
    expect(result.filename).toMatch(/self-contained\.json$/)
  })

  it('redacts source text when the archive visibility disallows export', async () => {
    const { segmentId } = await seedRunWithSegment({
      title: 'Private',
      mayExport: false
    })
    const collection = createArchiveCollection({ name: 'Restricted' })
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'transcript_segment', id: segmentId }
    })

    const result = exportArchiveCollection({
      collectionId: collection.id,
      format: 'json',
      scope: 'self_contained'
    })
    expect(result.manifest.items[0]!.resolvedText).toBeNull()
    expect(result.contents).not.toMatch(/And behold, the LORD said/)
    expect(result.privateTextRedacted).toBe(1)
  })

  it('marks missing refs when no archive owns them', async () => {
    const collection = createArchiveCollection({ name: 'Orphan refs' })
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'transcript_segment', id: 'missing-segment' }
    })
    const result = exportArchiveCollection({
      collectionId: collection.id,
      format: 'markdown',
      scope: 'reference_only'
    })
    expect(result.manifest.missingRefCount).toBe(1)
    expect(result.manifest.items[0]!.missingReason).toBe('archive_missing')
    expect(result.contents).toMatch(/Missing:/)
  })

  it('resolves chunk-only evidence without marking evidence_deleted', async () => {
    const run = await startRun({ title: 'Chunk only', startSource: 'EXPLICIT' })
    await endRun(run.id)
    const archive = finalizeArchive(
      archiveService({
        serviceRunId: run.id,
        retentionMode: 'SAVE_LOCAL',
        evidenceRefs: []
      })
    )
    upsertArchivedService({
      ...archive,
      visibility: { ...defaultArchiveVisibility(), mayExport: true }
    })

    const { activateArchiveGeneration, buildArchiveGeneration } =
      await import('../../../src/db/repositories/serviceArchiveRepository')
    const { hashArchiveText } = await import('../../../src/shared/serviceArchive/chunker')
    const sourceRecordId = 'occ-fact-1'
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [
        {
          sourceKey: 'facts',
          sourceRecordId,
          text: 'Displayed scripture from the lectern.',
          sourceHash: hashArchiveText('Displayed scripture from the lectern.')
        }
      ]
    })
    activateArchiveGeneration(built.generation.id)

    const collection = createArchiveCollection({ name: 'Chunk refs' })
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'fact_version', id: sourceRecordId }
    })
    const result = exportArchiveCollection({
      collectionId: collection.id,
      format: 'markdown',
      scope: 'self_contained'
    })
    expect(result.manifest.missingRefCount).toBe(0)
    expect(result.manifest.items[0]!.missingReason).toBeUndefined()
    expect(result.manifest.items[0]!.resolvedText).toMatch(/scripture/i)
  })
})
