import type { StructuredPrompt, StructuredTaskId } from '../../../shared/structuredGeneration/types'

export interface StructuredGenerationRuntimeRequest {
  taskId: StructuredTaskId
  prompt: StructuredPrompt
  input: unknown
  timeoutMs: number
  maxOutputTokens?: number
  signal?: AbortSignal
}

export interface StructuredGenerationRuntimeAdapter {
  readonly id: string
  readonly runtimeVersion: string
  load(): Promise<void>
  warm(): Promise<void>
  generate(request: StructuredGenerationRuntimeRequest): Promise<string>
  cancel(): Promise<void>
  unload(): Promise<void>
}
