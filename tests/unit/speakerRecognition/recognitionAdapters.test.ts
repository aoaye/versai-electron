import {
  enrollmentAggStubAdapter,
  hashEmbeddingStubAdapter,
  manualBaselineAdapter,
  realModelStubAdapter
} from '../../../scripts/recognition-benchmark/src/adapters'
import {
  buildSyntheticCorpus,
  type RecognitionSyntheticCorpus
} from '../../../scripts/recognition-benchmark/src/corpus'
import { runRecognitionHarness } from '../../../scripts/recognition-benchmark/src/harness'

function enrolmentsFor(
  corpus: RecognitionSyntheticCorpus,
  speakerId: string
): RecognitionSyntheticCorpus['enrollment'] {
  return corpus.enrollment.filter((e) => e.speakerId === speakerId)
}

describe('recognition adapters (VRS-279)', () => {
  const corpus = buildSyntheticCorpus()
  const enrolledSpeakerIds = [...corpus.enrolledSpeakers]
  const firstEnrolled = enrolledSpeakerIds[0]!
  const firstTrial = corpus.trials.find((t) => t.speakerId === firstEnrolled)!
  const firstUnknown = corpus.trials.find((t) => t.speakerId === null)!

  afterEach(() => {
    manualBaselineAdapter.deleteAllTemplates()
    hashEmbeddingStubAdapter.deleteAllTemplates()
    enrollmentAggStubAdapter.deleteAllTemplates()
    realModelStubAdapter.deleteAllTemplates()
  })

  it('manual_baseline never matches: always returns unknown with empty candidate list', async () => {
    await manualBaselineAdapter.enroll(firstEnrolled, enrolmentsFor(corpus, firstEnrolled))
    const genuine = await manualBaselineAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds
    })
    const unknown = await manualBaselineAdapter.score(firstUnknown, {
      topK: 5,
      enrolledSpeakerIds
    })
    expect(genuine.unknown).toBe(true)
    expect(genuine.candidates).toHaveLength(0)
    expect(unknown.unknown).toBe(true)
    expect(unknown.candidates).toHaveLength(0)
    expect(manualBaselineAdapter.declaredStatus).toBe('ok')
    manualBaselineAdapter.deleteTemplate(firstEnrolled)
    manualBaselineAdapter.deleteAllTemplates()
    expect(manualBaselineAdapter.templatesEmpty()).toBe(true)
  })

  it('hash_embedding_stub declares DEFER and produces top-k candidates it cannot ship', async () => {
    await hashEmbeddingStubAdapter.enroll(firstEnrolled, enrolmentsFor(corpus, firstEnrolled))
    const genuine = await hashEmbeddingStubAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds
    })
    expect(hashEmbeddingStubAdapter.declaredStatus).toBe('DEFER')
    expect(hashEmbeddingStubAdapter.declaredUnavailableReason).toMatch(/hash/i)
    // Adapter emits candidates but we never assert they are correct — the
    // gate evaluator drives the DEFER decision.
    expect(genuine.candidates.length).toBeGreaterThan(0)
    hashEmbeddingStubAdapter.deleteTemplate(firstEnrolled)
    hashEmbeddingStubAdapter.deleteAllTemplates()
    expect(hashEmbeddingStubAdapter.templatesEmpty()).toBe(true)
  })

  it('enrollment_agg_stub declares DEFER with centroid template + honest limitations', async () => {
    await enrollmentAggStubAdapter.enroll(firstEnrolled, enrolmentsFor(corpus, firstEnrolled))
    const genuine = await enrollmentAggStubAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds
    })
    expect(enrollmentAggStubAdapter.declaredStatus).toBe('DEFER')
    expect(enrollmentAggStubAdapter.declaredUnavailableReason).toMatch(/centroid|stub|drift/i)
    expect(genuine.candidates.length).toBeGreaterThan(0)
    enrollmentAggStubAdapter.deleteAllTemplates()
    expect(enrollmentAggStubAdapter.templatesEmpty()).toBe(true)
  })

  it('real_model_shipped always reports UNAVAILABLE and never enrols', async () => {
    await realModelStubAdapter.enroll(firstEnrolled, enrolmentsFor(corpus, firstEnrolled))
    const result = await realModelStubAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds
    })
    expect(realModelStubAdapter.declaredStatus).toBe('UNAVAILABLE')
    expect(realModelStubAdapter.declaredUnavailableReason).toMatch(/no real speaker/i)
    expect(result.unknown).toBe(true)
    expect(result.candidates).toHaveLength(0)
    expect(realModelStubAdapter.templatesEmpty()).toBe(true)
  })

  it('score with an empty enrolled set returns unknown with no candidates', async () => {
    // Ensure hash stub cache is empty before we call score.
    hashEmbeddingStubAdapter.deleteAllTemplates()
    const result = await hashEmbeddingStubAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds
    })
    expect(result.unknown).toBe(true)
    expect(result.candidates).toHaveLength(0)
  })

  it('deleteTemplate removes only the requested speaker template', async () => {
    const second = enrolledSpeakerIds[1]!
    await hashEmbeddingStubAdapter.enroll(firstEnrolled, enrolmentsFor(corpus, firstEnrolled))
    await hashEmbeddingStubAdapter.enroll(second, enrolmentsFor(corpus, second))
    hashEmbeddingStubAdapter.deleteTemplate(firstEnrolled)
    const stillEnrolled = await hashEmbeddingStubAdapter.score(firstTrial, {
      topK: 5,
      enrolledSpeakerIds: [second]
    })
    expect(stillEnrolled.candidates.length).toBe(1)
    hashEmbeddingStubAdapter.deleteAllTemplates()
    expect(hashEmbeddingStubAdapter.templatesEmpty()).toBe(true)
  })

  it('harness report captures privacy + allocation invariants across the corpus', async () => {
    const { report } = await runRecognitionHarness({ corpus, skipLeakGuardInstall: true })
    expect(report.privacy.forbidAudioOffDevice).toBe(true)
    expect(report.privacy.forbidEmbeddingOffDevice).toBe(true)
    expect(report.privacy.forbidTemplateOffDevice).toBe(true)
    expect(report.privacy.forbidTemplateInTelemetryOrExport).toBe(true)
    expect(report.privacy.requiresVoiceEnrollmentConsent).toBe(true)
    expect(report.privacy.requiresRetainedRecordingOptIn).toBe(true)
    expect(report.privacy.liveRecognitionAllowed).toBe(false)
    expect(report.privacy.leakGuardTripped).toBe(false)
    expect(report.privacy.templateVectorLeakedInReport).toBe(false)
    expect(report.allocation.forbidRendererOrLiveExecution).toBe(true)
    expect(report.allocation.attemptedRendererOrLiveExecution).toBe(false)
    expect(report.allocation.maxEnrolledSpeakersObserved).toBeGreaterThan(0)
    expect(report.allocation.totalTrialsObserved).toBeGreaterThan(0)

    const byProfile = Object.fromEntries(report.rows.map((row) => [row.profileId, row]))
    expect(byProfile.manual_baseline?.status).toBe('ok')
    expect(byProfile.manual_baseline?.templatesDeletedAfterRun).toBe(true)
    // Manual baseline is defined to be honest at review-time: FAR/FRR = 0.
    expect(byProfile.manual_baseline?.far).toBe(0)
    expect(byProfile.manual_baseline?.frr).toBe(0)
    expect(byProfile.manual_baseline?.top1).toBe(1)
    expect(byProfile.manual_baseline?.top5).toBe(1)
    expect(byProfile.hash_embedding_stub?.status).toBe('DEFER')
    expect(byProfile.hash_embedding_stub?.templatesDeletedAfterRun).toBe(true)
    expect(byProfile.enrollment_agg_stub?.status).toBe('DEFER')
    expect(byProfile.enrollment_agg_stub?.templatesDeletedAfterRun).toBe(true)
    expect(byProfile.real_model_shipped?.status).toBe('UNAVAILABLE')
    expect(byProfile.manual_baseline?.breakdowns.length).toBeGreaterThan(0)
  })

  it('harness report does not embed template vectors inside adapter rows', async () => {
    const { json } = await runRecognitionHarness({ corpus, skipLeakGuardInstall: true })
    // Templates are 32-D Float32Arrays; when serialised they become long
    // number arrays. Even for a small dim (>= 8 in the guard), the report
    // must not carry them. The guard flag is the primary signal, but we
    // also check that no long numeric arrays appear inside rows.
    const parsed = JSON.parse(json) as { rows: Array<Record<string, unknown>> }
    for (const row of parsed.rows) {
      for (const value of Object.values(row)) {
        if (Array.isArray(value) && value.every((v) => typeof v === 'number')) {
          expect(value.length).toBeLessThan(8)
        }
      }
    }
  })

  it('all adapters have the four expected profile ids', () => {
    expect(manualBaselineAdapter.profileId).toBe('manual_baseline')
    expect(hashEmbeddingStubAdapter.profileId).toBe('hash_embedding_stub')
    expect(enrollmentAggStubAdapter.profileId).toBe('enrollment_agg_stub')
    expect(realModelStubAdapter.profileId).toBe('real_model_shipped')
  })
})
