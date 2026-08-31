import { buildLyricsSlidesAndTracking } from '../buildLyricTrackingDocument'
import { createLexicalBaselineTracker } from './lexicalBaselineTracker'
import { aggregateMetrics, scoreCase } from './intervalMetrics'
import { buildReportPayload, formatMarkdownReport, stableStringify } from './report'
import { buildSyntheticCorpus } from './fixtures/syntheticCorpus'
import { replayFixtureCase } from './virtualClockRunner'
import type {
  LyricFollowingFixtureBundle,
  LyricFollowingMetrics,
  LyricFollowingReport
} from './types'

export interface RunHarnessOptions {
  fixture?: LyricFollowingFixtureBundle
  fixturePath?: string
  trackerId?: string
}

export interface RunHarnessResult {
  report: LyricFollowingReport
  markdown: string
  json: string
}

export function runLyricFollowingHarness(options: RunHarnessOptions = {}): RunHarnessResult {
  const bundle = options.fixture ?? buildSyntheticCorpus()
  const trackerId = options.trackerId ?? 'lexical-baseline-v1'
  const tracker = createLexicalBaselineTracker()
  const metrics: LyricFollowingMetrics[] = []

  for (const fixtureCase of bundle.cases) {
    const replay = replayFixtureCase(fixtureCase, tracker)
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
    aggregate: aggregateMetrics(metrics)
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
