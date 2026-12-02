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

export type HostToUtility =
  | {
      type: 'run'
      requestId: string
      input: SerializableDiarizationInput
      options: DiarizationWorkerRunOptions
    }
  | { type: 'stop' }

export type UtilityToHost =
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
