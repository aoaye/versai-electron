import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  evaluateDiarizationGates,
  type DiarizationCapabilityPolicy,
  type DiarizationGateReportLike,
  type DiarizationThresholds
} from '../../../tests/harnesses/speakerDiarization/diarizationGates'

const policyPath = join(
  __dirname,
  '../../../scripts/diarization-benchmark/capability-policy.v1.json'
)
const thresholdsPath = join(__dirname, '../../../scripts/diarization-benchmark/thresholds.v1.json')

function loadPolicy(): DiarizationCapabilityPolicy {
  return JSON.parse(readFileSync(policyPath, 'utf8')) as DiarizationCapabilityPolicy
}

function loadThresholds(): DiarizationThresholds {
  return JSON.parse(readFileSync(thresholdsPath, 'utf8')) as DiarizationThresholds
}

function baseReport(overrides: Partial<DiarizationGateReportLike> = {}): DiarizationGateReportLike {
  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      platform: 'linux',
      modelId: 'none-shipped',
      dimension: 0
    },
    privacy: {
      forbidAudioOffDevice: true,
      forbidEmbeddingOffDevice: true,
      requiresRetainedRecordingOptIn: true,
      liveDiarizationAllowed: false,
      leakGuardTripped: false
    },
    allocation: {
      forbidRendererOrLiveExecution: true,
      maxSpeakersObserved: 4,
      attemptedRendererOrLiveExecution: false
    },
    rows: [
      {
        profileId: 'manual_baseline',
        status: 'ok',
        der: 0,
        confusion: 0,
        overlapMissRate: 0.1,
        unknownRate: 0,
        abstentionOnNonSpeech: 0.98,
        alignmentErrorMs: 0,
        processingLatencyMsPerAudioSecP95: 1,
        rssBytes: 1_500_000,
        diskBytes: 1_000,
        packageDeltaBytes: 0,
        sessionsScored: 12,
        breakdowns: []
      },
      {
        profileId: 'energy_vad_heuristic',
        status: 'DEFER',
        der: 0.6,
        confusion: 0.6,
        overlapMissRate: 1,
        unknownRate: 0.5,
        abstentionOnNonSpeech: 0.5,
        alignmentErrorMs: 200,
        processingLatencyMsPerAudioSecP95: 3,
        rssBytes: 1_500_000,
        diskBytes: 1_000,
        packageDeltaBytes: 0,
        sessionsScored: 12,
        breakdowns: [],
        unavailableReason: 'VAD-only'
      },
      {
        profileId: 'agglomerative_local_stub',
        status: 'DEFER',
        der: 0.4,
        confusion: 0.4,
        overlapMissRate: 0.5,
        unknownRate: 0,
        abstentionOnNonSpeech: 1,
        alignmentErrorMs: 0,
        processingLatencyMsPerAudioSecP95: 5,
        rssBytes: 2_000_000,
        diskBytes: 2_000,
        packageDeltaBytes: 0,
        sessionsScored: 12,
        breakdowns: [],
        unavailableReason: 'stub'
      },
      {
        profileId: 'real_model_shipped',
        status: 'UNAVAILABLE',
        der: null,
        confusion: null,
        overlapMissRate: null,
        unknownRate: null,
        abstentionOnNonSpeech: null,
        alignmentErrorMs: null,
        processingLatencyMsPerAudioSecP95: null,
        rssBytes: null,
        diskBytes: null,
        packageDeltaBytes: null,
        sessionsScored: 0,
        breakdowns: [],
        unavailableReason: 'no model'
      }
    ],
    ...overrides
  }
}

describe('evaluateDiarizationGates (VRS-275)', () => {
  it('PASSes manual_baseline; DEFERs stubs; UNAVAILABLE real model', () => {
    const evaluation = evaluateDiarizationGates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    expect(byId.manual_baseline).toBe('PASS')
    expect(byId.energy_vad_heuristic).toBe('DEFER')
    expect(byId.agglomerative_local_stub).toBe('DEFER')
    expect(byId.real_model_shipped).toBe('UNAVAILABLE')
    expect(evaluation.privacyOk).toBe(true)
    expect(evaluation.allocationOk).toBe(true)
    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.selectedProfile).toBe('manual_baseline')
    expect(evaluation.manualAssignmentFallback).toBe('manual_baseline')
  })

  it('exits non-zero when the shipped manual_baseline drops below floors', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'manual_baseline' ? { ...row, der: 0.5, confusion: 0.5 } : row
    )
    const evaluation = evaluateDiarizationGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(
      evaluation.capabilities.find((row) => row.capability === 'manual_baseline')?.decision
    ).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('exits non-zero when the harness reports live diarization allowed', () => {
    const evaluation = evaluateDiarizationGates({
      report: baseReport({
        privacy: {
          forbidAudioOffDevice: true,
          forbidEmbeddingOffDevice: true,
          requiresRetainedRecordingOptIn: true,
          liveDiarizationAllowed: true,
          leakGuardTripped: false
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
    const evaluation = evaluateDiarizationGates({
      report: baseReport({
        privacy: {
          forbidAudioOffDevice: true,
          forbidEmbeddingOffDevice: true,
          requiresRetainedRecordingOptIn: true,
          liveDiarizationAllowed: false,
          leakGuardTripped: true
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.privacyOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/leak guard/i)
  })

  it('exits non-zero when the harness attempts renderer/Live execution', () => {
    const evaluation = evaluateDiarizationGates({
      report: baseReport({
        allocation: {
          forbidRendererOrLiveExecution: true,
          maxSpeakersObserved: 4,
          attemptedRendererOrLiveExecution: true
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.allocationOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('rejects fabricated PASS on real_model_shipped', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'real_model_shipped'
        ? {
            ...row,
            status: 'ok' as const,
            der: 0,
            confusion: 0,
            overlapMissRate: 0,
            unknownRate: 0,
            abstentionOnNonSpeech: 1,
            alignmentErrorMs: 0,
            processingLatencyMsPerAudioSecP95: 1,
            rssBytes: 1,
            diskBytes: 1,
            packageDeltaBytes: 1,
            sessionsScored: 12
          }
        : row
    )
    const evaluation = evaluateDiarizationGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.join('|')).toMatch(/real_model_shipped/)
  })

  it('rejects fabricated PASS on energy_vad_heuristic and agglomerative stub', () => {
    for (const profile of ['energy_vad_heuristic', 'agglomerative_local_stub'] as const) {
      const report = baseReport()
      report.rows = report.rows.map((row) =>
        row.profileId === profile
          ? {
              ...row,
              status: 'ok' as const,
              der: 0,
              confusion: 0,
              overlapMissRate: 0,
              unknownRate: 0,
              abstentionOnNonSpeech: 1,
              alignmentErrorMs: 0,
              processingLatencyMsPerAudioSecP95: 1
            }
          : row
      )
      const evaluation = evaluateDiarizationGates({
        report,
        policy: loadPolicy(),
        thresholds: loadThresholds()
      })
      // Adapter status='ok' with a DEFER policy must resolve to BLOCKED (policy override) or fabricated exit reason.
      const row = evaluation.capabilities.find((r) => r.capability === profile)
      expect(row?.decision).not.toBe('PASS')
    }
  })
})
