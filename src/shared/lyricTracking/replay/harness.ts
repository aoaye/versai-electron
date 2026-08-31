import { buildLyricsSlidesAndTracking } from '../buildLyricTrackingDocument'
import { createLexicalBaselineTracker } from './lexicalBaselineTracker'
import { createEvidenceMatcherTracker } from './evidenceMatcherTrackerAdapter'
import { createAdaptiveLyricTrackerAdapter } from './adaptiveLyricTrackerAdapter'
import { aggregateMetrics, scoreCase } from './intervalMetrics'
import { buildReportPayload, formatMarkdownReport, stableStringify } from './report'
import { buildSyntheticCorpus } from './fixtures/syntheticCorpus'
import { replayFixtureCase } from './virtualClockRunner'
import type {
  LyricFollowingFixtureBundle,
  LyricFollowingMetrics,
  LyricFollowingReport,
  LyricFollowingTracker
} from './types'

export type LyricFollowingTrackerId =
  | 'lexical-baseline-v1'
  | 'evidence-matcher-v1'
  | 'adaptive-tracker-v1'

export interface RunHarnessOptions {
  fixture?: LyricFollowingFixtureBundle
  fixturePath?: string
  trackerId?: LyricFollowingTrackerId | string
  tracker?: LyricFollowingTracker
}

export interface RunHarnessResult {
  report: LyricFollowingReport
  markdown: string
  json: string
}

function resolveTracker(trackerId: string, tracker?: LyricFollowingTracker): LyricFollowingTracker {
  if (tracker) return tracker
  if (trackerId === 'adaptive-tracker-v1') return createAdaptiveLyricTrackerAdapter()
  if (trackerId === 'evidence-matcher-v1') return createEvidenceMatcherTracker()
  return createLexicalBaselineTracker()
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
  return sorted[index] ?? 0
}

export function runLyricFollowingHarness(options: RunHarnessOptions = {}): RunHarnessResult {
  const bundle = options.fixture ?? buildSyntheticCorpus()
  const trackerId = options.trackerId ?? 'lexical-baseline-v1'
  const tracker = resolveTracker(trackerId, options.tracker)
  const metrics: LyricFollowingMetrics[] = []
  const matchLatencies: number[] = []

  for (const fixtureCase of bundle.cases) {
    const replay = replayFixtureCase(fixtureCase, tracker)
    for (const prediction of replay.predictions) {
      matchLatencies.push(prediction.processingLatencyMs)
    }
    metrics.push(scoreCase(fixtureCase.id, replay.predictions, fixtureCase.groundTruth))
  }

  const report = buildReportPayload({
    generatedAt: '1970-01-01T00:00:00.000Z',
    configuration: {
      trackerId,
      fixturePath: options.fixturePath ?? 'synthetic-corpus',
      platform: 'node'
    },
    provenance: bundle.provenance,
    metrics,
    aggregate: {
      ...aggregateMetrics(metrics),
      matchLatencyP50Ms: percentile(matchLatencies, 0.5),
      matchLatencyP95Ms: percentile(matchLatencies, 0.95)
    }
  })

  return {
    report,
    markdown: formatMarkdownReport(report),
    json: stableStringify(report)
  }
}

export function resolveGroundTruthFromDocument(
  fixtureCase: LyricFollowingFixtureBundle['cases'][number]
): LyricFollowingFixtureBundle['cases'][number] {
  const { document } = buildLyricsSlidesAndTracking({
    lyrics: fixtureCase.song.lyrics,
    idPrefix: 'replay',
    songId: fixtureCase.song.id,
    songUpdatedAt: fixtureCase.song.updatedAt ?? '2026-01-01T00:00:00.000Z'
  })

  const lineOrder = document.slides.flatMap((slide) =>
    slide.lineIds.map((lineId) => ({
      lineId,
      slideId: slide.slideId,
      occurrenceId: slide.occurrenceId
    }))
  )

  return {
    ...fixtureCase,
    groundTruth: fixtureCase.groundTruth.map((interval) => ({
      ...interval,
      acceptable: interval.acceptable.map((pos) => {
        if (pos.lineId || pos.slideId || pos.occurrenceId) return pos
        const logicalIndex = (pos as { lineIndex?: number }).lineIndex
        if (logicalIndex === undefined) return pos
        const resolved = lineOrder[logicalIndex]
        return resolved ?? pos
      })
    }))
  }
}

export { parseFixtureBundle, FixtureValidationError } from './validateFixture'
export { stableStringify, formatMarkdownReport, buildReportPayload } from './report'
