import { PackedAsrEngine } from './packedAsrEngine'
import { getTranscriptStabilizer } from './transcriptStabilizer'
import { isAsrPackId } from '../../shared/transcription/modelPacks'
import {
  getElectronUtilityFork,
  resolveUtilityModulePath,
  unwrapUtilityMessage,
  type ForkFn as SharedForkFn,
  type UtilityChild as SharedUtilityChild
} from '../ml/utilityProcessHost'
import { pcm16ToFloat32 } from '../../shared/audioPcm'
import {
  MOONSHINE_BASE_BACKEND_ID,
  MOONSHINE_TINY_BACKEND_ID,
  WHISPER_TINY_EN_BACKEND_ID,
  ZIPFORMER_EN_BACKEND_ID,
  type SystemPerformanceMode,
  type TranscriptionConfig,
  type TranscriptionEngine,
  type TranscriptionHypothesis,
  type TranscriptionPhase,
  type TranscriptionStatus,
  defaultTranscriptionConfig
} from '../../shared/transcription'
import { SherpaZipformerEngine } from './sherpaZipformerEngine'
import { getVadPipeline } from '../audio/vadPipeline'
import {
  createTranscriptionBackend,
  hasTranscriptionBackend,
  registerTranscriptionBackend
} from './backends'
import { DecodeScheduler } from './decodeScheduler'
import { MoonshineTransformersEngine, type CreateAsrFn } from './moonshineTransformersEngine'
import { withMlLock } from './mlSerialize'
import type { HostToUtility, UtilityToHost } from './utilityProtocol'
import type {
  TranscriptionContext,
  TranscriptionContextLayers
} from '../../shared/transcriptionContext'
import { TranscriptionContextStack } from './transcriptionContextStack'

export type UtilityChild = SharedUtilityChild<HostToUtility>

export type ForkFn = SharedForkFn<HostToUtility>

export interface TranscriptionHostOptions {
  inProcess?: boolean
  fork?: ForkFn
  utilityModulePath?: string
  createEngine?: (reportFailure: (message: string) => void) => TranscriptionEngine
  contextStack?: TranscriptionContextStack
}

