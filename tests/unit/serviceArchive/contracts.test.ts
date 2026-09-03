import {
  ARCHIVE_CASCADE_TARGETS,
  ARCHIVE_CONTRACT_VERSION,
  ARCHIVE_UNDERSTANDING_CASCADE_TARGETS,
  assertEvidenceRefHasNoProseFields,
  archiveReportsAppLevelEncryption,
  archiveService,
  buildCascadePlan,
  cascadeTargetsForDelete,
  deleteArchive,
  finalizeArchive,
  nextDeletionGeneration,
  parseArchivedService,
  parseArchivedServiceForwardCompat,
  reopenArchive,
  retentionPolicyFromTranscriptMode,
  safeParseArchivedService,
  tombstoneArchive,
  understandingCascadeTargets,
  ArchiveTransitionError,
  type ArchivedService,
  type ArchiveEvidenceRef
} from '../../../src/shared/serviceArchive'

function sampleEvidence(): ArchiveEvidenceRef[] {
  return [
    { kind: 'transcript_segment', id: 'seg-1', dataLevel: 'FACTUAL' },
    { kind: 'service_event', id: 'evt-1', dataLevel: 'FACTUAL' },
    {
      kind: 'note_version',
      id: 'note-v1',
      dataLevel: 'SYNTHESIZED',
      version: 1,
      analysisRunId: 'ar-1'
    },
    {
      kind: 'fact_version',
      id: 'fact-v1',
      dataLevel: 'INTERPRETED',
      version: 2,
      analysisRunId: null
    }
  ]
}

describe('serviceArchive schemas (VRS-267)', () => {
  it('round-trips a valid ArchivedService', () => {
    const archive = archiveService({
      serviceRunId: 'run-1',
      retentionMode: 'SAVE_LOCAL',
      evidenceRefs: sampleEvidence(),
      provenance: { sourceHashes: { timeline: 'abc' }, analysisRunIds: ['ar-1'] },
      archivedAt: '2026-09-03T12:00:00.000Z'
    })
    const parsed = parseArchivedService(JSON.parse(JSON.stringify(archive)))
    expect(parsed).toEqual(archive)
    expect(parsed.contractVersion).toBe(ARCHIVE_CONTRACT_VERSION)
    expect(parsed.requiresAccount).toBe(false)
    expect(parsed.requiresNetwork).toBe(false)
    expect(parsed.requiresCloudProvider).toBe(false)
    expect(parsed.requiresSpeakerRecognition).toBe(false)
  })

  it('rejects invalid lifecycle, missing serviceRunId, and prose-smuggling evidence keys', () => {
    const archive = archiveService({
      serviceRunId: 'run-1',
      retentionMode: 'SAVE_LOCAL',
      archivedAt: '2026-09-03T12:00:00.000Z'
    })
    expect(safeParseArchivedService({ ...archive, lifecycleState: 'NOPE' }).success).toBe(false)
    expect(safeParseArchivedService({ ...archive, serviceRunId: '' }).success).toBe(false)
    expect(
      safeParseArchivedService({
        ...archive,
        evidenceRefs: [{ kind: 'transcript_segment', id: 'x', text: 'model prose' }]
      }).success
    ).toBe(false)
    expect(
      safeParseArchivedService({
        ...archive,
        visibility: { ...archive.visibility, reportsAppLevelEncryption: true }
      }).success
    ).toBe(false)
  })

  it('keeps factual / interpreted / synthesized independently addressable on evidence refs', () => {
    const refs = sampleEvidence()
    const levels = new Set(refs.map((r) => r.dataLevel).filter(Boolean))
    expect(levels).toEqual(new Set(['FACTUAL', 'INTERPRETED', 'SYNTHESIZED']))
    for (const ref of refs) {
      assertEvidenceRefHasNoProseFields(ref)
    }
  })

  it('parses forward-compat payloads by stripping unknown keys', () => {
    const archive = archiveService({
      serviceRunId: 'run-fwd',
      retentionMode: 'SESSION_ONLY',
      archivedAt: '2026-09-03T12:00:00.000Z'
    })
    const withFuture = {
      ...archive,
      futureField: { nested: true },
      evidenceRefs: archive.evidenceRefs
    }
    expect(safeParseArchivedService(withFuture).success).toBe(false)
    const parsed = parseArchivedServiceForwardCompat(withFuture)
    expect(parsed.serviceRunId).toBe('run-fwd')
    expect('futureField' in parsed).toBe(false)
  })

  it('rejects unsupported future contractVersion', () => {
    const archive = archiveService({
      serviceRunId: 'run-v',
      retentionMode: 'SAVE_LOCAL',
      archivedAt: '2026-09-03T12:00:00.000Z'
    })
    expect(() =>
      parseArchivedServiceForwardCompat({
        ...archive,
        contractVersion: ARCHIVE_CONTRACT_VERSION + 1
      })
    ).toThrow(/Unsupported ARCHIVE_CONTRACT_VERSION/)
  })
})

