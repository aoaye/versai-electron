import {
  type TimeCodeFrameRate,
  type TimecodeObservation,
  type TimecodeProviderError
} from '../../../shared/timeCode'
import type { TimeCodeIngestController } from './timeCodeIngestController'

/**
 * Renderer-side LTC provider. Owns a Worker that runs the shared decoder
 * off the UI thread. Callers feed selected-channel Float32 PCM (from the
 * capture worklet) via `push()`. See `ltcDecode.worker.ts` for the protocol.
 */

export interface LtcProviderOptions {
  controller: TimeCodeIngestController
  sourceId: string
  sampleRate: number
  expectedFrameRate?: TimeCodeFrameRate
  silenceSamples?: number
  workerFactory?: () => Worker
}

type WorkerMessage =
  | { type: 'frame'; observation: TimecodeObservation }
  | { type: 'error'; error: TimecodeProviderError }
  | { type: 'dropout' }

export class LtcProvider {
  private controller: TimeCodeIngestController
  private worker: Worker | null = null
  private sourceId: string
  private sampleRate: number
  private expectedFrameRate: TimeCodeFrameRate | undefined
  private silenceSamples: number | undefined
  private workerFactory: () => Worker
  private lastFrameAbs: number | null = null
  private disabled = true

  constructor(options: LtcProviderOptions) {
    this.controller = options.controller
    this.sourceId = options.sourceId
    this.sampleRate = options.sampleRate
    this.expectedFrameRate = options.expectedFrameRate
    this.silenceSamples = options.silenceSamples
    this.workerFactory =
      options.workerFactory ??
      ((): Worker =>
        new Worker(new URL('./ltcDecode.worker.ts', import.meta.url), { type: 'module' }))
  }

  enable(): void {
    if (!this.disabled) return
    this.disabled = false
    this.worker = this.workerFactory()
    this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => this.handleWorkerMessage(event)
    this.worker.postMessage({
      type: 'init',
      sampleRate: this.sampleRate,
      sourceId: this.sourceId,
      expectedFrameRate: this.expectedFrameRate,
      silenceSamples: this.silenceSamples
    })
  }

  disable(): void {
    if (this.disabled) return
    this.disabled = true
    if (this.worker) {
      this.worker.onmessage = null
      this.worker.terminate()
      this.worker = null
    }
    void this.controller.disable()
    this.lastFrameAbs = null
  }

  reset(): void {
    if (!this.worker) return
    this.worker.postMessage({ type: 'reset' })
    this.lastFrameAbs = null
  }

  push(pcm: Float32Array, arrivedAtWallMs: number): void {
    if (this.disabled || !this.worker) return
    // Transfer ownership to keep the audio thread allocation-free.
    this.worker.postMessage({ type: 'samples', pcm, arrivedAtWallMs }, [pcm.buffer])
  }

  private handleWorkerMessage(event: MessageEvent<WorkerMessage>): void {
    const message = event.data
    if (!message) return
    if (message.type === 'frame') {
      const observation = message.observation
      // Mark day-wrap when the absolute frame appears to decrement significantly.
      if (this.lastFrameAbs != null && observation.absoluteFrame < this.lastFrameAbs - 60) {
        observation.wrappedDay = true
      }
      this.lastFrameAbs = observation.absoluteFrame
      void this.controller.ingest(observation)
    } else if (message.type === 'error') {
      void this.controller.recordError(message.error)
    } else if (message.type === 'dropout') {
      // Silence is NOT a disconnect — the audio path is still up, the LTC
      // source is just quiet. Let the controller's tick age the last frame
      // through FREEWHEEL → LOST so the freewheel window is honored. Calling
      // markDisconnected() here would bypass freewheel and close the mapping
      // as soon as the encoder pauses between takes.
      this.lastFrameAbs = null
    }
  }
}
