import type { DiagnosticCheck } from '../../shared/diagnostics'
import { getUtilityParentPort } from './utilityEntryPort'

interface InferenceObservation {
  type: 'inference-observation'
  model: string
  provider: string
  confirmed: boolean
  loadMs: number
  fallback?: string
}

const latest = new Map<string, InferenceObservation>()

export function acceptInferenceObservation(value: unknown): boolean {
  if (
    !value ||
    typeof value !== 'object' ||
    !('type' in value) ||
    value.type !== 'inference-observation'
  )
    return false
  const report = value as InferenceObservation
  if (
    typeof report.model === 'string' &&
    typeof report.provider === 'string' &&
    Number.isFinite(report.loadMs)
  ) {
    latest.set(report.model, report)
  }
  return true
}

export function recordInference(
  model: string,
  provider: string,
  confirmed: boolean,
  started: number,
  fallback?: string
): void {
  const report: InferenceObservation = {
    type: 'inference-observation',
    model,
    provider,
    confirmed,
    loadMs: Math.round(performance.now() - started),
    fallback
  }
  const port = getUtilityParentPort()
  if (port) port.postMessage(report)
  else acceptInferenceObservation(report)
}

/** The most recent session per model, including completed short-lived workers. */
export function inferenceChecks(): DiagnosticCheck[] {
  return Array.from(latest.values(), (report) => ({
    id: 'local-inference-' + report.model,
    label: report.model,
    level: report.fallback ? 'warn' : 'ok',
    detail: `Last session · ${report.provider}${report.confirmed ? '' : ' requested (device placement unverified)'} · loaded in ${report.loadMs} ms${report.fallback ? ' · ' + report.fallback : ''}`
  }))
}
