/// <reference lib="webworker" />

import {
  LtcDecoder,
  type TimeCodeFrameRate,
  type TimecodeObservation,
  type TimecodeProviderError
} from '../../../shared/timeCode'

/**
 * Off-UI-thread LTC decoder worker. Owns a single `LtcDecoder` and forwards
 * every decoded observation / structural error back to the renderer.
 *
 * Messages
 *   → worker: { type: 'init', sampleRate, sourceId, expectedFrameRate?, silenceSamples? }
 *   → worker: { type: 'samples', pcm: Float32Array, arrivedAtWallMs: number }
 *   → worker: { type: 'reset' }
 *   ← main:   { type: 'frame', observation }
 *   ← main:   { type: 'error', error }
 *   ← main:   { type: 'dropout' }
 */

interface InitMessage {
  type: 'init'
  sampleRate: number
  sourceId: string
  expectedFrameRate?: TimeCodeFrameRate
  silenceSamples?: number
}

interface SamplesMessage {
  type: 'samples'
  pcm: Float32Array
  arrivedAtWallMs: number
}

interface ResetMessage {
  type: 'reset'
}

type IncomingMessage = InitMessage | SamplesMessage | ResetMessage

type OutgoingMessage =
  | { type: 'frame'; observation: TimecodeObservation }
  | { type: 'error'; error: TimecodeProviderError }
  | { type: 'dropout' }

let decoder: LtcDecoder | null = null

const workerScope = self as unknown as {
  postMessage: (message: OutgoingMessage) => void
  onmessage: ((event: { data: IncomingMessage }) => void) | null
}

workerScope.onmessage = (event) => {
  const message = event.data
  if (!message) return
  if (message.type === 'init') {
    decoder = new LtcDecoder({
      sampleRate: message.sampleRate,
      sourceId: message.sourceId,
      expectedFrameRate: message.expectedFrameRate,
      silenceSamples: message.silenceSamples
    })
    return
  }
  if (message.type === 'reset') {
    decoder?.reset()
    return
  }
  if (message.type === 'samples' && decoder) {
    const result = decoder.push(message.pcm, message.arrivedAtWallMs)
    for (const observation of result.observations) {
      workerScope.postMessage({ type: 'frame', observation })
    }
    for (const error of result.errors) {
      workerScope.postMessage({ type: 'error', error })
    }
    if (result.wasDropout) {
      workerScope.postMessage({ type: 'dropout' })
    }
  }
}

export {}
