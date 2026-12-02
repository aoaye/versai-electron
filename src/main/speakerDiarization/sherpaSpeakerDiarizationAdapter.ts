import { randomUUID } from 'node:crypto'
import {
  assertPostServiceOnly,
  type DiarizationAdapter,
  type DiarizationAdapterInput,
  type DiarizationAdapterOutput
} from '../../shared/speakerDiarization'
import {
  getElectronUtilityFork,
  resolveUtilityModulePath,
  unwrapUtilityMessage,
  type ForkFn
} from '../ml/utilityProcessHost'
import { getRecordingsDir } from '../recording/recordingService'
import { scheduleMl } from '../transcription/mlSerialize'
import type { ClusterCentroidEntry } from './clusterCentroidStore'
import { manualBaselineAdapter } from './manualBaselineAdapter'
import {
  SHERPA_DIARIZATION_CONFIG_VERSION,
  readWavMono16k,
  resolveDiarizationModelPaths,
  runSherpaDiarizationInProcess,
  type SherpaDiarizationInProcessOptions,
  type SherpaDiarizationInProcessResult,
  type SherpaDiarizationModule,
  type SherpaDiarizationSegment,
  type SherpaEmbeddingStream,
  type SherpaOfflineDiarizationInstance,
  type SherpaSpeakerEmbeddingExtractorInstance
} from './sherpaSpeakerDiarizationRunner'
import type {
  DiarizationModelPaths,
  HostToUtility,
  SerializableDiarizationInput,
  UtilityToHost
} from './utilityProtocol'
import type { WorshipTimeSpan } from './worshipSpanGuard'

export {
  SHERPA_DIARIZATION_CONFIG_VERSION,
  readWavMono16k,
  resolveDiarizationModelPaths,
  runSherpaDiarizationInProcess,
  type DiarizationModelPaths,
  type SherpaDiarizationInProcessOptions,
  type SherpaDiarizationInProcessResult,
  type SherpaDiarizationModule,
  type SherpaDiarizationSegment,
  type SherpaEmbeddingStream,
  type SherpaOfflineDiarizationInstance,
  type SherpaSpeakerEmbeddingExtractorInstance
}

export interface SherpaDiarizationAdapterOptions {
  readonly modelPaths?: DiarizationModelPaths | null
  readonly sherpaModule?: SherpaDiarizationModule
  readonly audioLoader?: (wavPath: string) => { samples: Float32Array; sampleRate: number } | null
  readonly recordingsDir?: string
  readonly worshipSpans?: readonly WorshipTimeSpan[]
  readonly clusteringThreshold?: number
  readonly minDurationOn?: number
  readonly minDurationOff?: number
  readonly numClusters?: number
  readonly onCentroidsComputed?: (centroids: readonly ClusterCentroidEntry[]) => void
  readonly onRunResult?: (info: { usedFallback: boolean }) => void
  readonly fork?: ForkFn<HostToUtility>
  readonly utilityModulePath?: string
  readonly useUtilityProcess?: boolean
}

function createAbortError(): Error {
  const err = new Error('Diarization run cancelled')
  err.name = 'AbortError'
  return err
}

