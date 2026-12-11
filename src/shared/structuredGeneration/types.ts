/**
 * Shared structured-generation contracts (VRS-209 → VRS-210).
 * Features register tasks; the engine owns runtime/model selection.
 */

export type InferencePriority = 'background' | 'interactive' | 'live-advisory'

export type StructuredTaskId =
  | 'lyric-copyedit'
  | 'lyric-formatting'
  | 'slide-grouping'
  | 'anomaly-classification'
  | 'taxonomy-suggestion'
  | 'topic-consolidation'
  | 'fact-extraction'
  | 'note-chunk-draft'
  | 'note-sermon-consolidate'
  | 'note-service-organize'
  | 'transcript-display-polish'

export interface TaskLimits {
  maxInputTokens: number
  maxOutputTokens: number
  timeoutMs: number
}

export interface StructuredPrompt {
  system: string
  user: string
}

export interface ValidationResult<T> {
  ok: boolean
  value?: T
  errors: string[]
}

export interface StructuredTask<Input, Output> {
  id: StructuredTaskId
  version: string
  limits: TaskLimits
  buildPrompt: (input: Input) => StructuredPrompt
  validate: (input: Input, output: unknown) => ValidationResult<Output>
}

export interface StructuredGenerationProvenance {
  modelId: string
  modelRevision: string
  quantization: string
  runtime: string
  runtimeVersion: string
  taskId: StructuredTaskId
  taskVersion: string
  schemaVersion: number
  sourceHash: string
  latencyMs: number
  schemaValid: boolean
  taskValid: boolean
}

export interface StructuredGenerationResult<T> {
  ok: boolean
  output?: T
  rawJson?: string
  provenance: StructuredGenerationProvenance
  errors: string[]
}

export interface StructuredGenerationRunOptions {
  priority: InferencePriority
  runId: string
  signal?: AbortSignal
}

export interface LocalStructuredGenerationEngine {
  run<T = unknown>(
    taskId: StructuredTaskId,
    input: unknown,
    options: StructuredGenerationRunOptions
  ): Promise<StructuredGenerationResult<T>>
  cancel(runId: string): boolean
  getStatus(): import('./ipcTypes').StructuredGenerationEngineStatus
}

export type ModelCapability =
  | 'json-schema-constrained'
  | 'short-classification'
  | 'span-referencing'
  | 'multilingual'

export interface ModelCandidateManifest {
  id: string
  family: string
  parameterCountB: number
  licence: string
  sourceRevision: string
  quantizations: string[]
  runtimes: Array<'transformers-js-onnx' | 'llama-cpp-gguf' | 'deterministic'>
  capabilities: ModelCapability[]
  downloadBytesApprox: number
  contextLimit: number
  platforms: Array<'win32' | 'darwin' | 'linux'>
}
