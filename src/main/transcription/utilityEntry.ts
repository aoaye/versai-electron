import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import { PackedAsrEngine } from './packedAsrEngine'
import { dualPassParakeetThreads } from './parakeetOfflineDecoder'
import { RemoteSecondPassFinalizer, type SecondPassPortLike } from './remoteSecondPassFinalizer'
import { isAsrPackId } from '../../shared/transcription/modelPacks'
import { parentPort } from 'node:worker_threads'
import { ZIPFORMER_EN_BACKEND_ID, type TranscriptionEngine } from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import { DecodeScheduler } from './decodeScheduler'
import { MoonshineTransformersEngine } from './moonshineTransformersEngine'
import { SherpaZipformerEngine } from './sherpaZipformerEngine'
import type { HostToUtility, UtilityToHost } from './utilityProtocol'

const port = getUtilityParentPort<HostToUtility, UtilityToHost>(parentPort)

function send(message: UtilityToHost): void {
  port?.postMessage(message)
}

let ackResolve: (() => void) | null = null

function waitForMlLockAck(): Promise<void> {
  return new Promise((resolve) => {
    ackResolve = resolve
  })
}

async function withHostMlLock<T>(fn: () => Promise<T>): Promise<T> {
  send({ type: 'ml-lock', held: true })
  await waitForMlLockAck()
  try {
    return await fn()
  } finally {
    send({ type: 'ml-lock', held: false })
  }
}

function createMoonshineWithScheduler(): TranscriptionEngine {
  const inner = new MoonshineTransformersEngine()
  const decoder = {
    id: inner.id,
    capabilities: inner.capabilities,
    decodeWindow: (pcm: Float32Array) => withHostMlLock(() => inner.decodeWindow(pcm)),
    stop: () => inner.stop(),
    updateContext: (context: TranscriptionContext) => inner.updateContext(context)
  }
  const scheduler = new DecodeScheduler(decoder, (error) => {
    send({
      type: 'decode-error',
      message: error instanceof Error ? error.message : String(error)
    })
  })
  return {
    id: inner.id,
    capabilities: inner.capabilities,
    async start(config) {
      await inner.start(config)
      await scheduler.start(config)
    },
    pushAudio: (pcm) => scheduler.pushAudio(pcm),
    notifySpeechEnd: () => scheduler.notifySpeechEnd(),
    resetBuffer: () => scheduler.resetBuffer(),
    updateContext: (context) => scheduler.updateContext(context),
    onHypothesis: (cb) => scheduler.onHypothesis(cb),
    stop: () => scheduler.stop()
  }
}

let activeEngine: TranscriptionEngine | null = null
let unsubHypothesis: (() => void) | null = null

let audioPort: { close?: () => void } | null = null
let secondPassFinalizer: RemoteSecondPassFinalizer | null = null

port?.on('message', (event) => {
  const raw = event as {
    ports?: Array<
      Partial<SecondPassPortLike> & {
        on?: (ev: string, fn: (e: unknown) => void) => void
        start?: () => void
        close?: () => void
      }
    >
  }
  const payload = unwrapUtilityMessage<HostToUtility>(event)
  if (payload?.type === 'audio-port' && Array.isArray(raw?.ports) && raw.ports[0]) {
    audioPort?.close?.()
    const transferred = raw.ports[0]
    audioPort = transferred
    transferred.on?.('message', (portEvent) => {
      const msg = unwrapUtilityMessage<HostToUtility>(portEvent)
      void handle(msg)
    })
    transferred.start?.()
    return
  }
  if (
    payload?.type === 'second-pass-port' &&
    Array.isArray(raw?.ports) &&
    raw.ports[0] &&
    typeof raw.ports[0].postMessage === 'function'
  ) {
    secondPassFinalizer?.dispose()
    secondPassFinalizer = new RemoteSecondPassFinalizer(raw.ports[0] as SecondPassPortLike)
    return
  }
  void handle(payload)
})

async function handle(message: HostToUtility): Promise<void> {
  try {
    if (message.type === 'start') {
      unsubHypothesis?.()
      unsubHypothesis = null
      await activeEngine?.stop()
      const remotePass2 =
        secondPassFinalizer &&
        message.config.backendId === 'nemotron-en' &&
        message.config.secondPassPackDirectory
          ? secondPassFinalizer
          : null
      if (remotePass2 && message.config.secondPassPackDirectory) {
        // Warm up Pass-2 Parakeet asynchronously so Pass-1 Nemotron starts transcribing immediately (VRS-360).
        void remotePass2
          .init(message.config.secondPassPackDirectory, dualPassParakeetThreads())
          .catch(() => false)
      }
      try {
        activeEngine = isAsrPackId(message.config.backendId)
          ? new PackedAsrEngine(
              message.config.backendId,
              message.config.packDirectory,
              remotePass2
                ? () => ({
                    isAvailable: () => remotePass2.isAvailable(),
                    isPending: () => remotePass2.isPending(),
                    transcribe: (samples, sampleRate, signal) =>
                      remotePass2.transcribe(samples, sampleRate ?? AUDIO_SAMPLE_RATE, signal),
                    dispose: () => remotePass2.resetDecoder()
                  })
                : undefined
            )
          : message.config.backendId === ZIPFORMER_EN_BACKEND_ID
            ? new SherpaZipformerEngine()
            : createMoonshineWithScheduler()
        unsubHypothesis = activeEngine.onHypothesis((hypothesis) => {
          send({ type: 'hypothesis', hypothesis })
        })
        if (message.context) {
          await activeEngine.updateContext?.(message.context)
        }
        // Load ASR model outside scheduleMl so cold-start downloads/init never freeze other ML jobs.
        await activeEngine.start(message.config)
      } catch (startError) {
        remotePass2?.resetDecoder()
        throw startError
      }
      send({ type: 'ready' })
      return
    }
    if (message.type === 'pcm') {
      activeEngine?.pushAudio(new Float32Array(message.samples), message.timing)
      return
    }
    if (message.type === 'speech-end') {
      activeEngine?.notifySpeechEnd?.()
      return
    }
    if (message.type === 'reset') {
      activeEngine?.resetBuffer?.()
      return
    }
    if (message.type === 'update-context') {
      await activeEngine?.updateContext?.(message.context)
      return
    }
    if (message.type === 'set-performance-mode') {
      activeEngine?.setPerformanceMode?.(message.performanceMode)
      return
    }
    if (message.type === 'ml-lock-ack') {
      const resolve = ackResolve
      ackResolve = null
      resolve?.()
      return
    }
    if (message.type === 'stop') {
      unsubHypothesis?.()
      unsubHypothesis = null
      await activeEngine?.stop()
      secondPassFinalizer?.resetDecoder()
      activeEngine = null
      send({ type: 'stopped' })
    }
  } catch (error) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  }
}
