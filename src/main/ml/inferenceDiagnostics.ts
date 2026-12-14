import type { DiagnosticCheck } from '../../shared/diagnostics'
import { getUtilityParentPort } from './utilityEntryPort'

interface InferenceObservation {
  type: 'inference-observation'
  model: string
  provider: string
  confirmed: boolean
  loadMs: number
  fallback?: string
  threads?: number
  lastRtf?: number
}

interface InferenceMetricsUpdate {
  type: 'inference-metrics-update'
  model: string
  threads?: number
  lastRtf?: number
}

const latest = new Map<string, InferenceObservation>()

export function acceptInferenceObservation(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !('type' in value)) return false
  if (value.type === 'inference-metrics-update') {
    const update = value as InferenceMetricsUpdate
    const existing = typeof update.model === 'string' ? latest.get(update.model) : undefined
    if (existing) {
      latest.set(update.model, {
        ...existing,
        ...(typeof update.threads === 'number' && Number.isFinite(update.threads)
          ? { threads: update.threads }
          : {}),
        ...(typeof update.lastRtf === 'number' && Number.isFinite(update.lastRtf)
          ? { lastRtf: update.lastRtf }
          : {})
      })
    }
    return true
  }
  if (value.type !== 'inference-observation') return false
  const report = value as InferenceObservation
  if (
    typeof report.model === 'string' &&
    typeof report.provider === 'string' &&
    Number.isFinite(report.loadMs)
  ) {
    const prev = latest.get(report.model)
    latest.set(report.model, {
      ...report,
      ...(report.threads === undefined && prev?.threads !== undefined
        ? { threads: prev.threads }
        : {}),
      ...(report.lastRtf === undefined && prev?.lastRtf !== undefined
        ? { lastRtf: prev.lastRtf }
        : {})
    })
  }
  return true
}

export function updateInferenceMetrics(
  model: string,
  metrics: { threads?: number; lastRtf?: number }
): void {
  const update: InferenceMetricsUpdate = {
    type: 'inference-metrics-update',
    model,
    ...metrics
  }
  const port = getUtilityParentPort()
  if (port) port.postMessage(update)
  else acceptInferenceObservation(update)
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
  return Array.from(latest.values(), (report) => {
    const extras: string[] = []
    if (typeof report.threads === 'number') extras.push(`${report.threads} threads`)
    if (typeof report.lastRtf === 'number' && Number.isFinite(report.lastRtf)) {
      extras.push(`RTF ${report.lastRtf.toFixed(2)}×`)
    }
    const extraSuffix = extras.length > 0 ? ` · ${extras.join(' · ')}` : ''
    return {
      id: 'local-inference-' + report.model,
      label: report.model,
      level: report.fallback ? 'warn' : 'ok',
      detail: `Last session · ${report.provider}${report.confirmed ? '' : ' requested (device placement unverified)'} · loaded in ${report.loadMs} ms${extraSuffix}${report.fallback ? ' · ' + report.fallback : ''}`
    }
  })
}
