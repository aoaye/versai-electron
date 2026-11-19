import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  evaluateRecognitionGates,
  type SpeakerRecognitionCapabilityPolicy,
  type SpeakerRecognitionGateReportLike,
  type SpeakerRecognitionThresholds
} from '../../../tests/harnesses/speakerRecognition/recognitionGates'

const policyPath = join(
  __dirname,
  '../../../scripts/recognition-benchmark/capability-policy.v1.json'
)
const thresholdsPath = join(__dirname, '../../../scripts/recognition-benchmark/thresholds.v1.json')

function loadPolicy(): SpeakerRecognitionCapabilityPolicy {
  return JSON.parse(readFileSync(policyPath, 'utf8')) as SpeakerRecognitionCapabilityPolicy
}

function loadThresholds(): SpeakerRecognitionThresholds {
  return JSON.parse(readFileSync(thresholdsPath, 'utf8')) as SpeakerRecognitionThresholds
}

function baseReport(
  overrides: Partial<SpeakerRecognitionGateReportLike> = {}
): SpeakerRecognitionGateReportLike {
  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      platform: 'linux',
      modelId: 'none-shipped',
      dimension: 32
    },
    privacy: {
      forbidAudioOffDevice: true,
      forbidEmbeddingOffDevice: true,
      forbidTemplateOffDevice: true,
      forbidTemplateInTelemetryOrExport: true,
      requiresVoiceEnrollmentConsent: true,
      requiresRetainedRecordingOptIn: true,
      liveRecognitionAllowed: false,
      leakGuardTripped: false,
      templateVectorLeakedInReport: false
    },
    allocation: {
      forbidRendererOrLiveExecution: true,
      maxEnrolledSpeakersObserved: 8,
      totalTrialsObserved: 224,
      attemptedRendererOrLiveExecution: false
    },
    rows: [
      {
        profileId: 'manual_baseline',
        status: 'ok',
        far: 0,
        frr: 0,
        eer: 0,
        top1: 1,
        top5: 1,
        openSetUnknownReject: 1,
        openSetUnknownFalseAccept: 0,
        calibrationError: 0,
        sessionDrift: 0,
        processingLatencyMsPerAudioSecP95: 5,
        rssBytes: 1_500_000,
        diskBytes: 512,
        packageDeltaBytes: 0,
        enrolledSpeakers: 8,
        trialsScored: 224,
        templatesDeletedAfterRun: true,
        breakdowns: []
      },
      {
        profileId: 'hash_embedding_stub',
        status: 'DEFER',
        far: 0.4,
        frr: 0.4,
        eer: 0.4,
        top1: 0.5,
        top5: 0.7,
        openSetUnknownReject: 0.5,
        openSetUnknownFalseAccept: 0.5,
        calibrationError: 0.3,
        sessionDrift: 0.4,
        processingLatencyMsPerAudioSecP95: 20,
        rssBytes: 2_000_000,
        diskBytes: 2_000,
        packageDeltaBytes: 0,
        enrolledSpeakers: 8,
        trialsScored: 224,
        templatesDeletedAfterRun: true,
        breakdowns: [],
        unavailableReason: 'hash stub'
      },
      {
        profileId: 'enrollment_agg_stub',
        status: 'DEFER',
        far: 0.3,
        frr: 0.4,
        eer: 0.35,
        top1: 0.5,
        top5: 0.7,
        openSetUnknownReject: 0.5,
        openSetUnknownFalseAccept: 0.5,
        calibrationError: 0.3,
        sessionDrift: 0.4,
        processingLatencyMsPerAudioSecP95: 20,
        rssBytes: 2_500_000,
        diskBytes: 2_000,
        packageDeltaBytes: 0,
        enrolledSpeakers: 8,
        trialsScored: 224,
        templatesDeletedAfterRun: true,
        breakdowns: [],
        unavailableReason: 'centroid stub'
      },
      {
        profileId: 'real_model_shipped',
        status: 'UNAVAILABLE',
        far: null,
        frr: null,
        eer: null,
        top1: null,
        top5: null,
        openSetUnknownReject: null,
        openSetUnknownFalseAccept: null,
        calibrationError: null,
        sessionDrift: null,
        processingLatencyMsPerAudioSecP95: null,
        rssBytes: null,
        diskBytes: null,
        packageDeltaBytes: null,
        enrolledSpeakers: 0,
        trialsScored: 0,
        templatesDeletedAfterRun: true,
        breakdowns: [],
        unavailableReason: 'no model shipped'
      }
    ],
    ...overrides
  }
}