function runViaUtilityProcess(
  fork: ForkFn<HostToUtility>,
  options: SherpaDiarizationAdapterOptions,
  input: DiarizationAdapterInput,
  modelPaths: DiarizationModelPaths
): Promise<SherpaDiarizationInProcessResult> {
  const modulePath =
    options.utilityModulePath ?? resolveUtilityModulePath(__dirname, 'diarizationUtility.js')
  const child = fork(modulePath)
  const requestId = randomUUID()
  const serializableInput: SerializableDiarizationInput = {
    serviceRunId: input.serviceRunId,
    recording: input.recording,
    transcriptSegments: input.transcriptSegments
  }

  return new Promise<SherpaDiarizationInProcessResult>((resolve, reject) => {
    let settled = false

    const onAbort = (): void => {
      if (settled) return
      cleanup()
      reject(createAbortError())
    }

    const cleanup = (): void => {
      if (settled) return
      settled = true
      input.signal?.removeEventListener('abort', onAbort)
      try {
        child.postMessage({ type: 'stop' })
      } catch {
        // child already disconnected
      }
      try {
        child.kill()
      } catch {
        // child already exited
      }
    }

    input.signal?.addEventListener('abort', onAbort, { once: true })
    if (input.signal?.aborted) {
      cleanup()
      reject(createAbortError())
      return
    }

    child.on('message', (event) => {
      if (settled) return
      const msg = unwrapUtilityMessage<UtilityToHost>(event)
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'result' && msg.requestId === requestId) {
        cleanup()
        resolve({
          output: msg.output,
          centroids: msg.centroids,
          usedFallback: msg.usedFallback
        })
      } else if (msg.type === 'error' && msg.requestId === requestId) {
        cleanup()
        if (msg.aborted) {
          reject(createAbortError())
        } else {
          reject(new Error(msg.message))
        }
      }
    })

    child.on('error', (err) => {
      if (settled) return
      cleanup()
      reject(err instanceof Error ? err : new Error(String(err)))
    })

    child.on('exit', (code) => {
      if (settled) return
      cleanup()
      reject(new Error(`Diarization utility exited unexpectedly (${String(code)})`))
    })

    try {
      child.postMessage({
        type: 'run',
        requestId,
        input: serializableInput,
        options: {
          modelPaths,
          recordingsDir: options.recordingsDir ?? getRecordingsDir(),
          worshipSpans: options.worshipSpans ?? [],
          clusteringThreshold: options.clusteringThreshold,
          minDurationOn: options.minDurationOn,
          minDurationOff: options.minDurationOff,
          numClusters: options.numClusters,
          extractCentroids: Boolean(options.onCentroidsComputed)
        }
      })
    } catch (err) {
      cleanup()
      reject(err instanceof Error ? err : new Error(String(err)))
    }
  })
}

/**
 * Creates a local sanctuary diarization adapter using `sherpa-onnx`
 * (`OfflineSpeakerDiarization` + `3D-Speaker`) with choir masking, ML utility
 * process isolation, and normalized cluster voiceprint centroid computation.
 */
export function createSherpaSpeakerDiarizationAdapter(
  options: SherpaDiarizationAdapterOptions = {}
): DiarizationAdapter {
  return {
    profileId: 'real_model_shipped',
    async run(input: DiarizationAdapterInput): Promise<DiarizationAdapterOutput> {
      assertPostServiceOnly('post_service')
      if (input.signal?.aborted) throw createAbortError()

      const modelPaths =
        options.modelPaths !== undefined ? options.modelPaths : resolveDiarizationModelPaths()
      if (!modelPaths) {
        options.onRunResult?.({ usedFallback: true })
        return manualBaselineAdapter.run(input)
      }

      await input.yieldIfBusy?.()
      if (input.signal?.aborted) throw createAbortError()

      let fork = options.fork
      if (
        !fork &&
        !options.sherpaModule &&
        !options.audioLoader &&
        options.useUtilityProcess !== false
      ) {
        try {
          fork = getElectronUtilityFork<HostToUtility>(
            options.utilityModulePath ??
              resolveUtilityModulePath(__dirname, 'diarizationUtility.js')
          )
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          console.warn(
            `[speakerDiarization] Utility process unavailable (${msg}); running in-process`
          )
        }
      }

      let result: SherpaDiarizationInProcessResult
      try {
        result = await scheduleMl({ class: 'structured-gen', signal: input.signal }, async () => {
          if (fork) {
            return runViaUtilityProcess(fork, options, input, modelPaths)
          }
          return runSherpaDiarizationInProcess(input, {
            modelPaths,
            sherpaModule: options.sherpaModule,
            audioLoader: options.audioLoader,
            recordingsDir: options.recordingsDir ?? getRecordingsDir(),
            worshipSpans: options.worshipSpans,
            clusteringThreshold: options.clusteringThreshold,
            minDurationOn: options.minDurationOn,
            minDurationOff: options.minDurationOff,
            numClusters: options.numClusters,
            extractCentroids: Boolean(options.onCentroidsComputed)
          })
        })
      } catch (err) {
        if (
          input.signal?.aborted ||
          (err instanceof Error &&
            (err.name === 'AbortError' || (err as { code?: string }).code === 'ML_JOB_CANCELLED'))
        ) {
          throw createAbortError()
        }
        const msg = err instanceof Error ? err.message : String(err)
        console.warn(`[speakerDiarization] Sherpa runner failed (${msg}); falling back to baseline`)
        options.onRunResult?.({ usedFallback: true })
        return manualBaselineAdapter.run(input)
      }

      options.onRunResult?.({ usedFallback: result.usedFallback })
      if (!result.usedFallback && result.centroids.length > 0 && options.onCentroidsComputed) {
        options.onCentroidsComputed(result.centroids)
      }
      return result.output
    }
  }
}
