import type { ServiceUnderstandingFixtureBundle, ServiceUnderstandingReport } from './types'
import { SERVICE_UNDERSTANDING_REPORT_VERSION } from './types'

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortKeys((value as Record<string, unknown>)[key])
        return result
      }, {})
  }
  return value
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2)
}

function formatRatio(value: number | null): string {
  return value === null ? 'N/A' : `${(value * 100).toFixed(1)}%`
}

function formatUs(value: number | null): string {
  return value === null ? 'N/A' : `${value.toFixed(0)} µs`
}

function formatMb(value: number | null): string {
  return value === null ? 'N/A' : `${value.toFixed(2)} MB`
}

function formatMs(value: number | null): string {
  return value === null ? 'N/A' : `${value.toFixed(2)} ms`
}

export interface FormatMarkdownReportOptions {
  /** When true, append transcript text from the fixture (default: omit / redact). */
  includePrivateText?: boolean
  fixture?: ServiceUnderstandingFixtureBundle
}

function formatPrivateTextAppendix(fixture: ServiceUnderstandingFixtureBundle): string[] {
  const lines = [
    '## Private text appendix',
    '',
    '_Included because `--include-private-text` / `includePrivateText` was set. Do not commit._',
    ''
  ]
  for (const fixtureCase of [...fixture.cases].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(`### ${fixtureCase.id}`, '')
    const segments = [
      ...fixtureCase.transcriptSegments.map((segment) => ({ ...segment, kind: 'transcript' })),
      ...(fixtureCase.corrections ?? []).map((segment) => ({ ...segment, kind: 'correction' }))
    ].sort((a, b) => a.startServiceUs - b.startServiceUs || a.id.localeCompare(b.id))
    if (segments.length === 0) {
      lines.push('_No transcript segments._', '')
      continue
    }
    for (const segment of segments) {
      lines.push(
        `- [${segment.kind}] \`${segment.id}\` @ ${segment.startServiceUs}µs: ${JSON.stringify(segment.text)}`
      )
    }
    lines.push('')
  }
  return lines
}

export function formatMarkdownReport(
  report: ServiceUnderstandingReport,
  options: FormatMarkdownReportOptions = {}
): string {
  const aggregate = report.aggregate
  const lines = [
    '# Service-understanding benchmark report',
    '',
    `Generated: ${report.generatedAt}`,
    `Fixture: ${report.configuration.fixturePath}`,
    `Recognizer: ${report.configuration.recognizerId}`,
    `Evidence: ${report.evidenceDesignation}`,
    `Semantics: ${report.semanticsId}`,
    '',
    '## Aggregate',
    '',
    `- Cases: ${aggregate.caseCount}`,
    `- Labelled duration: ${aggregate.labelledDurationUs} µs`,
    `- Micro F1: ${formatRatio(aggregate.microF1)}`,
    `- Macro F1: ${formatRatio(aggregate.macroF1)}`,
    `- Boundary error mean: ${formatUs(aggregate.boundaryErrorMeanUs)}`,
    `- Churn per µs: ${aggregate.churnPerUs?.toExponential(3) ?? 'N/A'}`,
    `- Mean dwell: ${formatUs(aggregate.meanDwellUs)}`,
    `- Abstention precision/recall: ${formatRatio(aggregate.abstentionPrecision)} / ${formatRatio(aggregate.abstentionRecall)}`,
    `- Topic boundary F1 / label accuracy: ${formatRatio(aggregate.topic.boundaryF1)} / ${formatRatio(aggregate.topic.labelAccuracy)}`,
    `- Extraction precision/recall: ${formatRatio(aggregate.extraction.precision)} / ${formatRatio(aggregate.extraction.recall)}`,
    `- Note citation coverage / unsupported claim rate: ${formatRatio(aggregate.noteEvidence.citationCoverage)} / ${formatRatio(aggregate.noteEvidence.unsupportedClaimRate)}`,
    `- Resources (mode=${aggregate.resources.mode}${aggregate.resources.nondeterministic ? ', nondeterministic' : ''}): peak RSS ${formatMb(aggregate.resources.peakRssMb)}, CPU ${formatMs(aggregate.resources.cpuTimeMs)}`,
    `- Processing latency mean (mode=${aggregate.observations.processingLatency.mode}${aggregate.observations.processingLatency.nondeterministic ? ', nondeterministic' : ''}): ${formatMs(aggregate.observations.processingLatency.meanMs)}`,
    '',
    '## Per-case',
    ''
  ]
  for (const metric of report.metrics) {
    lines.push(`### ${metric.caseId} (${metric.scenarioClass})`)
    lines.push('')
    lines.push(`- Micro F1: ${formatRatio(metric.microF1)}`)
    lines.push(`- Macro F1: ${formatRatio(metric.macroF1)}`)
    lines.push(
      `- Abstention precision/recall: ${formatRatio(metric.abstentionPrecision)} / ${formatRatio(metric.abstentionRecall)}`
    )
    lines.push(
      `- Topic boundary F1 / label accuracy: ${formatRatio(metric.topic.boundaryF1)} / ${formatRatio(metric.topic.labelAccuracy)}`
    )
    lines.push(
      `- Extraction precision/recall: ${formatRatio(metric.extraction.precision)} / ${formatRatio(metric.extraction.recall)}`
    )
    lines.push(
      `- Note citation coverage / unsupported claim rate: ${formatRatio(metric.noteEvidence.citationCoverage)} / ${formatRatio(metric.noteEvidence.unsupportedClaimRate)}`
    )
    lines.push('')
  }
  lines.push(
    '## Provenance',
    '',
    `- Source: ${report.provenance.source}`,
    `- Language: ${report.provenance.language}`,
    `- Retention/export: ${report.provenance.retentionExportPolicy}`,
    `- ${report.provenance.description}`,
    ''
  )

  if (options.includePrivateText) {
    if (!options.fixture) {
      lines.push(
        '## Private text appendix',
        '',
        '_Requested but fixture cases were not provided to the reporter._',
        ''
      )
    } else {
      lines.push(...formatPrivateTextAppendix(options.fixture))
    }
  }

  return lines.join('\n')
}

export function buildReportPayload(
  partial: Omit<ServiceUnderstandingReport, 'version'>
): ServiceUnderstandingReport {
  return {
    version: SERVICE_UNDERSTANDING_REPORT_VERSION,
    ...partial
  }
}
