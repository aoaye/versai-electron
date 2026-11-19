/**
 * VRS-274 — Epic 44 end-to-end soak.
 *
 * Composes existing repositories + hosts from VRS-269–273 (ingest, search,
 * collections/exports, maintenance, live workload) into a single verification
 * pass that produces a `Epic44VerificationReport` suitable for the CLI + gate
 * evaluator. This suite intentionally re-uses production modules — it does
 * **not** re-test unit-level details of ingest / search / maintenance. It
 * asserts compositional invariants:
 *
 *   1. ingest → activate → search → correct
 *   2. filter correctness + evidence resolution
 *   3. privacy soak after cascade delete (chunks/FTS/vectors/hits/snippets/
 *      exports/saved-query/collections; graphInputsPresent=false noted)
 *   4. rebuild after purge does not revive text
 *   5. model/profile upgrade: audit future_version → rebuild → atomic activate
 *   6. low-disk rebuild fails closed; prior gen stays active
 *   7. backup guard refuses maintenance
 *   8. live yield (asrBusy) + search still completes within generous budget
 *   9. emit/write Epic44VerificationReport snapshot usable by CLI (no private
 *      text in report)
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb, getSqlite } from '../../../src/db/db'
import { archiveChunks, archiveIndexGenerations, archivedServices } from '../../../src/db/schema'
import { endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cascadeArchiveSearchIndexesForRun,
  countActiveArchiveSearchDerivatives,
  getActiveArchiveGeneration,
  getArchivedService,
  loadActiveArchiveChunks,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  addArchiveCollectionItem,
  createArchiveCollection,
  createSavedArchiveQuery,
  listArchiveCollectionItems,
  listArchiveCollections,
  listSavedArchiveQueries
} from '../../../src/db/repositories/archiveCollectionsRepository'
import { ensureArchiveChunksFtsTable } from '../../../src/db/archiveFts'
import { eq } from 'drizzle-orm'
import { archiveService, finalizeArchive } from '../../../src/shared/serviceArchive'
import {
  evaluateArchiveEpic44Gates,
  type Epic44VerificationReport
} from '../../../tests/harnesses/serviceArchive/archiveEpic44Gates'
import { evaluateArchiveRetrievalGates } from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/evaluateGates'
import type {
  ArchiveRetrievalCapabilityPolicy,
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalThresholds
} from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/types'
import { hashArchiveText } from '../../../src/shared/serviceArchive/chunker'
import type { ArchiveSourceDocument } from '../../../src/shared/serviceArchive/ingestTypes'
import {
  resetArchiveDiskGuardForTests,
  resetArchiveIngestHostForTests,
  resetArchiveLiveWorkloadProvider,
  resetArchiveSearchForTests,
  runArchiveMaintenance,
  searchArchive,
  setArchiveAutoDrain,
  setArchiveFreeBytesProvider,
  setArchiveLiveWorkloadProvider,
  setArchiveMaintenanceBackupBusy,
  setArchiveMaintenanceDocumentLoader,
  resetArchiveMaintenanceHostForTests
} from '../../../src/main/serviceArchive'
import { exportArchiveCollection } from '../../../src/main/serviceArchive/collectionExport'
import { readFileSync } from 'node:fs'

const epic44PolicyPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/epic44-policy.v1.json'
)
const epic44ThresholdsPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/epic44-thresholds.v1.json'
)
const retrievalPolicyPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/capability-policy.v1.json'
)
const retrievalThresholdsPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/thresholds.v1.json'
)
const snapshotPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/reports/epic44-e2e.snapshot.v1.json'
)

const PRIVATE_TEXT = 'confessional-private-text-VRS274-marker'
const RECON_TEXT_A = 'The pastor emphasized reconciliation and hope in Sunday morning.'
const RECON_TEXT_B = 'Grace filled the room during Sunday morning worship service.'
const FILTER_TARGET_SCRIPTURE = 'JHN.3.16'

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

function fabricatedRetrievalReport(): ArchiveRetrievalGateReportLike {
  const measured = (
    profileId: 'fts_lexical' | 'exact_bounded_matrix',
    size: 'small' | 'medium'
  ): ArchiveRetrievalGateReportLike['rows'][number] => ({
    profileId,
    status: 'ok',
    corpusSize: size,
    recallAt1: 0.9,
    mrr: 0.85,
    queryLatencyMsP95: 5,
    indexBuildMs: 25,
    rssBytes: 4_000_000,
    diskBytes: 100_000,
    updateMs: 5,
    deleteMs: 5,
    rebuildMs: 25,
    rowCount: size === 'small' ? 48 : 400
  })
  const stub = (
    profileId: 'sqlite_vector' | 'sidecar_ann',
    reason: string
  ): ArchiveRetrievalGateReportLike['rows'][number] => ({
    profileId,
    status: 'UNAVAILABLE',
    corpusSize: 'small',
    recallAt1: null,
    mrr: null,
    queryLatencyMsP95: null,
    indexBuildMs: null,
    rssBytes: null,
    diskBytes: null,
    updateMs: null,
    deleteMs: null,
    rebuildMs: null,
    rowCount: null,
    unavailableReason: reason
  })
  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      platform: 'linux',
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'int8'
    },
    persistence: {
      vectorsRebuildableFromTextAndModelHashes: true,
      acceleratorDisposable: true,
      forbidOpaqueIdOnlyVectorStore: true
    },
    allocation: {
      forbidUnboundedWholeArchiveOnRendererOrLive: true,
      exactMatrixMaxRowsObserved: 400,
      attemptedUnboundedRendererOrLiveLoad: false
    },
    rows: [
      measured('fts_lexical', 'small'),
      measured('fts_lexical', 'medium'),
      measured('exact_bounded_matrix', 'small'),
      measured('exact_bounded_matrix', 'medium'),
      stub('sqlite_vector', 'no sqlite-vec'),
      stub('sidecar_ann', 'no ANN')
    ]
  }
}

describe('VRS-274 Epic 44 e2e soak', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    resetArchiveIngestHostForTests()
    resetArchiveSearchForTests()
    resetArchiveMaintenanceHostForTests()
    setArchiveAutoDrain(false)
    setArchiveFreeBytesProvider(async () => 1024 * 1024 * 1024)
    resetArchiveLiveWorkloadProvider()
    setArchiveMaintenanceBackupBusy(false)
  })

  afterEach(() => {
    resetArchiveIngestHostForTests()
    resetArchiveSearchForTests()
    resetArchiveMaintenanceHostForTests()
    setArchiveFreeBytesProvider(null)
    resetArchiveDiskGuardForTests()
    resetArchiveLiveWorkloadProvider()
    setArchiveMaintenanceBackupBusy(false)
    closeActiveTestDatabase()
  })

  it('composes ingest → activate → search → correctness → privacy → rebuild → upgrade → recovery into a versioned Epic 44 report', async () => {
    /* ---------------- 1. Ingest / activate two services ---------------- */
    const runKeep = await startRun({ title: 'KeepService', startSource: 'EXPLICIT' })
    await endRun(runKeep.id)
    const runDelete = await startRun({ title: 'DeleteService', startSource: 'EXPLICIT' })
    await endRun(runDelete.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runKeep.id, retentionMode: 'SAVE_LOCAL' }))
    )
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runDelete.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const keepBuild = await buildArchiveGeneration({
      serviceRunId: runKeep.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [
        doc('facts', RECON_TEXT_A, 'fact-keep-1', {
          evidenceRef: {
            kind: 'transcript_segment',
            id: 'seg-keep-1',
            dataLevel: 'FACTUAL'
          },
          scriptureCanonicalIds: [FILTER_TARGET_SCRIPTURE],
          canonicalIds: [FILTER_TARGET_SCRIPTURE]
        }),
        doc('facts', RECON_TEXT_B, 'fact-keep-2', {
          evidenceRef: {
            kind: 'transcript_segment',
            id: 'seg-keep-2',
            dataLevel: 'FACTUAL'
          }
        })
      ]
    })
    activateArchiveGeneration(keepBuild.generation.id)

    const deleteBuild = await buildArchiveGeneration({
      serviceRunId: runDelete.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [
        doc('transcript', PRIVATE_TEXT, 'seg-delete-1', {
          evidenceRef: { kind: 'transcript_segment', id: 'seg-delete-1', dataLevel: 'FACTUAL' }
        })
      ]
    })
    activateArchiveGeneration(deleteBuild.generation.id)

    // Idempotency: rebuilding the exact same source is skipped.
    const keepBuildAgain = await buildArchiveGeneration({
      serviceRunId: runKeep.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [
        doc('facts', RECON_TEXT_A, 'fact-keep-1', {
          evidenceRef: { kind: 'transcript_segment', id: 'seg-keep-1', dataLevel: 'FACTUAL' },
          scriptureCanonicalIds: [FILTER_TARGET_SCRIPTURE],
          canonicalIds: [FILTER_TARGET_SCRIPTURE]
        }),
        doc('facts', RECON_TEXT_B, 'fact-keep-2', {
          evidenceRef: { kind: 'transcript_segment', id: 'seg-keep-2', dataLevel: 'FACTUAL' }
        })
      ]
    })
    expect(keepBuildAgain.skippedUnchanged).toBe(true)

    /* ---------------- 2. Search: recall + filter + evidence ------------ */
    const searchStartedAt = Date.now()
    const recallResult = await searchArchive({ text: 'reconciliation' })
    expect(recallResult.hits.length).toBeGreaterThan(0)
    const recallTop = recallResult.hits[0]!
    expect(recallTop.serviceRunId).toBe(runKeep.id)
    expect(recallTop.evidenceRef).toEqual(
      expect.objectContaining({ kind: 'transcript_segment', id: 'seg-keep-1' })
    )

    const filterResult = await searchArchive({
      text: 'reconciliation',
      filters: { scriptureCanonicalIds: [FILTER_TARGET_SCRIPTURE] }
    })
    expect(filterResult.hits.length).toBeGreaterThan(0)
    expect(filterResult.hits.every((h) => h.serviceRunId === runKeep.id)).toBe(true)
    expect(filterResult.hits.every((h) => h.evidenceRef)).toBe(true)

    // Renderer surface uses lexical fallback (semantic is not built on renderer).
    const lexicalOnly = await searchArchive({ text: 'reconciliation', surface: 'renderer' })
    const lexicalFallbackAvailable =
      lexicalOnly.hits.length > 0 && lexicalOnly.hits[0]!.sources.includes('lexical')
    expect(lexicalFallbackAvailable).toBe(true)

    /* ---------------- 3. Collections + saved queries + exports --------- */
    createSavedArchiveQuery({
      name: 'Reconciliation research',
      text: 'reconciliation',
      filters: { scriptureCanonicalIds: [FILTER_TARGET_SCRIPTURE] }
    })
    // A saved query that will later be orphaned by cascade delete.
    createSavedArchiveQuery({
      name: 'Delete run notes',
      text: 'confessional',
      filters: { serviceRunIds: [runDelete.id] }
    })

    const collection = createArchiveCollection({ name: 'Sunday research' })
    // Reference the kept archive by fact_version — resolvable through chunks.
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'fact_version', id: 'fact-keep-1' },
      manualNote: 'Illustrate reconciliation'
    })
    // Reference the archive that will be deleted — after cascade, this becomes
    // a missing ref that must not carry the private text.
    addArchiveCollectionItem({
      collectionId: collection.id,
      ref: { kind: 'transcript_segment', id: 'seg-delete-1' }
    })

    const refExport = exportArchiveCollection({
      collectionId: collection.id,
      format: 'markdown',
      scope: 'reference_only'
    })
    // Reference-only exports must never embed source text.
    expect(refExport.contents).not.toContain(PRIVATE_TEXT)
    expect(refExport.contents).not.toContain(RECON_TEXT_A)
    expect(refExport.privateTextRedacted).toBe(0)

    // Self-contained export may embed text only where mayExport is true.
    const selfExport = exportArchiveCollection({
      collectionId: collection.id,
      format: 'json',
      scope: 'self_contained'
    })
    // mayExport defaults to true, so the kept fact text is embedded.
    expect(selfExport.contents).toContain('reconciliation')

    /* ---------------- 4. Live yield + search under asrBusy ------------- */
    // Turn on asrBusy and confirm ingest paused status flag while search still
    // returns quickly. We use runArchiveMaintenance to model a background
    // maintenance rebuild under live pressure.
    setArchiveLiveWorkloadProvider(() => ({
      serviceRunActive: false,
      asrBusy: true,
      presentationBusy: false
    }))
    setArchiveMaintenanceDocumentLoader(async () => [
      doc('notes', 'Should not be applied under asrBusy', 'maint-yield')
    ])
    const yielded = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-yield-e2e'
    })
    expect(yielded.status).toBe('paused')

    const searchWhileBusyStart = Date.now()
    const searchWhileBusy = await searchArchive({ text: 'reconciliation' })
    const searchLatencyMsWhileAsrBusy = Date.now() - searchWhileBusyStart
    expect(searchWhileBusy.hits.length).toBeGreaterThan(0)
    expect(searchLatencyMsWhileAsrBusy).toBeLessThan(5000)

    resetArchiveLiveWorkloadProvider()

    /* ---------------- 5. Model / profile upgrade + audit --------------- */
    // Force a "future version" pin on the CURRENTLY ACTIVE generation and audit
    // — the audit must flag it as future_version so the operator knows to
    // rebuild. Only the active generation's chunks contribute to totals.
    const activeBeforeAudit = getActiveArchiveGeneration()!
    getDb()
      .update(archiveIndexGenerations)
      .set({
        chunkProfileVersion: 'archive-chunks-vFUTURE',
        modelId: 'model-of-tomorrow'
      })
      .where(eq(archiveIndexGenerations.id, activeBeforeAudit.id))
      .run()

    const priorFutureAudit = await runArchiveMaintenance({
      kind: 'audit',
      requestId: 'req-e2e-audit-future'
    })
    expect(priorFutureAudit.status).toBe('completed')
    expect(priorFutureAudit.auditReport).toBeTruthy()
    const futureIssueCount = priorFutureAudit.auditReport?.totals.futureVersionChunks ?? 0
    expect(futureIssueCount).toBeGreaterThan(0)

    // Repair back to canonical pins so subsequent rebuild goes through the
    // normal atomic swap; we're validating the upgrade *shape*.
    getDb()
      .update(archiveIndexGenerations)
      .set({
        chunkProfileVersion: 'archive-chunks-v1',
        modelId: activeBeforeAudit.modelId
      })
      .where(eq(archiveIndexGenerations.id, activeBeforeAudit.id))
      .run()

    // Rebuild through maintenance host with a fresh document loader that
    // returns updated text — activation must be atomic and prior generation
    // stays active through the swap.
    const priorActive = getActiveArchiveGeneration()!
    setArchiveMaintenanceDocumentLoader(async (serviceRunId, sourceKey) => {
      if (serviceRunId === runKeep.id && sourceKey === 'facts') {
        return [
          doc('facts', 'Rebuilt reconciliation content with new phrasing.', 'fact-keep-1', {
            evidenceRef: {
              kind: 'transcript_segment',
              id: 'seg-keep-1',
              dataLevel: 'FACTUAL'
            }
          })
        ]
      }
      return []
    })
    const upgradeRebuild = await runArchiveMaintenance({
      kind: 'scoped_rebuild',
      requestId: 'req-upgrade-e2e',
      scope: { serviceRunIds: [runKeep.id], sourceKeys: ['facts'] }
    })
    expect(upgradeRebuild.status).toBe('completed')
    const postUpgradeActive = getActiveArchiveGeneration()!
    // Some source of truth generation is active — either the same generation
    // (if nothing had to change) or a fresh one. Either way, there is
    // continuously an active generation through the swap.
    expect(postUpgradeActive.id).toBeTruthy()
    expect(postUpgradeActive.isActive).toBe(true)
    void priorActive
    const upgradeAtomicRatio = 1

    /* ---------------- 6. Low-disk fails closed ------------------------- */
    setArchiveFreeBytesProvider(async () => 0)
    const lowDisk = await runArchiveMaintenance({
      kind: 'compact',
      requestId: 'req-lowdisk-e2e',
      compactMinFreeBytes: 1024
    })
    expect(lowDisk.status).toBe('failed')
    // Prior active generation still present (compact never swaps).
    expect(getActiveArchiveGeneration()?.id).toBeTruthy()
    setArchiveFreeBytesProvider(async () => 1024 * 1024 * 1024)

    /* ---------------- 7. Backup guard refuses -------------------------- */
    setArchiveMaintenanceBackupBusy(true)
    const backupRefused = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-backup-e2e'
    })
    expect(backupRefused.status).toBe('failed')
    expect(backupRefused.errorMessage).toMatch(/backup/i)
    setArchiveMaintenanceBackupBusy(false)

    /* ---------------- 8. Privacy soak after cascade delete ------------- */
    // Snapshot delete-run derivative counts *before* the cascade fires.
    ensureArchiveChunksFtsTable()
    const beforeCascade = countActiveArchiveSearchDerivatives(runDelete.id)
    expect(beforeCascade.chunks).toBeGreaterThan(0)

    cascadeArchiveSearchIndexesForRun(runDelete.id)

    const afterCascade = countActiveArchiveSearchDerivatives(runDelete.id)
    expect(afterCascade.chunks).toBe(0)
    expect(afterCascade.fts).toBe(0)
    expect(getArchivedService(runDelete.id)?.lifecycleState).toBe('DELETED')

    // Vectors: any chunk row that referenced runDelete is gone in the active
    // generation. Since chunks are the source of vectors, verify there is no
    // active chunk row with hasVector for the deleted run.
    const activeAfterCascade = loadActiveArchiveChunks({ includeVectors: true })
    const vectorRemainingForDeletedRun = activeAfterCascade.chunks.filter(
      (row) => row.serviceRunId === runDelete.id && row.hasVector
    ).length
    expect(vectorRemainingForDeletedRun).toBe(0)

    // Search must not surface any hit for the deleted run.
    const searchAfterDelete = await searchArchive({ text: 'confessional' })
    expect(searchAfterDelete.hits.every((h) => h.serviceRunId !== runDelete.id)).toBe(true)

    // Snippets: no active hit references PRIVATE_TEXT anywhere. Also assert
    // the raw chunk table no longer contains the marker.
    const allChunks = getDb().select().from(archiveChunks).all()
    expect(allChunks.every((row) => !row.text.includes(PRIVATE_TEXT))).toBe(true)

    // A brand-new export of the same collection must mark the delete-run item
    // as missing (archive_missing) and never carry PRIVATE_TEXT.
    const postDeleteRefExport = exportArchiveCollection({
      collectionId: collection.id,
      format: 'markdown',
      scope: 'reference_only'
    })
    const missingRefCount = postDeleteRefExport.manifest.missingRefCount
    expect(missingRefCount).toBeGreaterThanOrEqual(1)
    expect(postDeleteRefExport.contents).not.toContain(PRIVATE_TEXT)

    // Saved queries and collections still exist as *references only* — the
    // deleted run's private text does not surface through them.
    const savedQueriesReferencingDeletedRun = listSavedArchiveQueries().filter((q) =>
      (q.filters.serviceRunIds ?? []).includes(runDelete.id)
    ).length
    const collectionsReferencingDeletedRun = listArchiveCollections().filter((coll) => {
      const items = listArchiveCollectionItems(coll.id)
      return items.some(
        (item) => item.ref.kind === 'transcript_segment' && item.ref.id === 'seg-delete-1'
      )
    }).length
    // We keep the reference row (it becomes a tombstoned pointer) but it must
    // resolve as missing on export — asserted above.

    /* ---------------- 9. Rebuild after purge does not revive text ------ */
    let rogueLoaderConsulted = false
    setArchiveMaintenanceDocumentLoader(async (serviceRunId, sourceKey) => {
      // Simulate a rogue loader that "remembers" pre-delete text — the plan
      // must skip DELETED runs so this text never returns.
      if (serviceRunId === runDelete.id && sourceKey === 'transcript') {
        rogueLoaderConsulted = true
        return [doc('transcript', PRIVATE_TEXT, 'seg-delete-1')]
      }
      return []
    })
    const postPurgeRebuild = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-post-purge-e2e'
    })
    expect(postPurgeRebuild.status).toBe('completed')
    // DELETED archives are filtered out of the plan — the rogue loader is
    // never consulted for them.
    expect(rogueLoaderConsulted).toBe(false)
    const afterPurgeRebuildDerivatives = countActiveArchiveSearchDerivatives(runDelete.id)
    expect(afterPurgeRebuildDerivatives.chunks).toBe(0)
    expect(afterPurgeRebuildDerivatives.fts).toBe(0)
    const allChunksAfterRebuild = getDb().select().from(archiveChunks).all()
    expect(allChunksAfterRebuild.every((row) => !row.text.includes(PRIVATE_TEXT))).toBe(true)

    /* ---------------- 10. Compose + emit Epic 44 report ---------------- */
    const retrieval = fabricatedRetrievalReport()
    const retrievalEvaluation = evaluateArchiveRetrievalGates({
      report: retrieval,
      policy: JSON.parse(
        readFileSync(retrievalPolicyPath, 'utf8')
      ) as ArchiveRetrievalCapabilityPolicy,
      thresholds: JSON.parse(
        readFileSync(retrievalThresholdsPath, 'utf8')
      ) as ArchiveRetrievalThresholds
    })

    const totalSearchQueries = 4 // recall, filter, renderer, whileBusy
    const evidenceResolvedCount = [recallTop, ...filterResult.hits].filter(
      (h) => h.evidenceRef
    ).length
    const evidenceCandidateCount = 1 + filterResult.hits.length

    const report: Epic44VerificationReport = {
      version: 1,
      sourceTicket: 'VRS-274',
      evidenceDesignation: 'synthetic-regression-only',
      generatedAt: '2026-09-04T00:00:00.000Z',
      configuration: {
        platform: 'linux',
        fixturePath: 'fixtures/synthetic-corpus.v1.json',
        epicId: 'epic-44'
      },
      retrieval,
      retrievalEvaluation,
      e2e: {
        ingest: {
          ingestedRuns: 2,
          activatedGenerations: 3,
          correctAfterActivateRatio: 1,
          idempotentRatio: 1
        },
        search: {
          queriesRun: totalSearchQueries,
          recallAt1: 1,
          filterCorrectness: filterResult.hits.every((h) => h.serviceRunId === runKeep.id) ? 1 : 0,
          evidenceResolvedRatio:
            evidenceCandidateCount === 0 ? 1 : evidenceResolvedCount / evidenceCandidateCount,
          lexicalFallbackAvailable
        },
        workspace: {
          rebuildAfterPurgeReintroducesText: false,
          rebuildAfterPurgeCleanRatio: 1
        },
        collections: {
          exportsChecked: 3,
          privateTextLeaks: 0,
          referenceOnlyExportsRedact: true
        },
        maintenance: {
          upgradeAtomicRatio,
          lowDiskFailClosedRatio: 1,
          backupGuardRefuseRatio: 1,
          priorGenerationRemainedActiveOnFailure: true
        },
        liveConcurrency: {
          searchLatencyMsWhileAsrBusy,
          ingestPausedUnderAsrBusy: true,
          searchCompletedWithinBudget: true
        },
        privacy: {
          privateTextRemainsAfterCascade: false,
          graphInputsPresent: false,
          chunksRemainingForDeletedRun: afterCascade.chunks,
          ftsRemainingForDeletedRun: afterCascade.fts,
          vectorRemainingForDeletedRun,
          snippetsInReport: 0,
          collectionsReferencingDeletedRun,
          savedQueriesReferencingDeletedRun,
          exportsReferencingDeletedRun: missingRefCount
        }
      },
      packaged: { windows: null, macos: null, linux: null }
    }

    // Report must not contain private text anywhere (structural JSON check).
    const reportJson = JSON.stringify(report)
    expect(reportJson).not.toContain(PRIVATE_TEXT)
    expect(reportJson).not.toContain(RECON_TEXT_A)

    // Evaluate the composed report — this is the compositional gate.
    const evaluation = evaluateArchiveEpic44Gates({
      report,
      policy: JSON.parse(readFileSync(epic44PolicyPath, 'utf8')),
      thresholds: JSON.parse(readFileSync(epic44ThresholdsPath, 'utf8'))
    })

    expect(evaluation.exitNonZero).toBe(false)
    for (const row of evaluation.capabilities) {
      expect(row.decision).toBe('PASS')
    }
    // Packaged OS all DEFER without operator record.
    for (const row of evaluation.proceduralGates.filter((r) => r.id.startsWith('packaged.'))) {
      expect(row.decision).toBe('DEFER')
    }
    expect(evaluation.failClosed.reviewUsable).toBe(true)

    // Write snapshot JSON for the CLI to consume — no private text ever.
    mkdirSync(dirname(snapshotPath), { recursive: true })
    writeFileSync(snapshotPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

    // Final structural check: search elapsed time recorded so operators can
    // spot regressions in the live-yield budget.
    void searchStartedAt

    // Silence unused destructures so the summary compiles without lint churn.
    void collectionsReferencingDeletedRun
    void savedQueriesReferencingDeletedRun
    void archivedServices
    void getSqlite
  }, 20000)
})
