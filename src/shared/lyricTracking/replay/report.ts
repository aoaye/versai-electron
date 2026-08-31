import type { LyricFollowingReport } from './types'
import { LYRIC_FOLLOWING_REPORT_VERSION } from './types'

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortKeys(record[key])
        return acc
      }, {})
  }
  return value
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2)
}

export function formatMarkdownReport(report: LyricFollowingReport): string {
  const lines: string[] = [
    '# Lyric-following benchmark report',
    '',
    `Generated: ${report.generatedAt}`,
    `Fixture: ${report.configuration.fixturePath}`,
    `Tracker: ${report.configuration.trackerId}`,
    '',
    '## Aggregate',
    '',
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Section accuracy | ${pct(report.aggregate.sectionAccuracy)} |`,
    `| Slide accuracy | ${pct(report.aggregate.slideAccuracy)} |`,
    `| Line accuracy | ${pct(report.aggregate.lineAccuracy)} |`,
    `| Tracking coverage | ${pct(report.aggregate.trackingCoverage)} |`,
    `| Abstention rate | ${pct(report.aggregate.abstentionRate)} |`,
    `| False advances | ${report.aggregate.falseAdvanceCount} |`,
    `| False matches | ${report.aggregate.falseMatchCount} |`,
    `| Mean transition latency | ${report.aggregate.meanTransitionLatencyMs.toFixed(1)} ms |`,
    `| Mean reacquisition | ${report.aggregate.meanReacquisitionMs.toFixed(1)} ms |`,
    `| Mean processing latency | ${report.aggregate.meanProcessingLatencyMs.toFixed(3)} ms |`,
    `| Match latency p50 | ${(report.aggregate.matchLatencyP50Ms ?? 0).toFixed(3)} ms |`,
    `| Match latency p95 | ${(report.aggregate.matchLatencyP95Ms ?? 0).toFixed(3)} ms |`,
    `| Confidence calibration | ${pct(report.aggregate.confidenceCalibration)} |`,
    '',
    '## Per-case',
    ''
  ]

  for (const metrics of report.metrics) {
    lines.push(`### ${metrics.caseId}`)
    lines.push('')
    lines.push(`- Line accuracy: ${pct(metrics.lineAccuracy)}`)
    lines.push(`- Abstention rate: ${pct(metrics.abstentionRate)}`)
    lines.push(`- False advances: ${metrics.falseAdvanceCount}`)
    lines.push(`- False matches: ${metrics.falseMatchCount}`)
    lines.push('')
  }

  lines.push('## Provenance')
  lines.push('')
  lines.push(`- Source: ${report.provenance.source}`)
  lines.push(`- ${report.provenance.description}`)
  lines.push('')

  return lines.join('\n')
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export function buildReportPayload(
  partial: Omit<LyricFollowingReport, 'version'>
): LyricFollowingReport {
  return { version: LYRIC_FOLLOWING_REPORT_VERSION, ...partial }
}
