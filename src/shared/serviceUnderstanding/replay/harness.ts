import { createPhaseRecognizerV1 } from '../phase/adapter'
import { createTopicDetectorV1 } from '../topic/adapter'
import { scoreExtractionCase } from './extractionMetrics'
import { buildSyntheticCorpus } from './fixtures/syntheticCorpus'
import { createHeuristicBaselineRecognizer } from './heuristicBaselineRecognizer'
import { scoreNoteEvidenceCase } from './noteEvidenceMetrics'
import { aggregatePhaseMetrics, scorePhaseCase } from './phaseMetrics'
import { buildReportPayload, formatMarkdownReport, stableStringify } from './report'
import { sampleResourceMetrics } from './resourceMetrics'
import { scoreTopicCase } from './topicMetrics'
import {
  SERVICE_UNDERSTANDING_SEMANTICS_ID,
  type ServiceUnderstandingCaseMetrics,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingRecognizerFactory,
  type ServiceUnderstandingReport
} from './types'
import { parseFixtureBundle } from './validateFixture'
import { replayFixtureCase } from './virtualClockRunner'

export type ServiceUnderstandingRecognizerId =
  | 'heuristic-baseline-v1'
  | 'phase-recognizer-v1'
  | 'topic-detector-v1'

export interface ServiceUnderstandingRecognizerDescriptor {
  id: ServiceUnderstandingRecognizerId | `custom:${string}`
  create: ServiceUnderstandingRecognizerFactory
}

export interface RunServiceUnderstandingHarnessOptions {
  fixture?: ServiceUnderstandingFixtureBundle
  fixturePath?: string
  recognizerId?: ServiceUnderstandingRecognizerId
  recognizerDescriptor?: ServiceUnderstandingRecognizerDescriptor
  processingLatencyMode?: 'runtime' | 'disabled'
  /** Resource sampling mode. Deterministic CI uses `disabled` (null metrics). */
  resourceMeasurementMode?: 'runtime' | 'disabled'
  /** When true, allow local_consented provenance (never for default CI path). */
  allowLocalConsented?: boolean
  /** When true, include raw transcript text in markdown appendix. Default false. */
  includePrivateText?: boolean
}

export interface RunServiceUnderstandingHarnessResult {
  report: ServiceUnderstandingReport
  markdown: string
  json: string
}

export function resolveRecognizerFactory(
  recognizerId: ServiceUnderstandingRecognizerId
): ServiceUnderstandingRecognizerFactory {
  if (recognizerId === 'heuristic-baseline-v1') return createHeuristicBaselineRecognizer
  if (recognizerId === 'phase-recognizer-v1') return createPhaseRecognizerV1
  if (recognizerId === 'topic-detector-v1') return createTopicDetectorV1
  const _exhaustive: never = recognizerId
  return _exhaustive
}

export function resolveRecognizerDescriptor(
  recognizerId: ServiceUnderstandingRecognizerId
): ServiceUnderstandingRecognizerDescriptor {
  return { id: recognizerId, create: resolveRecognizerFactory(recognizerId) }
}

export function groupMetricsByScenario(
  metrics: ServiceUnderstandingCaseMetrics[]
): Map<ServiceUnderstandingCaseMetrics['scenarioClass'], ServiceUnderstandingCaseMetrics[]> {
  const grouped = new Map<
    ServiceUnderstandingCaseMetrics['scenarioClass'],
    ServiceUnderstandingCaseMetrics[]
  >()
  for (const metric of metrics) {
    const members = grouped.get(metric.scenarioClass)
    if (members) members.push(metric)
    else grouped.set(metric.scenarioClass, [metric])
  }
  return grouped
}

export function runServiceUnderstandingHarness(
  options: RunServiceUnderstandingHarnessOptions = {}
): RunServiceUnderstandingHarnessResult {
  const bundle = parseFixtureBundle(options.fixture ?? buildSyntheticCorpus(), {
    allowLocalConsented: options.allowLocalConsented
  })
  if (options.recognizerId && options.recognizerDescriptor) {
    throw new Error('Choose recognizerId or recognizerDescriptor; independent pairing is invalid')
  }
  const descriptor =
    options.recognizerDescriptor ??
    resolveRecognizerDescriptor(options.recognizerId ?? 'heuristic-baseline-v1')
  if (options.recognizerDescriptor && !descriptor.id.startsWith('custom:')) {
    throw new Error('Custom recognizer descriptors require a custom:* recognizer ID')
  }

  const identities = new Set<object>()
  const metrics: ServiceUnderstandingCaseMetrics[] = []
  const processingLatencyMode = options.processingLatencyMode ?? 'disabled'
  const resourceMeasurementMode = options.resourceMeasurementMode ?? processingLatencyMode

  for (const fixtureCase of bundle.cases) {
    const recognizer = descriptor.create()
    if (identities.has(recognizer)) {
      throw new Error(`${fixtureCase.id}: recognizer factory reused an identity`)
    }
    identities.add(recognizer)
    const replay = replayFixtureCase(fixtureCase, recognizer, processingLatencyMode)
    const phaseMetrics = scorePhaseCase(
      fixtureCase.id,
      fixtureCase.scenarioClass,
      replay.predictions,
      fixtureCase.groundTruthPhases,
      { processingLatencyMode }
    )
    metrics.push({
      ...phaseMetrics,
      topic: scoreTopicCase(fixtureCase.groundTruthTopics, replay.predictions),
      extraction: scoreExtractionCase(
        fixtureCase.groundTruthFacts,
        fixtureCase.transcriptSegments,
        fixtureCase.corrections,
        replay.predictions
      ),
      noteEvidence: scoreNoteEvidenceCase(
        fixtureCase.groundTruthNotes,
        fixtureCase.transcriptSegments,
        fixtureCase.corrections,
        replay.predictions
      ),
      resources: sampleResourceMetrics(resourceMeasurementMode)
    })
  }

  const orderedMetrics = [...metrics].sort((a, b) => a.caseId.localeCompare(b.caseId))
  const grouped = groupMetricsByScenario(orderedMetrics)
  const perScenarioClass: ServiceUnderstandingReport['perScenarioClass'] = {}
  for (const [scenarioClass, members] of grouped) {
    perScenarioClass[scenarioClass] = aggregatePhaseMetrics(members)
  }

  const report = buildReportPayload({
    semanticsId: SERVICE_UNDERSTANDING_SEMANTICS_ID,
    generatedAt: '1970-01-01T00:00:00.000Z',
    evidenceDesignation:
      bundle.provenance.source === 'synthetic' ? 'synthetic-regression' : 'field-evaluation',
    configuration: {
      recognizerId: descriptor.id,
      fixturePath: options.fixturePath ?? 'synthetic-corpus',
      platform: 'node'
    },
    provenance: bundle.provenance,
    metrics: orderedMetrics,
    aggregate: aggregatePhaseMetrics(orderedMetrics),
    perScenarioClass
  })

  const includePrivateText = options.includePrivateText === true

  return {
    report,
    markdown: formatMarkdownReport(report, {
      includePrivateText,
      fixture: includePrivateText ? bundle : undefined
    }),
    json: stableStringify(report)
  }
}

export { parseFixtureBundle, FixtureValidationError } from './validateFixture'
export { stableStringify, formatMarkdownReport, buildReportPayload } from './report'
export {
  loadLocalConsentedFixture,
  validateLocalConsentedFixture,
  isCiFixturePath
} from './localCorpus'
