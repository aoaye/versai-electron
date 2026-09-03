import { buildSyntheticCorpus } from './fixtures/syntheticCorpus'
import { createHeuristicBaselineRecognizer } from './heuristicBaselineRecognizer'
import { aggregatePhaseMetrics, scorePhaseCase } from './phaseMetrics'
import { buildReportPayload, formatMarkdownReport, stableStringify } from './report'
import {
  SERVICE_UNDERSTANDING_SEMANTICS_ID,
  type ServiceUnderstandingCaseMetrics,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingRecognizerFactory,
  type ServiceUnderstandingReport
} from './types'
import { parseFixtureBundle } from './validateFixture'
import { replayFixtureCase } from './virtualClockRunner'

export type ServiceUnderstandingRecognizerId = 'heuristic-baseline-v1'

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
  /** When true, allow local_consented provenance (never for default CI path). */
  allowLocalConsented?: boolean
  /** When true, include raw transcript text in markdown (Slice B polish). Default false. */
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

  for (const fixtureCase of bundle.cases) {
    const recognizer = descriptor.create()
    if (identities.has(recognizer)) {
      throw new Error(`${fixtureCase.id}: recognizer factory reused an identity`)
    }
    identities.add(recognizer)
    const replay = replayFixtureCase(fixtureCase, recognizer, processingLatencyMode)
    metrics.push(
      scorePhaseCase(
        fixtureCase.id,
        fixtureCase.scenarioClass,
        replay.predictions,
        fixtureCase.groundTruthPhases,
        { processingLatencyMode }
      )
    )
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

  void options.includePrivateText

  return {
    report,
    markdown: formatMarkdownReport(report),
    json: stableStringify(report)
  }
}

export { parseFixtureBundle, FixtureValidationError } from './validateFixture'
export { stableStringify, formatMarkdownReport, buildReportPayload } from './report'
