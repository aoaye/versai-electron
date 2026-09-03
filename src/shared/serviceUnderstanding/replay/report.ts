import type { ServiceUnderstandingReport } from './types'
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

export function formatMarkdownReport(report: ServiceUnderstandingReport): string {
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
