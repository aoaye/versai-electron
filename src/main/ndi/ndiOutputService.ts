import {
  NDI_AUDIO_SAMPLE_RATE,
  NewestPreferringFrameQueue,
  defaultNdiOutputSettings,
  isNdiPlatformSupported,
  isNdiStartAllowed,
  normalizeNdiOutputSettings,
  resamplePcm16kMonoToNdi48kStereo,
  resolveHonestNdiPhase,
  type NdiOutputSettings,
  type NdiRuntimeDiagnostics,
  type NdiRuntimeStatus,
  type NdiStatusPhase
} from '../../shared/ndi'
import { getVadPipeline } from '../audio/vadPipeline'
import { createStreamWindow, getMainWindow, getStreamWindow } from '../windowManager'
import { NdiSenderHost } from './ndiSenderHost'
import { resolveNdiRuntimeDir, resolveNdiSenderBinary } from './paths'

export type NdiStatusListener = (status: NdiRuntimeStatus) => void

const FRAME_QUEUE_CAP = 2
const RECONNECT_BUDGET = 3
const CAPTURE_SLACK_MS = 4

/** Soft-unblock until VRS-187: product path treats capability as granted. */
const PRODUCT_HAS_NDI_CAPABILITY = true

function emptyDiagnostics(partial?: Partial<NdiRuntimeDiagnostics>): NdiRuntimeDiagnostics {
  return {
    framesAccepted: 0,
    framesDropped: 0,
    audioChunksAccepted: 0,
    lastError: null,
    senderPid: null,
    platformSupported: isNdiPlatformSupported(),
    runtimePresent: resolveNdiSenderBinary() !== null,
    ...partial
  }
}

function requiresSenderRestart(prev: NdiOutputSettings, next: NdiOutputSettings): boolean {
  return (
    prev.width !== next.width ||
    prev.height !== next.height ||
    prev.fps !== next.fps ||
    prev.transparent !== next.transparent ||
    prev.audioSource !== next.audioSource ||
    prev.colorRange !== next.colorRange
  )
}

function requiresSenderRename(prev: NdiOutputSettings, next: NdiOutputSettings): boolean {
  return prev.sourceName !== next.sourceName
}

export class NdiOutputService {
  private settings: NdiOutputSettings = defaultNdiOutputSettings()
  private phase: NdiStatusPhase = 'disabled'
  private diagnostics = emptyDiagnostics()
  private detail = 'NDI disabled'
  private readonly listeners = new Set<NdiStatusListener>()
  private host: NdiSenderHost | null = null
  private readonly videoQueue = new NewestPreferringFrameQueue<Buffer>(FRAME_QUEUE_CAP)
  private lastQueueDropped = 0
  private captureTimer: ReturnType<typeof setInterval> | null = null
  private silenceTimer: ReturnType<typeof setInterval> | null = null
  private captureInFlight = false
  private unsubscribePcm: (() => void) | null = null
  private reconnectAttempts = 0
  private wantsRunning = false
  private hasCapability = PRODUCT_HAS_NDI_CAPABILITY
  private lastSenderDropped = 0

  subscribe(listener: NdiStatusListener): () => void {
    this.listeners.add(listener)
    listener(this.getStatus())
    return () => {
      this.listeners.delete(listener)
    }
  }

  getStatus(): NdiRuntimeStatus {
    const phase = resolveHonestNdiPhase({
      desired: this.phase,
      diagnostics: this.diagnostics
    })
    return {
      phase,
      settings: this.settings,
      diagnostics: { ...this.diagnostics },
      detail: this.detail
    }
  }

  /** Test / future entitlement hook. */
  setCapability(hasCapability: boolean): void {
    this.hasCapability = hasCapability
    if (!isNdiStartAllowed(hasCapability) && this.wantsRunning) {
      void this.stop('capability unavailable')
    }
  }

