/**
 * Post-service speaker recognition covering-matrix harness (VRS-279).
 *
 * The harness:
 *   1. builds (or accepts) the synthetic corpus,
 *   2. runs enrol → score → deleteTemplate on each adapter,
 *   3. computes FAR/FRR/EER/top-k/open-set/calibration/drift + resource
 *      metrics via `scoring.ts`,
 *   4. assembles a `SpeakerRecognitionGateReportLike` payload consumed by
 *      the shared gate evaluator.
 *
 * Templates never leave adapter memory: after every adapter finishes, the
 * harness calls `deleteAllTemplates()` and asserts `templatesEmpty()`
 * before writing any report. The final JSON is scanned for large numeric
 * arrays and the guard flips `templateVectorLeakedInReport` if any is
 * found.
 */

import {
  SELECTED_SPEAKER_RECOGNITION_PROFILE,
  SPEAKER_RECOGNITION_ALLOCATION_POLICY,
  SPEAKER_RECOGNITION_PRIVACY_POLICY
} from '../../../src/shared/speakerRecognition/recognitionProfile'
import type {
  SpeakerRecognitionAdapterReportRow,
  SpeakerRecognitionGateReportLike
} from '../../../tests/harnesses/speakerRecognition/recognitionGates/types'
import {
  enrollmentAggStubAdapter,
  hashEmbeddingStubAdapter,
  manualBaselineAdapter,
  realModelStubAdapter,
  type RecognitionAdapter
} from './adapters/index'
import {
  buildSyntheticCorpus,
  type RecognitionEnrollmentSample,
  type RecognitionSyntheticCorpus
} from './corpus'
import { installLeakGuard, leakGuardTripped, reportExfilAttempt } from './privacy/leakGuard'
import { summarizeAdapter, type ScoredTrial } from './scoring'
import { renderAttackSurfaceMarkdown } from './attackSurface'

export const DEFAULT_ADAPTERS: readonly RecognitionAdapter[] = [
  manualBaselineAdapter,
  hashEmbeddingStubAdapter,
  enrollmentAggStubAdapter,
  realModelStubAdapter
]

export interface HarnessOptions {
  readonly adapters?: readonly RecognitionAdapter[]
  readonly corpus?: RecognitionSyntheticCorpus
  readonly fixturePath?: string
  readonly topK?: number
  /** Test hook: skip installing the network leak guard (default false). */
  readonly skipLeakGuardInstall?: boolean
}

export interface HarnessOutput {
  readonly report: SpeakerRecognitionGateReportLike
  readonly corpus: RecognitionSyntheticCorpus
  readonly json: string
  readonly markdown: string
}

function groupEnrolmentsBySpeaker(
  corpus: RecognitionSyntheticCorpus
): Map<string, RecognitionEnrollmentSample[]> {
  const out = new Map<string, RecognitionEnrollmentSample[]>()
  for (const sample of corpus.enrollment) {
    const arr = out.get(sample.speakerId) ?? []
    arr.push(sample)
    out.set(sample.speakerId, arr)
  }
  return out
}

/**
 * Recursive scan for large numeric arrays inside a JSON-serialisable value.
 * Templates (Float32 vectors of dim 32) would trigger this. Returns true
 * if a suspect array is found so the caller can flip the report flag.
 */
function reportContainsTemplateVector(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (Array.isArray(value)) {
    if (value.length >= 8 && value.every((v) => typeof v === 'number')) return true
    for (const item of value) {
      if (reportContainsTemplateVector(item)) return true
    }
    return false
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (reportContainsTemplateVector(v)) return true
    }
  }
  return false
}