describe('serviceArchive transitions (VRS-267)', () => {
  let draft: ArchivedService

  beforeEach(() => {
    draft = archiveService({
      serviceRunId: 'run-tx',
      retentionMode: 'SAVE_LOCAL',
      evidenceRefs: sampleEvidence(),
      reviewedParticipantRefs: [{ participantId: 'p-1', reviewed: true }],
      archivedAt: '2026-09-03T12:00:00.000Z'
    })
  })

  it('archives into DRAFT without account/network/cloud/speaker requirements', () => {
    expect(draft.lifecycleState).toBe('DRAFT')
    expect(draft.deletionGeneration).toBe(0)
    expect(draft.visibility.reportsAppLevelEncryption).toBe(false)
    expect(archiveReportsAppLevelEncryption()).toBe(false)
  })

  it('finalize → reopen → finalize is legal; illegal paths throw', () => {
    const finalized = finalizeArchive(draft, '2026-09-03T13:00:00.000Z')
    expect(finalized.lifecycleState).toBe('FINALIZED')
    expect(finalized.finalizedAt).toBe('2026-09-03T13:00:00.000Z')

    const reopened = reopenArchive(finalized, '2026-09-03T14:00:00.000Z')
    expect(reopened.lifecycleState).toBe('REOPENED')
    expect(finalizeArchive(reopened).lifecycleState).toBe('FINALIZED')

    expect(() => reopenArchive(draft)).toThrow(ArchiveTransitionError)
    expect(() => finalizeArchive(finalized)).toThrow(ArchiveTransitionError)
  })

  it('tombstone and delete bump deletionGeneration monotonically', () => {
    const finalized = finalizeArchive(draft)
    expect(nextDeletionGeneration(0)).toBe(1)
    expect(nextDeletionGeneration(finalized.deletionGeneration)).toBe(1)

    const tombstoned = tombstoneArchive(finalized, { reason: 'operator' })
    expect(tombstoned.lifecycleState).toBe('TOMBSTONED')
    expect(tombstoned.deletionGeneration).toBe(1)
    expect(tombstoned.tombstone?.deletionGeneration).toBe(1)

    const deleted = deleteArchive(tombstoned)
    expect(deleted.lifecycleState).toBe('DELETED')
    expect(deleted.deletionGeneration).toBe(2)
    expect(deleted.evidenceRefs).toEqual([])
    expect(deleted.reviewedParticipantRefs).toEqual([])
    expect(() => deleteArchive(deleted)).toThrow(ArchiveTransitionError)
    expect(() => tombstoneArchive(deleted)).toThrow(ArchiveTransitionError)
  })

  it('delete from DRAFT/FINALIZED also works and clears resolvable evidence', () => {
    const deleted = deleteArchive(draft)
    expect(deleted.deletionGeneration).toBe(1)
    expect(deleted.evidenceRefs).toHaveLength(0)
  })
})

describe('serviceArchive retention + cascade (VRS-267)', () => {
  it('maps TranscriptRetentionMode without forking the mode set', () => {
    expect(retentionPolicyFromTranscriptMode('OFF')).toMatchObject({
      transcriptRetentionMode: 'OFF',
      allowsDurableArchive: false,
      purgeOnSessionEnd: false
    })
    expect(retentionPolicyFromTranscriptMode('SESSION_ONLY')).toMatchObject({
      allowsDurableArchive: false,
      purgeOnSessionEnd: true
    })
    expect(retentionPolicyFromTranscriptMode('SAVE_LOCAL', 30)).toMatchObject({
      allowsDurableArchive: true,
      purgeOnSessionEnd: false,
      retentionDays: 30
    })
  })

  it('cascadeTargetsForDelete is complete and includes understanding purge seeds', () => {
    const targets = cascadeTargetsForDelete()
    expect(targets).toEqual(ARCHIVE_CASCADE_TARGETS)
    expect(targets).toContain('search_indexes')
    expect(targets).toContain('knowledge_graph_projections')
    expect(targets).toContain('derived_caches')
    expect(targets).toContain('media_derivatives')
    expect(targets).toContain('generated_answers')

    for (const seeded of ARCHIVE_UNDERSTANDING_CASCADE_TARGETS) {
      expect(targets).toContain(seeded)
    }
    expect(understandingCascadeTargets()).toEqual([...ARCHIVE_UNDERSTANDING_CASCADE_TARGETS])

    const plan = buildCascadePlan('run-1', 3)
    expect(plan.targets).toHaveLength(ARCHIVE_CASCADE_TARGETS.length)
    expect(plan.deletionGeneration).toBe(3)
    // Completeness even when stores are empty — plan does not shrink.
    expect(new Set(plan.targets).size).toBe(ARCHIVE_CASCADE_TARGETS.length)
  })
})
