import type {
  DiarizationAdapterInput,
  DiarizationAdapterOutput
} from '../../shared/speakerDiarization'
import type { ClusterCentroidEntry } from './clusterCentroidStore'
import type { WorshipTimeSpan } from './worshipSpanGuard'

export interface DiarizationModelPaths {
  readonly segmentationModel: string
  readonly embeddingModel: string
}

export type SerializableDiarizationInput = Omit<DiarizationAdapterInput, 'signal' | 'yieldIfBusy'>

export interface DiarizationWorkerRunOptions {
  readonly modelPaths: DiarizationModelPaths
  readonly recordingsDir: string
  readonly worshipSpans: readonly WorshipTimeSpan[]
  readonly clusteringThreshold?: number
  readonly minDurationOn?: number
  readonly minDurationOff?: number
  readonly numClusters?: number
  readonly extractCentroids: boolean
}

export interface VoiceSplitWorkerInput {
  readonly recordingsDir: string
  readonly fileName: string
  readonly modelPaths: DiarizationModelPaths
  readonly turns: readonly {
    readonly id: string
    readonly startSeconds: number
    readonly endSeconds: number
  }[]
}

export type HostToUtility =
  | { type: 'split'; requestId: string; input: VoiceSplitWorkerInput }
  | {
      type: 'run'
      requestId: string
      input: SerializableDiarizationInput
      options: DiarizationWorkerRunOptions
    }
  | { type: 'stop' }

export type UtilityToHost =
  | { type: 'split-result'; requestId: string; groups: string[][] }
  | {
      type: 'result'
      requestId: string
      output: DiarizationAdapterOutput
      centroids: readonly ClusterCentroidEntry[]
      usedFallback: boolean
    }
  | {
      type: 'error'
      requestId: string
      message: string
      aborted?: boolean
    }
  | { type: 'stopped' }
