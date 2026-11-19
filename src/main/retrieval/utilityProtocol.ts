import type { EmbeddingRole } from '../../shared/retrieval/types'

export type EmbeddingHostToUtility =
  | {
      type: 'load'
      requestId: string
      modelId: string
      options?: {
        nativeDimension?: number
        crossLingual?: boolean
      }
    }
  | {
      type: 'embed'
      requestId: string
      modelId: string
      texts: readonly string[]
      role: EmbeddingRole
    }
  | {
      type: 'unload'
      modelId?: string
    }
  | {
      type: 'stop'
    }

export type EmbeddingUtilityToHost =
  | {
      type: 'loaded'
      requestId: string
      modelId: string
      nativeDimension: number
      crossLingual: boolean
    }
  | {
      type: 'vectors'
      requestId: string
      vectors: Array<Float32Array | number[]>
    }
  | {
      type: 'error'
      requestId?: string
      message: string
    }
  | {
      type: 'stopped'
    }