  applySettings(raw: unknown): NdiRuntimeStatus {
    const prev = this.settings
    const next = normalizeNdiOutputSettings(raw)
    const wasEnabled = prev.enabled
    this.settings = next

    if (!next.enabled) {
      void this.stop('disabled in settings')
      return this.getStatus()
    }

    if (next.enabled && next.startOnEnable && (!wasEnabled || !this.wantsRunning)) {
      void this.start()
      this.emit()
      return this.getStatus()
    }

    if (this.wantsRunning) {
      if (requiresSenderRestart(prev, next)) {
        void this.restart('profile transport updated')
      } else if (requiresSenderRename(prev, next)) {
        // Rename without tearing down capture loop / child process.
        this.host?.sendStart(next)
        this.detail = 'source renamed'
      }
    }

    this.emit()
    return this.getStatus()
  }

  async start(): Promise<NdiRuntimeStatus> {
    this.diagnostics = emptyDiagnostics({
      platformSupported: isNdiPlatformSupported(),
      runtimePresent: resolveNdiSenderBinary() !== null
    })
    this.lastSenderDropped = 0
    this.lastQueueDropped = 0

    if (!this.diagnostics.platformSupported) {
      this.setPhase('unavailable', 'NDI is not enabled on this platform yet')
      return this.getStatus()
    }
    if (!this.diagnostics.runtimePresent) {
      this.setPhase(
        'unavailable',
        'NDI runtime not packaged — run make -C native/ndi-sender package-runtime'
      )
      return this.getStatus()
    }
    if (!isNdiStartAllowed(this.hasCapability)) {
      this.setPhase('disabled', 'NDI requires integration.ndi capability')
      return this.getStatus()
    }
    if (!this.settings.enabled) {
      this.setPhase('disabled', 'NDI disabled in settings')
      return this.getStatus()
    }

    this.wantsRunning = true
    this.setPhase('starting', 'starting NDI sender')
    this.ensureStreamWindow()
    this.requestStreamPayloadResync()
    if (!this.spawnHost()) {
      this.setPhase('failed', this.diagnostics.lastError ?? 'failed to spawn sender')
      return this.getStatus()
    }
    this.startCaptureLoop()
    this.startAudio()
    return this.getStatus()
  }

  async stop(reason = 'stopped'): Promise<NdiRuntimeStatus> {
    this.wantsRunning = false
    this.reconnectAttempts = 0
    this.clearTimers()
    this.unsubscribeAudio()
    this.videoQueue.clear()
    this.host?.stop()
    this.host = null
    this.diagnostics.senderPid = null
    this.setPhase('disabled', reason)
    return this.getStatus()
  }

  dispose(): void {
    void this.stop('app quit')
    this.listeners.clear()
  }

  private async restart(reason: string): Promise<void> {
    const enabled = this.settings.enabled
    await this.stop(reason)
    this.settings = { ...this.settings, enabled }
    await this.start()
  }

  private spawnHost(): boolean {
    const binary = resolveNdiSenderBinary()
    const libDir = resolveNdiRuntimeDir()
    if (!binary || !libDir) {
      this.diagnostics.lastError = 'runtime missing'
      return false
    }
    this.host?.stop()
    this.lastSenderDropped = 0
    this.host = new NdiSenderHost({
      onStatus: (line) => this.onSenderStatus(line),
      onExit: (code) => this.onSenderExit(code),
      onError: (message) => {
        this.diagnostics.lastError = message
        this.emit()
      }
    })
    const ok = this.host.start(binary, libDir)
    if (!ok) return false
    this.diagnostics.senderPid = this.host.pid
    return this.host.sendStart(this.settings)
  }

