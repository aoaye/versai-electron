import type { LyricTrackerMode, LyricTrackerTransitionReason } from '../tracker/types'

export const LYRIC_DIAGNOSTICS_SCHEMA_VERSION = 1 as const

export interface LyricDiagnosticStageLatency {
  matchMs: number | null
  trackerMs: number | null
  totalMs: number | null
}

export interface LyricDiagnosticEvidenceSummary {
  scope: 'local' | 'global' | 'unknown'
  topContentScore: number
  candidateCount: number
  usedProvisional: boolean
  lexicalScore: number | null
  orderedTokenScore: number | null
  semanticScore: number | null
}

export interface LyricDiagnosticTrace {
  traceId: string
  /** Prior evidence/suggestion trace this operator/display outcome correlates to. */
  parentTraceId: string | null
  tMs: number
  serviceRunId: string | null
  itemId: string | null
  songId: string | null
  sourceRevision: string | null
  transcriptCommittedPreview: string | null
  transcriptProvisionalPreview: string | null
  transcriptHasRevision: boolean
  evidence: LyricDiagnosticEvidenceSummary | null
  mode: LyricTrackerMode | null
  transitionReason: LyricTrackerTransitionReason | null
  confidence: number | null
  slideId: string | null
  lineId: string | null
  occurrenceId: string | null
  suggestedSlideId: string | null
  /** Factual Live display (or Preview cue target) when known. */
  displayedSlideId: string | null
  operatorAction: 'cue' | 'reanchor' | null
  queue: {
    factual: number
    committed: number
    provisionalPending: boolean
    dropped: number
    provisionalOverwrites: number
  }
  latency: LyricDiagnosticStageLatency
}

export interface LyricDiagnosticsSnapshot {
  schemaVersion: typeof LYRIC_DIAGNOSTICS_SCHEMA_VERSION
  policyVersion: number
  health: string
  queue: LyricDiagnosticTrace['queue']
  latencyP50Ms: number | null
  latencyP95Ms: number | null
  embeddingCache?: {
    lyric: { queryHits: number; queryMisses: number; passageHits: number; passageMisses: number }
    sharedQuery: { hits: number; misses: number }
  }
  traces: LyricDiagnosticTrace[]
  redacted: boolean
}

export interface LyricDiagnosticsExportOptions {
  includeRawText?: boolean
}

const PREVIEW_LEN = 48

export function redactText(value: string | null | undefined, includeRaw: boolean): string | null {
  if (value == null || value === '') return null
  if (includeRaw) return value
  return `[redacted:${value.length}ch]`
}

export function previewText(value: string | null | undefined, includeRaw: boolean): string | null {
  if (value == null || value === '') return null
  if (!includeRaw) return redactText(value, false)
  return value.length > PREVIEW_LEN ? `${value.slice(0, PREVIEW_LEN)}…` : value
}

export function percentile(sortedAsc: number[], p: number): number | null {
  if (sortedAsc.length === 0) return null
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1)
  )
  return sortedAsc[idx] ?? null
}

export function buildLyricDiagnosticsExport(
  snapshot: LyricDiagnosticsSnapshot,
  options?: LyricDiagnosticsExportOptions
): LyricDiagnosticsSnapshot {
  const includeRaw = options?.includeRawText === true
  return {
    ...snapshot,
    redacted: !includeRaw,
    traces: snapshot.traces.map((trace) => ({
      ...trace,
      transcriptCommittedPreview: previewText(trace.transcriptCommittedPreview, includeRaw),
      transcriptProvisionalPreview: previewText(trace.transcriptProvisionalPreview, includeRaw)
    }))
  }
}

/**
 * Bounded ring buffer for lyric diagnostic traces (VRS-169).
 */
export class LyricDiagnosticRingBuffer {
  private readonly maxSize: number
  private readonly items: LyricDiagnosticTrace[] = []

  constructor(maxSize = 64) {
    this.maxSize = Math.max(1, maxSize)
  }

  push(trace: LyricDiagnosticTrace): void {
    if (this.items.length >= this.maxSize) {
      this.items.shift()
    }
    this.items.push(trace)
  }

  list(): LyricDiagnosticTrace[] {
    return [...this.items]
  }

  clear(): void {
    this.items.length = 0
  }

  size(): number {
    return this.items.length
  }
}