export async function runRecognitionHarness(options: HarnessOptions = {}): Promise<HarnessOutput> {
  if (!options.skipLeakGuardInstall) {
    installLeakGuard()
  }
  const corpus = options.corpus ?? buildSyntheticCorpus()
  const adapters = options.adapters ?? DEFAULT_ADAPTERS
  const topK = options.topK ?? 5

  const enrolmentsBySpeaker = groupEnrolmentsBySpeaker(corpus)
  const enrolledSpeakerIds = [...corpus.enrolledSpeakers]

  const rows: SpeakerRecognitionAdapterReportRow[] = []
  let maxEnrolledSpeakersObserved = 0
  let totalTrialsObserved = 0

  for (const adapter of adapters) {
    // Enrol
    let enrolledForThisAdapter = 0
    if (adapter.declaredStatus !== 'UNAVAILABLE' && adapter.declaredStatus !== 'BLOCKED') {
      for (const speakerId of enrolledSpeakerIds) {
        const samples = enrolmentsBySpeaker.get(speakerId) ?? []
        await adapter.enroll(speakerId, samples)
        enrolledForThisAdapter += 1
      }
    }
    maxEnrolledSpeakersObserved = Math.max(maxEnrolledSpeakersObserved, enrolledForThisAdapter)

    // Score
    const scored: ScoredTrial[] = []
    if (adapter.declaredStatus !== 'UNAVAILABLE' && adapter.declaredStatus !== 'BLOCKED') {
      for (const trial of corpus.trials) {
        const t0 = performance.now()
        const result = await adapter.score(trial, { topK, enrolledSpeakerIds })
        const processingMs = performance.now() - t0
        scored.push({ trial, result, processingMs })
        totalTrialsObserved += 1
      }
    }

    // Capture runtime snapshot before deletion so rss/disk peaks are
    // preserved; then drop templates and assert the cache is empty. The
    // summarised row records `templatesDeletedAfterRun` as an evaluator
    // assertion, not an adapter self-report.
    const runtimeSnapshot = adapter.runtimeSnapshot()
    adapter.deleteAllTemplates()
    const emptied = adapter.templatesEmpty()
    if (!emptied) {
      reportExfilAttempt(`${adapter.profileId} did not drop templates on deleteAllTemplates()`)
    }

    rows.push(
      summarizeAdapter(adapter, {
        profileId: adapter.profileId,
        scored,
        enrolledSpeakers: enrolledForThisAdapter,
        runtimeSnapshot,
        templatesDeletedAfterRun: emptied
      })
    )
  }

  const report: SpeakerRecognitionGateReportLike = {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: options.fixturePath ?? 'fixtures/synthetic-corpus.v1.json',
      platform: process.platform,
      modelId: 'none-shipped',
      dimension: corpus.embeddingDim
    },
    privacy: {
      forbidAudioOffDevice: SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidAudioOffDevice,
      forbidEmbeddingOffDevice: SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidEmbeddingOffDevice,
      forbidTemplateOffDevice: SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidTemplateOffDevice,
      forbidTemplateInTelemetryOrExport:
        SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidTemplateInTelemetryOrExport,
      requiresVoiceEnrollmentConsent:
        SPEAKER_RECOGNITION_PRIVACY_POLICY.requiresVoiceEnrollmentConsent,
      requiresRetainedRecordingOptIn:
        SPEAKER_RECOGNITION_PRIVACY_POLICY.requiresRetainedRecordingOptIn,
      liveRecognitionAllowed: SPEAKER_RECOGNITION_PRIVACY_POLICY.liveRecognition.allowed,
      leakGuardTripped: leakGuardTripped(),
      templateVectorLeakedInReport: false
    },
    allocation: {
      forbidRendererOrLiveExecution:
        SPEAKER_RECOGNITION_ALLOCATION_POLICY.forbidRendererOrLiveExecution,
      maxEnrolledSpeakersObserved,
      totalTrialsObserved,
      attemptedRendererOrLiveExecution: false
    },
    rows
  }

  // Post-serialisation guard: scan the report shape (minus this flag) for a
  // large numeric array. If we find one, flip the flag so the gate evaluator
  // rejects the run.
  const scanTarget = {
    ...report,
    privacy: { ...report.privacy, templateVectorLeakedInReport: false }
  }
  const leaked = reportContainsTemplateVector(scanTarget.rows)
  const guardedReport: SpeakerRecognitionGateReportLike = {
    ...report,
    privacy: {
      ...report.privacy,
      leakGuardTripped: leakGuardTripped(),
      templateVectorLeakedInReport: leaked
    }
  }

  const json = `${JSON.stringify(guardedReport, null, 2)}\n`
  const markdown = renderMarkdown(guardedReport)
  return { report: guardedReport, corpus, json, markdown }
}