  private onSenderStatus(line: {
    phase?: string
    detail?: string
    framesAccepted?: number
    framesDropped?: number
    audioChunksAccepted?: number
  }): void {
    if (typeof line.framesAccepted === 'number') {
      this.diagnostics.framesAccepted = line.framesAccepted
    }
    // Sender reports cumulative drops — assign, don't accumulate.
    if (typeof line.framesDropped === 'number') {
      const senderDrops = line.framesDropped
      const delta = Math.max(0, senderDrops - this.lastSenderDropped)
      this.lastSenderDropped = senderDrops
      if (delta > 0) this.diagnostics.framesDropped += delta
    }
    if (typeof line.audioChunksAccepted === 'number') {
      this.diagnostics.audioChunksAccepted = line.audioChunksAccepted
    }
    if (this.host) {
      const bp = this.host.droppedDueToBackpressure
      // fold backpressure drops into diagnostics via delta on drain path
      void bp
    }
    if (typeof line.detail === 'string' && line.detail) {
      this.detail = line.detail
    }
    const mapped = mapSenderPhase(line.phase)
    if (mapped) {
      this.phase = resolveHonestNdiPhase({
        desired: mapped,
        diagnostics: this.diagnostics
      })
    }
    this.emit()
  }

  private onSenderExit(code: number | null): void {
    this.host = null
    this.diagnostics.senderPid = null
    if (!this.wantsRunning) return
    this.reconnectAttempts += 1
    if (this.reconnectAttempts > RECONNECT_BUDGET) {
      this.setPhase('failed', `sender exited (code ${code ?? 'null'})`)
      this.clearTimers()
      return
    }
    this.setPhase('reconnecting', `sender exited; reconnect ${this.reconnectAttempts}`)
    setTimeout(() => {
      if (!this.wantsRunning) return
      if (!this.spawnHost()) {
        this.setPhase('failed', this.diagnostics.lastError ?? 'reconnect failed')
        return
      }
      this.startCaptureLoop()
      this.startAudio()
    }, 500 * this.reconnectAttempts)
  }

  private ensureStreamWindow(): void {
    let win = getStreamWindow()
    if (!win || win.isDestroyed()) {
      createStreamWindow(undefined, { transparent: this.settings.transparent })
      win = getStreamWindow()
    }
    if (win && !win.isDestroyed() && !win.isVisible()) {
      win.showInactive?.()
      if (!win.isVisible()) win.show()
    }
  }

  /** Ask the operator renderer to push Live payloads into the Stream window. */
  private requestStreamPayloadResync(): void {
    const main = getMainWindow()
    if (main && !main.isDestroyed()) {
      main.webContents.send('ndi:stream-window-ready')
    }
  }

  private startCaptureLoop(): void {
    this.clearCaptureTimer()
    const intervalMs = Math.max(8, Math.floor(1000 / this.settings.fps) - CAPTURE_SLACK_MS)
    this.captureTimer = setInterval(() => {
      void this.captureTick()
    }, intervalMs)
  }

  private async captureTick(): Promise<void> {
    if (!this.wantsRunning || this.captureInFlight) {
      if (this.captureInFlight) {
        this.diagnostics.framesDropped += 1
        this.maybeDegrade('capture backlog')
      }
      return
    }
    const win = getStreamWindow()
    if (!win || win.isDestroyed()) {
      this.ensureStreamWindow()
      this.requestStreamPayloadResync()
      this.diagnostics.framesDropped += 1
      this.maybeDegrade('stream window missing')
      return
    }

    this.captureInFlight = true
    try {
      const image = await win.webContents.capturePage()
      const size = image.getSize()
      let bgra = image.toBitmap()
      if (size.width !== this.settings.width || size.height !== this.settings.height) {
        const expected = size.width * size.height * 4
        if (bgra.length < expected) {
          this.diagnostics.framesDropped += 1
          return
        }
        bgra = bgra.subarray(0, expected)
        if (this.diagnostics.framesAccepted === 0) {
          this.settings = {
            ...this.settings,
            width: size.width,
            height: size.height
          }
          this.host?.sendStart(this.settings)
        }
      }
      this.videoQueue.push(Buffer.from(bgra))
      this.drainVideoQueue()
    } catch (err) {
      this.diagnostics.lastError = err instanceof Error ? err.message : String(err)
      this.diagnostics.framesDropped += 1
      this.maybeDegrade('capture failed')
    } finally {
      this.captureInFlight = false
    }
  }

