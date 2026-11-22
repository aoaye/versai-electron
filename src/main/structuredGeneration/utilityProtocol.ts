import type { StructuredTaskId } from '../../shared/structuredGeneration/types'
import type { StructuredPrompt } from '../../shared/structuredGeneration/types'

export type StructuredGenerationHostPhase = 'idle' | 'loading' | 'ready' | 'running' | 'error'

export type UtilityToHost =
  | { type: 'ready' }
  | { type: 'result'; runId: string; rawJson: string }
  | { type: 'error'; runId: string; message: string; code?: string }
  | { type: 'ml-lock'; held: boolean }

export type HostToUtility =
  | { type: 'load'; modelId: string; runtime: string; modelPath?: string }
  | {
      type: 'generate'
      runId: string
      taskId: StructuredTaskId
      prompt: StructuredPrompt
      input: unknown
      timeoutMs: number
      maxOutputTokens?: number
    }
  | { type: 'cancel'; runId: string }
  | { type: 'unload' }
  | { type: 'ml-lock-ack' }
  | { type: 'stop' }

export interface StructuredGenerationHostStatus {
  phase: StructuredGenerationHostPhase
  error: string | null
}