function fmt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return typeof value === 'number' ? value.toFixed(3) : String(value)
}

function renderMarkdown(report: SpeakerRecognitionGateReportLike): string {
  const lines: string[] = [
    '# Post-service speaker recognition harness report (VRS-279)',
    '',
    `- Evidence: ${report.evidenceDesignation}`,
    `- Platform: ${report.configuration.platform}`,
    `- Selected profile: ${SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile}`,
    `- Recognition capability: ${SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability}`,
    `- Manual assignment fallback: ${SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback}`,
    `- Live recognition allowed: ${SELECTED_SPEAKER_RECOGNITION_PROFILE.privacy.liveRecognition.allowed}`,
    '',
    '| Profile | Status | FAR | FRR | EER | Top1 | Top5 | UnkRej | UnkFA | Cal | Drift | p95 ms/s | Enrolled | Trials |',
    '| ------- | ------ | --- | --- | --- | ---- | ---- | ------ | ----- | --- | ----- | -------- | -------- | ------ |'
  ]
  for (const row of report.rows) {
    lines.push(
      `| ${row.profileId} | ${row.status} | ${fmt(row.far)} | ${fmt(row.frr)} | ${fmt(row.eer)} | ${fmt(row.top1)} | ${fmt(row.top5)} | ${fmt(row.openSetUnknownReject)} | ${fmt(row.openSetUnknownFalseAccept)} | ${fmt(row.calibrationError)} | ${fmt(row.sessionDrift)} | ${fmt(row.processingLatencyMsPerAudioSecP95)} | ${row.enrolledSpeakers} | ${row.trialsScored} |`
    )
  }
  lines.push('')
  lines.push('## Privacy / allocation')
  lines.push('')
  lines.push(`- forbidAudioOffDevice: ${report.privacy.forbidAudioOffDevice}`)
  lines.push(`- forbidEmbeddingOffDevice: ${report.privacy.forbidEmbeddingOffDevice}`)
  lines.push(`- forbidTemplateOffDevice: ${report.privacy.forbidTemplateOffDevice}`)
  lines.push(
    `- forbidTemplateInTelemetryOrExport: ${report.privacy.forbidTemplateInTelemetryOrExport}`
  )
  lines.push(`- requiresVoiceEnrollmentConsent: ${report.privacy.requiresVoiceEnrollmentConsent}`)
  lines.push(`- requiresRetainedRecordingOptIn: ${report.privacy.requiresRetainedRecordingOptIn}`)
  lines.push(`- liveRecognitionAllowed: ${report.privacy.liveRecognitionAllowed}`)
  lines.push(`- leakGuardTripped: ${report.privacy.leakGuardTripped}`)
  lines.push(`- templateVectorLeakedInReport: ${report.privacy.templateVectorLeakedInReport}`)
  lines.push(`- forbidRendererOrLiveExecution: ${report.allocation.forbidRendererOrLiveExecution}`)
  lines.push(`- maxEnrolledSpeakersObserved: ${report.allocation.maxEnrolledSpeakersObserved}`)
  lines.push(`- totalTrialsObserved: ${report.allocation.totalTrialsObserved}`)
  lines.push(
    `- attemptedRendererOrLiveExecution: ${report.allocation.attemptedRendererOrLiveExecution}`
  )
  lines.push('')
  lines.push(renderAttackSurfaceMarkdown())
  return `${lines.join('\n')}\n`
}
