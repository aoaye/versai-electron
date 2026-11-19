import { buildLyricsSlidesAndTracking } from '../../../../src/shared/lyricTracking/buildLyricTrackingDocument'
import { createAdaptiveLyricTrackerAdapter } from './adaptiveLyricTrackerAdapter'
import { createEvidenceMatcherTracker } from './evidenceMatcherTrackerAdapter'
import { buildSyntheticCorpus } from './fixtures/syntheticCorpus'
import { aggregateMetrics, scoreCase } from './intervalMetrics'
import { createLexicalBaselineTracker } from './lexicalBaselineTracker'
import {
  buildReportPayload,
  buildWorstCases,
  formatMarkdownReport,
  stableStringify
} from './report'
import {
  LYRIC_FOLLOWING_SEMANTICS_ID,
  type LyricFollowingFixtureBundle,
  type LyricFollowingMetrics,
  type LyricFollowingReport,
  type LyricFollowingTrackerFactory
} from './types'
import { replayFixtureCase } from './virtualClockRunner'
import { parseFixtureBundle } from './validateFixture'

export type LyricFollowingTrackerId =
  | 'lexical-baseline-v1'
  | 'evidence-matcher-v1'
  | 'adaptive-tracker-v1'

export interface LyricFollowingTrackerDescriptor {
  id: LyricFollowingTrackerId
  create: LyricFollowingTrackerFactory
}

export interface CustomLyricFollowingTrackerDescriptor {
  id: `custom:${string}`
  create: LyricFollowingTrackerFactory
}

export interface RunHarnessOptions {
  fixture?: LyricFollowingFixtureBundle
  fixturePath?: string
  trackerId?: LyricFollowingTrackerId
  trackerDescriptor?: CustomLyricFollowingTrackerDescriptor
  processingLatencyMode?: 'runtime' | 'disabled'
}

export interface RunHarnessResult {
  report: LyricFollowingReport
  markdown: string
  json: string
}

export function resolveTrackerFactory(
  trackerId: LyricFollowingTrackerId
): LyricFollowingTrackerFactory {
  if (trackerId === 'adaptive-tracker-v1') return createAdaptiveLyricTrackerAdapter
  if (trackerId === 'evidence-matcher-v1') return createEvidenceMatcherTracker
  return createLexicalBaselineTracker
}

export function resolveTrackerDescriptor(
  trackerId: LyricFollowingTrackerId
): LyricFollowingTrackerDescriptor {
  return { id: trackerId, create: resolveTrackerFactory(trackerId) }
}

export function groupMetricsByScenario(
  metrics: LyricFollowingMetrics[]
): Map<LyricFollowingMetrics['scenarioClass'], LyricFollowingMetrics[]> {
  const grouped = new Map<LyricFollowingMetrics['scenarioClass'], LyricFollowingMetrics[]>()
  for (const metric of metrics) {
    const members = grouped.get(metric.scenarioClass)
    if (members) members.push(metric)
    else grouped.set(metric.scenarioClass, [metric])
  }
  return grouped
}

export function runLyricFollowingHarness(options: RunHarnessOptions = {}): RunHarnessResult {
  const bundle = parseFixtureBundle(options.fixture ?? buildSyntheticCorpus())
  if (options.trackerId && options.trackerDescriptor) {
    throw new Error('Choose trackerId or trackerDescriptor; independent pairing is invalid')
  }
  const descriptor =
    options.trackerDescriptor ??
    resolveTrackerDescriptor(options.trackerId ?? 'lexical-baseline-v1')
  if (options.trackerDescriptor && !descriptor.id.startsWith('custom:')) {
    throw new Error('Custom tracker descriptors require a custom:* tracker ID')
  }
  const identities = new Set<object>()
  const metrics: LyricFollowingMetrics[] = []

  for (const fixtureCase of bundle.cases) {
    const tracker = descriptor.create()
    if (identities.has(tracker)) {
      throw new Error(`${fixtureCase.id}: tracker factory reused an identity`)
    }
    identities.add(tracker)
    const processingLatencyMode = options.processingLatencyMode ?? 'disabled'
    const replay = replayFixtureCase(fixtureCase, tracker, 'replay', processingLatencyMode)
    metrics.push(
      scoreCase(
        fixtureCase.id,
        fixtureCase.scenarioClass,
        replay.predictions,
        fixtureCase.groundTruth,
        { processingLatencyMode }
      )
    )
  }

  const orderedMetrics = [...metrics].sort((a, b) => a.caseId.localeCompare(b.caseId))
  const grouped = groupMetricsByScenario(orderedMetrics)
  const perScenarioClass: LyricFollowingReport['perScenarioClass'] = {}
  for (const [scenarioClass, members] of grouped) {
    perScenarioClass[scenarioClass] = aggregateMetrics(members)
  }

  const report = buildReportPayload({
    semanticsId: LYRIC_FOLLOWING_SEMANTICS_ID,
    generatedAt: '1970-01-01T00:00:00.000Z',
    evidenceDesignation:
      bundle.provenance.source === 'synthetic' ? 'synthetic-regression' : 'field-evaluation',
    configuration: {
      trackerId: descriptor.id,
      fixturePath: options.fixturePath ?? 'synthetic-corpus',
      platform: 'node'
    },
    provenance: bundle.provenance,
    metrics: orderedMetrics,
    aggregate: aggregateMetrics(orderedMetrics),
    perScenarioClass,
    worstCases: buildWorstCases(orderedMetrics)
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
      acceptable: interval.acceptable.map((position) => {
        if (position.lineId || position.slideId || position.occurrenceId) return position
        const index = (position as { lineIndex?: number }).lineIndex
        return index === undefined ? position : (lineOrder[index] ?? position)
      })
    }))
  }
}

export { parseFixtureBundle, FixtureValidationError } from './validateFixture'
export { stableStringify, formatMarkdownReport, buildReportPayload } from './report'