export function createMoonshineTranscriptionEngine(options?: {
  createAsr?: CreateAsrFn
  onDecodeError?: (error: unknown) => void
}): TranscriptionEngine {
  const decoder = new MoonshineTransformersEngine(options)
  const scheduler = new DecodeScheduler(
    {
      id: decoder.id,
      capabilities: decoder.capabilities,
      decodeWindow: (pcm) => decoder.decodeWindow(pcm),
      stop: () => decoder.stop(),
      updateContext: (context) => decoder.updateContext(context)
    },
    options?.onDecodeError
  )
  return {
    id: decoder.id,
    capabilities: decoder.capabilities,
    async start(config) {
      await decoder.start(config)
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

export class TranscriptionHost {
  private phase: TranscriptionPhase = 'idle'
  private config = defaultTranscriptionConfig()
  private error: string | null = null
  private child: UtilityChild | null = null
  private secondPassChild: UtilityChild | null = null
  private audioPort: { postMessage: (msg: HostToUtility) => void; close?: () => void } | null = null
  private engine: TranscriptionEngine | null = null
  private unEngineHypothesis: (() => void) | null = null
  private unpcm: (() => void) | null = null
  private unevents: (() => void) | null = null
  private capturePaused = false
  private readonly pauseListeners = new Set<() => void>()
  onCapturePaused(listener: () => void): () => void {
    this.pauseListeners.add(listener)
    return () => this.pauseListeners.delete(listener)
  }

  private readonly listeners = new Set<(h: TranscriptionHypothesis) => void>()
  private readonly statusListeners = new Set<(status: TranscriptionStatus) => void>()
  private readonly options: TranscriptionHostOptions
  private mlLockDepth = 0
  private mlLockRelease: (() => void) | null = null
  private startGeneration = 0
  private readonly contextStack: TranscriptionContextStack

  constructor(options: TranscriptionHostOptions = {}) {
    this.options = options
    this.contextStack = options.contextStack ?? new TranscriptionContextStack()
  }

  getContext(): TranscriptionContext {
    return this.contextStack.getContext()
  }

  async updateContext(patch: TranscriptionContextLayers): Promise<TranscriptionContext> {
    const context = this.contextStack.applyLayers(patch)
    await this.forwardContext(context)
    return context
  }

  async enterSongContext(
    lyricLines: readonly string[],
    songTitle?: string
  ): Promise<TranscriptionContext> {
    const context = this.contextStack.enterSongContext(lyricLines, songTitle)
    await this.forwardContext(context)
    return context
  }

  async exitSongContext(): Promise<TranscriptionContext> {
    const context = this.contextStack.exitSongContext()
    await this.forwardContext(context)
    return context
  }

  async setCustomVocabulary(terms: readonly string[]): Promise<TranscriptionContext> {
    const context = this.contextStack.setCustomVocabulary(terms)
    await this.forwardContext(context)
    return context
  }

  setCapturePaused(paused: boolean): void {
    if (this.capturePaused === paused) return
    this.capturePaused = paused
    if (paused) {
      this.resetSession()
      getTranscriptStabilizer().reset()
      for (const listener of this.pauseListeners) listener()
    }
  }

  isCapturePaused(): boolean {
    return this.capturePaused
  }

  setPerformanceMode(mode: SystemPerformanceMode): void {
    this.config = { ...this.config, performanceMode: mode }
    this.engine?.setPerformanceMode?.(mode)
    this.child?.postMessage({ type: 'set-performance-mode', performanceMode: mode })
  }

  getPerformanceMode(): SystemPerformanceMode {
    return this.config.performanceMode ?? 'basic'
  }

  getStatus(): TranscriptionStatus {
    return {
      phase: this.phase,
      backendId: this.config.backendId,
      modelId: this.config.modelId,
      policy: this.config.policy,
      windowMs: this.config.windowMs,
      profileId: this.config.profileId,
      hypothesisContract: this.config.hypothesisContract,
      consumerTier: this.config.consumerTier,
      spokenLanguage: this.config.spokenLanguage,
      error: this.error
    }
  }

  onStatus(cb: (status: TranscriptionStatus) => void): () => void {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }

  private publishStatus(): void {
    const status = this.getStatus()
    for (const listener of this.statusListeners) listener(status)
  }

  onHypothesis(cb: (hypothesis: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  async start(partial?: Partial<TranscriptionConfig>): Promise<void> {
    const generation = ++this.startGeneration
    await this.detach()
    if (generation !== this.startGeneration) return

    this.config = defaultTranscriptionConfig({
      ...partial,
      backendId: partial?.backendId ?? ZIPFORMER_EN_BACKEND_ID
    })
    this.error = null
    this.phase = 'loading'
    this.publishStatus()

    try {
      ensureTransformersAsrBackendsRegistered()
      const useInProcess = this.options.inProcess === true || !this.options.fork
      if (useInProcess) {
        await this.startInProcess()
      } else {
        await this.startUtility()
      }
      if (generation !== this.startGeneration) {
        return
      }
      this.attachCapture()
      this.phase = 'running'
      this.publishStatus()
    } catch (error: unknown) {
      if (generation !== this.startGeneration) return
      this.phase = 'error'
      this.error = error instanceof Error ? error.message : String(error)
      this.publishStatus()
      await this.detach()
      throw error
    }
  }

  async stop(): Promise<void> {
    const generation = ++this.startGeneration
    this.contextStack.applyLayers({ recent: [] })
    await this.detach()
    if (generation !== this.startGeneration) return
    this.phase = 'idle'
    this.error = null
    this.publishStatus()
  }

  private async forwardContext(context: TranscriptionContext): Promise<void> {
    if (this.engine?.updateContext) {
      await this.engine.updateContext(context)
      return
    }
    this.child?.postMessage({ type: 'update-context', context })
  }

  resetSession(): void {
    this.engine?.resetBuffer?.()
    if (this.audioPort) this.audioPort.postMessage({ type: 'reset' })
    else this.child?.postMessage({ type: 'reset' })
  }

  private emitHypothesis(hypothesis: TranscriptionHypothesis): void {
    // Utility results queued before reset can arrive while worship owns the input.
    if (this.capturePaused) return
    for (const listener of this.listeners) {
      listener(hypothesis)
    }
  }

  private async startInProcess(): Promise<void> {
    let active = false
    const engine: TranscriptionEngine =
      this.options.createEngine?.((message) => {
        if (!active || this.engine !== engine) return
        this.error = message
        this.phase = 'error'
        this.publishStatus()
        void this.detach()
      }) ??
      (isAsrPackId(this.config.backendId)
        ? new PackedAsrEngine(this.config.backendId, this.config.packDirectory)
        : !hasTranscriptionBackend(this.config.backendId) &&
            this.config.backendId === ZIPFORMER_EN_BACKEND_ID
          ? new SherpaZipformerEngine()
          : createTranscriptionBackend(this.config.backendId))
    await engine.updateContext?.(this.contextStack.getContext())
    await engine.start(this.config)
    this.engine = engine
    active = true
    this.unEngineHypothesis = engine.onHypothesis((h) => this.emitHypothesis(h))
  }

  private async startUtility(): Promise<void> {
    const fork = this.options.fork
    if (!fork) {
      throw new Error('Transcription utility fork is not available')
    }
    const modulePath = this.options.utilityModulePath ?? resolveTranscriptionUtilityPath(__dirname)
    const child = fork(modulePath)
    this.child = child

    await new Promise<void>((resolve, reject) => {
      let settled = false
      let handshake: { onReady: () => void; onStartError: (message: string) => void } | undefined
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        handshake = undefined
        clearTimeout(timer)
        reject(error)
      }
      const timer = setTimeout(() => {
        fail(new Error('Transcription utility did not become ready'))
      }, 120_000)
      handshake = {
        onReady: () => {
          if (settled) return
          settled = true
          handshake = undefined
          clearTimeout(timer)
          resolve()
        },
        onStartError: (message) => fail(new Error(message))
      }
      child.on('message', (arg: unknown) => {
        if (this.child !== child) return
        const data = unwrapUtilityMessage<UtilityToHost | undefined>(arg)
        this.handleUtilityMessage(data, handshake)
      })
      child.on('exit', () => {
        if (this.child !== child) {
          if (!settled) fail(new Error('Transcription utility process exited'))
          return
        }
        if (!settled) {
          fail(new Error('Transcription utility process exited'))
          return
        }
        if (this.phase === 'running' || this.phase === 'loading') {
          this.phase = 'error'
          this.error = 'Transcription utility process exited'
          this.publishStatus()
          void this.detach()
        }
      })
      this.setupSecondPassUtility(child)
      child.postMessage({
        type: 'start',
        config: this.config,
        context: this.contextStack.getContext()
      })
    })
  }

  private handleUtilityMessage(
    data: UtilityToHost | undefined,
    start?: { onReady: () => void; onStartError: (message: string) => void }
  ): void {
    if (!data || typeof data !== 'object' || !('type' in data)) return
    if (data.type === 'ready') {
      start?.onReady()
      return
    }
    if (data.type === 'hypothesis') {
      if (this.phase === 'running' && this.error) {
        this.error = null
        this.publishStatus()
      }
      this.emitHypothesis(data.hypothesis)
      return
    }
    if (data.type === 'ml-lock') {
      void this.handleUtilityMlLock(data.held)
      return
    }
    if (data.type === 'decode-error') {
      this.error = data.message
      this.publishStatus()
      return
    }
    if (data.type === 'error') {
      this.phase = 'error'
      this.error = data.message
      if (start) {
        start.onStartError(data.message)
        return
      }
      this.publishStatus()
      void this.detach()
    }
  }

  private async handleUtilityMlLock(held: boolean): Promise<void> {
    if (held) {
      await this.acquireMainMlLock()
      this.child?.postMessage({ type: 'ml-lock-ack' })
      return
    }
    this.releaseMainMlLock()
  }

  private async acquireMainMlLock(): Promise<void> {
    this.mlLockDepth += 1
    if (this.mlLockDepth !== 1) return
    await new Promise<void>((acquired) => {
      void withMlLock(
        async () => {
          acquired()
          if (this.mlLockDepth === 0) return
          await new Promise<void>((resolve) => {
            this.mlLockRelease = resolve
          })
        },
        { class: 'asr' }
      )
    })
  }

  private releaseMainMlLock(): void {
    if (this.mlLockDepth === 0) return
    this.mlLockDepth -= 1
    if (this.mlLockDepth > 0) return
    const release = this.mlLockRelease
    this.mlLockRelease = null
    release?.()
  }

  private attachCapture(): void {
    const vad = getVadPipeline()
    this.setupAudioPort()
    const continuous = this.engine?.audioInput === 'continuous'
    const onPcm: Parameters<typeof vad.subscribePcm>[0] = (pcm16, timing) => {
      if (this.capturePaused) return
      const float = pcm16ToFloat32(pcm16)
      this.engine?.pushAudio(float, timing)
      const msg: HostToUtility = { type: 'pcm', samples: float.slice().buffer, timing }
      if (this.audioPort) {
        this.audioPort.postMessage(msg)
      } else if (this.child) {
        this.child.postMessage(msg)
      }
    }
    this.unpcm = continuous ? vad.subscribeRawPcm(onPcm) : vad.subscribePcm(onPcm)
    if (continuous) return
    this.unevents = vad.subscribeEvents((event) => {
      if (this.capturePaused || event.type !== 'speechEnd') return
      this.engine?.notifySpeechEnd?.()
      if (this.audioPort) {
        this.audioPort.postMessage({ type: 'speech-end' })
      } else {
        this.child?.postMessage({ type: 'speech-end' })
      }
    })
  }

  private setupSecondPassUtility(child: UtilityChild): void {
    const fork = this.options.fork
    if (!fork || this.config.backendId !== 'nemotron-en' || !this.config.secondPassPackDirectory) {
      return
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const electron = require('electron') as {
        MessageChannelMain?: new () => { port1: unknown; port2: unknown }
      }
      if (typeof electron?.MessageChannelMain !== 'function') return
      const channel = new electron.MessageChannelMain()
      const secondChild = fork(resolveSecondPassUtilityPath(__dirname))
      this.secondPassChild = secondChild
      secondChild.on('message', () => {
        // Ensures utilityProcessHost forwards inference-observation / metrics telemetry to main.
      })
      secondChild.on('exit', () => {
        if (this.secondPassChild === secondChild) {
          this.secondPassChild = null
        }
      })
      secondChild.postMessage({ type: 'second-pass-port' }, [channel.port1])
      child.postMessage({ type: 'second-pass-port' }, [channel.port2])
    } catch {
      // Non-Electron test environment falls back to in-utility ParakeetOfflineDecoder
    }
  }

  private setupAudioPort(): void {
    this.audioPort?.close?.()
    this.audioPort = null
    if (!this.child) return
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const electron = require('electron') as {
        MessageChannelMain?: new () => {
          port1: {
            postMessage: (msg: HostToUtility) => void
            start?: () => void
            close?: () => void
          }
          port2: unknown
        }
      }
      if (typeof electron?.MessageChannelMain === 'function') {
        const channel = new electron.MessageChannelMain()
        this.child.postMessage({ type: 'audio-port' }, [channel.port2])
        channel.port1.start?.()
        this.audioPort = channel.port1
      }
    } catch {
      // Non-Electron test environment falls back to child.postMessage
    }
  }

  private async detach(): Promise<void> {
    this.unpcm?.()
    this.unevents?.()
    this.unpcm = null
    this.unevents = null
    this.audioPort?.close?.()
    this.audioPort = null
    this.mlLockDepth = 0
    const release = this.mlLockRelease
    this.mlLockRelease = null
    release?.()
    this.unEngineHypothesis?.()
    this.unEngineHypothesis = null
    const engine = this.engine
    this.engine = null
    if (engine) await engine.stop()
    if (this.child) {
      try {
        this.child.postMessage({ type: 'stop' })
      } catch {
        // Child may already be closed
      }
      this.child.kill()
      this.child = null
    }
    if (this.secondPassChild) {
      try {
        this.secondPassChild.postMessage({ type: 'stop' })
      } catch {
        // Second-pass child may already be closed
      }
      this.secondPassChild.kill()
      this.secondPassChild = null
    }
  }
}

function ensureTransformersAsrBackendsRegistered(): void {
  const factory = (): TranscriptionEngine => createMoonshineTranscriptionEngine()
  for (const id of [
    MOONSHINE_BASE_BACKEND_ID,
    MOONSHINE_TINY_BACKEND_ID,
    WHISPER_TINY_EN_BACKEND_ID
  ]) {
    if (!hasTranscriptionBackend(id)) {
      registerTranscriptionBackend(id, factory)
    }
  }
}

export function resolveTranscriptionUtilityPath(fromDir: string): string {
  return resolveUtilityModulePath(fromDir, 'transcriptionUtility.js')
}

export function resolveSecondPassUtilityPath(fromDir: string): string {
  return resolveUtilityModulePath(fromDir, 'secondPassUtility.js')
}

let host: TranscriptionHost | null = null

export function getTranscriptionHost(): TranscriptionHost {
  if (!host) {
    host = createDefaultHost()
  }
  return host
}

function createDefaultHost(): TranscriptionHost {
  try {
    const fork = getElectronUtilityFork<HostToUtility>()
    if (fork) {
      return new TranscriptionHost({
        inProcess: false,
        fork
      })
    }
  } catch {
    // Jest / non-Electron
  }
  return new TranscriptionHost({ inProcess: true })
}

export function setTranscriptionHostForTests(next: TranscriptionHost | null): void {
  host = next
}
