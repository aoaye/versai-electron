import type { StructuredTaskId } from '../../../src/shared/structuredGeneration/types'

export type SpikeRuntime = 'fake' | 'transformers-js-onnx' | 'llama-cpp-gguf' | 'deterministic'

export interface SpikeMatrixEntry {
  id: string
  modelId: string
  runtime: SpikeRuntime
  quantization: string
  sourceRevision: string
  licence: string
  fixtureGlob: string
}

export interface TaskFixture {
  id: string
  taskId: StructuredTaskId
  description: string
  input: {
    atoms: Array<{ id: string; text: string }>
    allowedTaxonomyIds?: string[]
  }
  expectedOutput: Record<string, unknown>
  adversarialOutputs?: Record<string, Record<string, unknown>>
  qualityWeight: number
}

export interface SpikeTaskRun {
  fixtureId: string
  taskId: StructuredTaskId
  schemaValid: boolean
  taskValid: boolean
  qualityScore: number
  latencyMs: number
  cancelled: boolean
  errors: string[]
}

export interface SpikeMetrics {
  configId: string
  modelId: string
  runtime: SpikeRuntime
  quantization: string
  sourceRevision: string
  licence: string
  status: 'ok' | 'skipped-missing-model' | 'fail-gate'
  loadTimeMs: number
  warmTimeMs: number
  peakRssBytes: number
  packageDownloadBytes: number
  latencyMs: { p50: number; p95: number }
  schemaValidRate: number
  taskValidRate: number
  qualityScore: number
  cancellationMs: number
  crashRecovered: boolean
  contendFrameDeltaMs: number
  taskRuns: SpikeTaskRun[]
  notes: string[]
}

export function parseMatrixEntry(raw: unknown): SpikeMatrixEntry {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid matrix entry')
  const o = raw as Record<string, unknown>
  return {
    id: String(o.id),
    modelId: String(o.modelId),
    runtime: o.runtime as SpikeRuntime,
    quantization: String(o.quantization),
    sourceRevision: String(o.sourceRevision),
    licence: String(o.licence),
    fixtureGlob: String(o.fixtureGlob)
  }
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return sorted[idx] ?? 0
}
