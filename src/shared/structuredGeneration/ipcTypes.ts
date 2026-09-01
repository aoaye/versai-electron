import type { InferencePriority, StructuredGenerationProvenance, StructuredTaskId } from './types'

export type StructuredGenerationPhase = 'idle' | 'queued' | 'loading' | 'running' | 'error'

export interface StructuredGenerationRunProgress {
  runId: string
  taskId: StructuredTaskId
  phase: StructuredGenerationPhase
  progress: number
  error?: string
}

export interface StructuredGenerationRunRequest {
  taskId: StructuredTaskId
  input: unknown
  priority?: InferencePriority
}

export interface StructuredGenerationRunHandle {
  runId: string
}

export interface StructuredGenerationRunResult<T = unknown> {
  ok: boolean
  output?: T
  provenance: StructuredGenerationProvenance
  errors: string[]
  errorCode?: string
}

export type StructuredGenerationInstallPhase =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'installed'
  | 'active'
  | 'error'

export interface StructuredGenerationModelStatusEntry {
  modelId: string
  runtime: string
  phase: StructuredGenerationInstallPhase
  installed: boolean
  isActive: boolean
  lastError?: string
}

export interface StructuredGenerationModelSnapshot {
  activeModelId: string | null
  models: StructuredGenerationModelStatusEntry[]
}

export interface StructuredGenerationEngineStatus {
  phase: StructuredGenerationPhase
  queueDepth: number
  activeRunId: string | null
  hostReady: boolean
  serviceRunActive: boolean
  lastError: string | null
}

export interface StructuredGenerationProvenanceRecord {
  runId: string
  taskId: StructuredTaskId
  sourceHash: string
  modelId: string
  runtime: string
  taskVersion: string
  schemaVersion: number
  accepted: boolean
  recordedAt: string
}