  private drainVideoQueue(): void {
    const frame = this.videoQueue.takeNewest()
    const afterDrops = this.videoQueue.droppedFrames
    const delta = afterDrops - this.lastQueueDropped
    this.lastQueueDropped = afterDrops
    if (delta > 0) this.diagnostics.framesDropped += delta
    if (!frame || !this.host) return
    const beforeBp = this.host.droppedDueToBackpressure
    const ok = this.host.sendVideo(frame)
    const bpDelta = this.host.droppedDueToBackpressure - beforeBp
    if (bpDelta > 0) this.diagnostics.framesDropped += bpDelta
    if (!ok) {
      this.maybeDegrade('send pipe backpressure')
      return
    }
    if (this.phase === 'starting' || this.phase === 'reconnecting') {
      this.detail = 'frames queued to sender'
      this.emit()
    }
  }

  private startAudio(): void {
    this.unsubscribeAudio()
    this.clearSilenceTimer()
    if (this.settings.audioSource === 'program') {
      this.unsubscribePcm = getVadPipeline().subscribePcm((pcm16) => {
        this.pushProgramAudio(pcm16)
      })
      return
    }
    const samples = Math.floor(NDI_AUDIO_SAMPLE_RATE * 0.02)
    const silence = new Float32Array(samples * 2)
    this.silenceTimer = setInterval(() => {
      this.host?.sendAudio(silence, 2, NDI_AUDIO_SAMPLE_RATE)
    }, 20)
  }

  private pushProgramAudio(pcm16: Int16Array): void {
    if (!this.host) return
    const stereo = resamplePcm16kMonoToNdi48kStereo(pcm16)
    const beforeBp = this.host.droppedDueToBackpressure
    if (this.host.sendAudio(stereo, 2, NDI_AUDIO_SAMPLE_RATE)) {
      this.diagnostics.audioChunksAccepted += 1
    } else {
      const bpDelta = this.host.droppedDueToBackpressure - beforeBp
      if (bpDelta > 0) this.diagnostics.framesDropped += bpDelta
    }
  }

  private unsubscribeAudio(): void {
    this.unsubscribePcm?.()
    this.unsubscribePcm = null
  }

  private maybeDegrade(detail: string): void {
    if (this.phase === 'live' || this.phase === 'starting') {
      this.phase = this.diagnostics.framesAccepted > 0 ? 'degraded' : 'starting'
      this.detail = detail
      this.emit()
    }
  }

  private setPhase(phase: NdiStatusPhase, detail: string): void {
    this.phase = phase
    this.detail = detail
    this.emit()
  }

  private emit(): void {
    const status = this.getStatus()
    for (const listener of this.listeners) listener(status)
  }

  private clearTimers(): void {
    this.clearCaptureTimer()
    this.clearSilenceTimer()
  }

  private clearCaptureTimer(): void {
    if (this.captureTimer) {
      clearInterval(this.captureTimer)
      this.captureTimer = null
    }
  }

  private clearSilenceTimer(): void {
    if (this.silenceTimer) {
      clearInterval(this.silenceTimer)
      this.silenceTimer = null
    }
  }
}

function mapSenderPhase(phase: string | undefined): NdiStatusPhase | null {
  switch (phase) {
    case 'unavailable':
    case 'disabled':
    case 'starting':
    case 'live':
    case 'degraded':
    case 'reconnecting':
    case 'failed':
      return phase
    default:
      return null
  }
}

let service: NdiOutputService | null = null

export function getNdiOutputService(): NdiOutputService {
  if (!service) service = new NdiOutputService()
  return service
}

export function resetNdiOutputService(): void {
  service?.dispose()
  service = null
}
