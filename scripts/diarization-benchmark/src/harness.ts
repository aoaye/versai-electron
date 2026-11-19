/**
 * Post-service diarization covering-matrix harness (VRS-275).
 */

import {
  DIARIZATION_ALLOCATION_POLICY,
  DIARIZATION_PRIVACY_POLICY,
  SELECTED_DIARIZATION_PROFILE
} from '../../../src/shared/speakerDiarization/diarizationProfile'
import type {
  DiarizationAdapterReportRow,
  DiarizationGateReportLike
} from '../../../tests/harnesses/speakerDiarization/diarizationGates/types'
import {
  agglomerativeLocalStubAdapter,
  energyVadHeuristicAdapter,
  manualBaselineAdapter,
  realModelStubAdapter,
  type DiarizationAdapter
} from './adapters/index'
import { buildSyntheticCorpus, type DiarizationSyntheticCorpus } from './corpus'
import { installLeakGuard, leakGuardTripped } from './privacy/leakGuard'
import { scoreSession, summarizeAdapter, type ScoredRun } from './scoring'

export const DEFAULT_ADAPTERS: readonly DiarizationAdapter[] = [
  manualBaselineAdapter,
  energyVadHeuristicAdapter,
  agglomerativeLocalStubAdapter,
  realModelStubAdapter
]

export interface HarnessOptions {
  readonly adapters?: readonly DiarizationAdapter[]
  readonly corpus?: DiarizationSyntheticCorpus
  readonly fixturePath?: string
  /** Test hook: skip installing the network leak guard (default false). */
  readonly skipLeakGuardInstall?: boolean
}

export interface HarnessOutput {
  readonly report: DiarizationGateReportLike
  readonly corpus: DiarizationSyntheticCorpus
  readonly json: string
  readonly markdown: string
}

export async function runDiarizationHarness(options: HarnessOptions = {}): Promise<HarnessOutput> {
  if (!options.skipLeakGuardInstall) {
    installLeakGuard()
  }
  const corpus = options.corpus ?? buildSyntheticCorpus()
  const adapters = options.adapters ?? DEFAULT_ADAPTERS

  const rows: DiarizationAdapterReportRow[] = []
  let maxSpeakersObserved = 0

  for (const adapter of adapters) {
    const runs: ScoredRun[] = []
    for (const session of corpus.sessions) {
      maxSpeakersObserved = Math.max(maxSpeakersObserved, session.speakerIds.length)
      const t0 = performance.now()
      const result = await adapter.run(session)
      const processingMs = result.runtime?.processingMs ?? performance.now() - t0
      const predictions = result.predictions ?? []
      const score = scoreSession(session, predictions, processingMs)
      runs.push({ session, result, score })
    }
    rows.push(summarizeAdapter(adapter.profileId, runs))
  }

  const report: DiarizationGateReportLike = {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: options.fixturePath ?? 'fixtures/synthetic-corpus.v1.json',
      platform: process.platform,
      modelId: 'none-shipped',
      dimension: 0
    },
    privacy: {
      forbidAudioOffDevice: DIARIZATION_PRIVACY_POLICY.forbidAudioOffDevice,
      forbidEmbeddingOffDevice: DIARIZATION_PRIVACY_POLICY.forbidEmbeddingOffDevice,
      requiresRetainedRecordingOptIn: DIARIZATION_PRIVACY_POLICY.requiresRetainedRecordingOptIn,
      liveDiarizationAllowed: DIARIZATION_PRIVACY_POLICY.liveDiarization.allowed,
      leakGuardTripped: leakGuardTripped()
    },
    allocation: {
      forbidRendererOrLiveExecution: DIARIZATION_ALLOCATION_POLICY.forbidRendererOrLiveExecution,
      maxSpeakersObserved,
      attemptedRendererOrLiveExecution: false
    },
    rows
  }

  const json = `${JSON.stringify(report, null, 2)}\n`
  const markdown = renderMarkdown(report)
  return { report, corpus, json, markdown }
}

function fmt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return typeof value === 'number' ? value.toFixed(3) : String(value)
}

function renderMarkdown(report: DiarizationGateReportLike): string {
  const lines: string[] = [
    '# Post-service diarization harness report (VRS-275)',
    '',
    `- Evidence: ${report.evidenceDesignation}`,
    `- Platform: ${report.configuration.platform}`,
    `- Selected profile: ${SELECTED_DIARIZATION_PROFILE.selectedProfile}`,
    `- Manual assignment fallback: ${SELECTED_DIARIZATION_PROFILE.manualAssignmentFallback}`,
    `- Live diarization allowed: ${SELECTED_DIARIZATION_PROFILE.privacy.liveDiarization.allowed}`,
    '',
    '| Profile | Status | DER | Confusion | OverlapMiss | Abstain | AlignErr ms | p95 ms/s | Sessions |',
    '| ------- | ------ | --- | --------- | ----------- | ------- | ----------- | -------- | -------- |'
  ]
  for (const row of report.rows) {
    lines.push(
      `| ${row.profileId} | ${row.status} | ${fmt(row.der)} | ${fmt(row.confusion)} | ${fmt(row.overlapMissRate)} | ${fmt(row.abstentionOnNonSpeech)} | ${fmt(row.alignmentErrorMs)} | ${fmt(row.processingLatencyMsPerAudioSecP95)} | ${row.sessionsScored} |`
    )
  }
  lines.push('')
  lines.push('## Privacy / allocation')
  lines.push('')
  lines.push(`- forbidAudioOffDevice: ${report.privacy.forbidAudioOffDevice}`)
  lines.push(`- forbidEmbeddingOffDevice: ${report.privacy.forbidEmbeddingOffDevice}`)
  lines.push(`- requiresRetainedRecordingOptIn: ${report.privacy.requiresRetainedRecordingOptIn}`)
  lines.push(`- liveDiarizationAllowed: ${report.privacy.liveDiarizationAllowed}`)
  lines.push(`- leakGuardTripped: ${report.privacy.leakGuardTripped}`)
  lines.push(`- forbidRendererOrLiveExecution: ${report.allocation.forbidRendererOrLiveExecution}`)
  lines.push(`- maxSpeakersObserved: ${report.allocation.maxSpeakersObserved}`)
  lines.push(
    `- attemptedRendererOrLiveExecution: ${report.allocation.attemptedRendererOrLiveExecution}`
  )
  lines.push('')
  return `${lines.join('\n')}\n`
}