describe('evaluateRecognitionGates (VRS-279)', () => {
  it('PASSes manual_baseline; DEFERs stubs; UNAVAILABLE real model', () => {
    const evaluation = evaluateRecognitionGates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    expect(byId.manual_baseline).toBe('PASS')
    expect(byId.hash_embedding_stub).toBe('DEFER')
    expect(byId.enrollment_agg_stub).toBe('DEFER')
    expect(byId.real_model_shipped).toBe('UNAVAILABLE')
    expect(evaluation.privacyOk).toBe(true)
    expect(evaluation.allocationOk).toBe(true)
    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.selectedProfile).toBe('manual_baseline')
    expect(evaluation.recognitionCapability).toBe('BLOCKED')
    expect(evaluation.manualAssignmentFallback).toBe('manual_baseline')
  })

  it('exits non-zero when manual_baseline drops below FAR floor', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'manual_baseline' ? { ...row, far: 0.5 } : row
    )
    const evaluation = evaluateRecognitionGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(
      evaluation.capabilities.find((row) => row.capability === 'manual_baseline')?.decision
    ).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('exits non-zero when manual_baseline drops below top1 floor', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'manual_baseline' ? { ...row, top1: 0.5 } : row
    )
    const evaluation = evaluateRecognitionGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    const manual = evaluation.capabilities.find((c) => c.capability === 'manual_baseline')
    expect(manual?.decision).toBe('BLOCKED')
    expect(manual?.evidence.join('|')).toMatch(/top1/i)
  })

  it('exits non-zero when manual_baseline session drift is non-zero', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'manual_baseline' ? { ...row, sessionDrift: 0.2 } : row
    )
    const evaluation = evaluateRecognitionGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    const manual = evaluation.capabilities.find((c) => c.capability === 'manual_baseline')
    expect(manual?.decision).toBe('BLOCKED')
    expect(manual?.evidence.join('|')).toMatch(/drift/i)
  })

  it('exits non-zero when the harness reports live recognition allowed', () => {
    const evaluation = evaluateRecognitionGates({
      report: baseReport({
        privacy: {
          forbidAudioOffDevice: true,
          forbidEmbeddingOffDevice: true,
          forbidTemplateOffDevice: true,
          forbidTemplateInTelemetryOrExport: true,
          requiresVoiceEnrollmentConsent: true,
          requiresRetainedRecordingOptIn: true,
          liveRecognitionAllowed: true,
          leakGuardTripped: false,
          templateVectorLeakedInReport: false
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.privacyOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/live/i)
  })

  it('exits non-zero when the leak guard tripped', () => {
    const evaluation = evaluateRecognitionGates({
      report: baseReport({
        privacy: {
          forbidAudioOffDevice: true,
          forbidEmbeddingOffDevice: true,
          forbidTemplateOffDevice: true,
          forbidTemplateInTelemetryOrExport: true,
          requiresVoiceEnrollmentConsent: true,
          requiresRetainedRecordingOptIn: true,
          liveRecognitionAllowed: false,
          leakGuardTripped: true,
          templateVectorLeakedInReport: false
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.privacyOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/leak guard/i)
  })

  it('exits non-zero when the report leaks a template vector', () => {
    const evaluation = evaluateRecognitionGates({
      report: baseReport({
        privacy: {
          forbidAudioOffDevice: true,
          forbidEmbeddingOffDevice: true,
          forbidTemplateOffDevice: true,
          forbidTemplateInTelemetryOrExport: true,
          requiresVoiceEnrollmentConsent: true,
          requiresRetainedRecordingOptIn: true,
          liveRecognitionAllowed: false,
          leakGuardTripped: false,
          templateVectorLeakedInReport: true
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.privacyOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/template vector/i)
  })

  it('exits non-zero when the harness attempts renderer/Live execution', () => {
    const evaluation = evaluateRecognitionGates({
      report: baseReport({
        allocation: {
          forbidRendererOrLiveExecution: true,
          maxEnrolledSpeakersObserved: 8,
          totalTrialsObserved: 224,
          attemptedRendererOrLiveExecution: true
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.allocationOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('exits non-zero when the harness leaves templates behind', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'manual_baseline' ? { ...row, templatesDeletedAfterRun: false } : row
    )
    const evaluation = evaluateRecognitionGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    const manual = evaluation.capabilities.find((c) => c.capability === 'manual_baseline')
    expect(manual?.decision).toBe('BLOCKED')
    expect(manual?.evidence.join('|')).toMatch(/deleteTemplate/i)
  })

  it('rejects fabricated PASS on real_model_shipped', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'real_model_shipped'
        ? {
            ...row,
            status: 'ok' as const,
            far: 0,
            frr: 0,
            eer: 0,
            top1: 1,
            top5: 1,
            openSetUnknownReject: 1,
            openSetUnknownFalseAccept: 0,
            calibrationError: 0,
            sessionDrift: 0,
            processingLatencyMsPerAudioSecP95: 1,
            rssBytes: 1,
            diskBytes: 1,
            packageDeltaBytes: 1,
            trialsScored: 224
          }
        : row
    )
    const evaluation = evaluateRecognitionGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/real_model_shipped/)
  })

  it('rejects fabricated PASS on hash and enrollment aggregation stubs', () => {
    for (const profile of ['hash_embedding_stub', 'enrollment_agg_stub'] as const) {
      const report = baseReport()
      report.rows = report.rows.map((row) =>
        row.profileId === profile
          ? {
              ...row,
              status: 'ok' as const,
              far: 0,
              frr: 0,
              eer: 0,
              top1: 1,
              top5: 1,
              openSetUnknownReject: 1,
              openSetUnknownFalseAccept: 0,
              calibrationError: 0,
              sessionDrift: 0,
              processingLatencyMsPerAudioSecP95: 1
            }
          : row
      )
      const evaluation = evaluateRecognitionGates({
        report,
        policy: loadPolicy(),
        thresholds: loadThresholds()
      })
      const row = evaluation.capabilities.find((r) => r.capability === profile)
      expect(row?.decision).not.toBe('PASS')
      expect(evaluation.exitNonZero).toBe(true)
      expect(evaluation.exitReasons.join('|')).toMatch(
        new RegExp(`${profile}.*fabricated|${profile}.*ok/PASS`, 'i')
      )
    }
  })

  it('reports policy/constant drift when selectedDefault diverges', () => {
    const policy = loadPolicy()
    const drifted: SpeakerRecognitionCapabilityPolicy = {
      ...policy,
      selectedDefault: {
        ...policy.selectedDefault,
        profile: 'hash_embedding_stub'
      }
    }
    const evaluation = evaluateRecognitionGates({
      report: baseReport(),
      policy: drifted,
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/SELECTED_SPEAKER_RECOGNITION_PROFILE/)
  })

  it('reports drift when policy recognitionCapability diverges', () => {
    const policy = loadPolicy()
    const drifted: SpeakerRecognitionCapabilityPolicy = {
      ...policy,
      selectedDefault: {
        ...policy.selectedDefault,
        recognitionCapability: 'SUGGESTION_ONLY'
      }
    }
    const evaluation = evaluateRecognitionGates({
      report: baseReport(),
      policy: drifted,
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/recognitionCapability/)
  })
})
