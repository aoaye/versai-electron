import workletUrl from './pcmCaptureProcessor.js?url&no-inline'
import {
  AUDIO_FRAME_TARGET_SAMPLES,
  DEFAULT_INPUT_CHANNEL_MODE,
  SYSTEM_DEFAULT_AUDIO_DEVICE_ID,
  normalizeInputChannelMode,
  type AudioDeviceInfo,
  type InputChannelMode
} from '../../../shared/audioCapture'
import {
  createAudioTopology,
  summarizeAudioTopology,
  type AudioTopology
} from '../../../shared/audioTopology'
import { downsampleTo16kHz, floatToPcm16 } from '../../../shared/audioPcm'
import { INPUT_DEVICE_DISCONNECTED_MESSAGE } from './missingInputDevice'

export interface AudioCaptureStartOptions {
  deviceId?: string
  processingEnabled: boolean
  /** When false, opens capture (e.g. for recording/LTC) without pushing ASR/VAD frames. Defaults to true. */
  liveCaptureEnabled?: boolean
}

export interface AudioCaptureStartResult {
  generation: number
  started: boolean
  fallbackToDefault: boolean
}

export type AudioLevelListener = (rms: number) => void
export type AudioErrorListener = (message: string) => void
export interface AudioLtcChannelSample {
  channelIndex: number
  samples: Float32Array
  arrivedAtWallMs: number
}
export type AudioLtcListener = (sample: AudioLtcChannelSample) => void

const PROCESSOR_NAME = 'pcm-capture-processor'

const PROCESSING_CONSTRAINTS = new Set(['echoCancellation', 'noiseSuppression', 'autoGainControl'])

function failedConstraintName(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('constraint' in error)) return null
  const constraint = (error as { constraint: unknown }).constraint
  return typeof constraint === 'string' && constraint.length > 0 ? constraint : null
}

function isNotFoundDeviceError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('name' in error)) return false
  const name = String((error as { name: string }).name)
  return name === 'NotFoundError' || name === 'DevicesNotFoundError'
}

function isOverconstrainedError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('name' in error)) return false
  const name = String((error as { name: string }).name)
  return name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError'
}

/** Exact deviceId failures (or unnamed Overconstrained with a selected id) may fall back. */
function isMissingSelectedDevice(error: unknown): boolean {
  if (isNotFoundDeviceError(error)) return true
  if (!isOverconstrainedError(error)) return false
  const constraint = failedConstraintName(error)
  if (constraint === 'deviceId') return true
  // Some Chromium builds omit `.constraint` when exact deviceId is gone.
  return constraint === null
}

function isProcessingConstraintFailure(error: unknown): boolean {
  if (!isOverconstrainedError(error)) return false
  const constraint = failedConstraintName(error)
  return constraint !== null && PROCESSING_CONSTRAINTS.has(constraint)
}

export function mapCaptureError(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    const name = String((error as { name: string }).name)
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone access was denied. Allow it in system settings to capture live audio.'
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone was found. Connect an input device and try again.'
    }
    if (isProcessingConstraintFailure(error)) {
      return 'This microphone rejected processing settings. Turn off Microphone processing and try again.'
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'The selected input device is unavailable. Another device was not applied.'
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return message || 'Could not start audio capture.'
}

/**
 * Live ASR capture constraints.
 * Do NOT force channelCount:1 here — that would misrepresent multichannel devices.
 * Mono PCM for transcription is produced by the worklet's explicit mono mix tap.
 */
function audioConstraints(processingEnabled: boolean, deviceId?: string): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: processingEnabled,
    noiseSuppression: processingEnabled,
    autoGainControl: processingEnabled
  }
  if (deviceId) {
    audio.deviceId = { exact: deviceId }
  }
  return { audio }
}

/** Inspection constraints: never force mono; read native channelCount/sampleRate. */
function inspectConstraints(deviceId?: string): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false
  }
  if (deviceId) {
    audio.deviceId = { exact: deviceId }
  }
  return { audio }
}

function tryReadChannelCount(track: MediaStreamTrack): number | null {
  const settings = track.getSettings?.() ?? {}
  const caps = track.getCapabilities?.() as
    { channelCount?: { max?: number; min?: number } } | undefined
  const fromSettings =
    typeof settings.channelCount === 'number' && settings.channelCount > 0
      ? settings.channelCount
      : null
  const fromCaps =
    typeof caps?.channelCount?.max === 'number' && caps.channelCount.max > 0
      ? caps.channelCount.max
      : null
  return fromSettings ?? fromCaps
}

function readChannelCount(track: MediaStreamTrack): number {
  const count = tryReadChannelCount(track)
  if (count == null) {
    throw new Error(
      'This input device did not report a channel count. Topology inspection cannot invent mono.'
    )
  }
  return count
}

function readSampleRate(track: MediaStreamTrack): number | null {
  const settings = track.getSettings?.() ?? {}
  return typeof settings.sampleRate === 'number' && settings.sampleRate > 0
    ? settings.sampleRate
    : null
}

function buildTopologyFromValues(
  channelCount: number,
  track: MediaStreamTrack,
  deviceId?: string,
  fallbackSampleRate?: number | null
): AudioTopology {
  const sampleRate =
    readSampleRate(track) ??
    (typeof fallbackSampleRate === 'number' && fallbackSampleRate > 0 ? fallbackSampleRate : null)
  const idPrefix = `device:${deviceId || track.getSettings?.().deviceId || 'default'}`
  return createAudioTopology({
    channelCount,
    provenance: 'CAPTURE_DEVICE',
    idPrefix,
    layout: channelCount === 1 ? 'mono' : channelCount === 2 ? 'stereo' : null,
    sampleRate,
    sampleFormat: 'f32',
    warning:
      channelCount > 2
        ? 'Device channel layout is not standardized — channels are numbered for this session.'
        : null
  })
}

function buildTopologyFromTrack(
  track: MediaStreamTrack,
  deviceId?: string,
  fallbackSampleRate?: number | null
): AudioTopology {
  return buildTopologyFromValues(readChannelCount(track), track, deviceId, fallbackSampleRate)
}

function tryBuildTopologyFromTrack(
  track: MediaStreamTrack,
  deviceId?: string,
  fallbackSampleRate?: number | null
): AudioTopology | null {
  const channelCount = tryReadChannelCount(track)
  if (channelCount == null) return null
  return buildTopologyFromValues(channelCount, track, deviceId, fallbackSampleRate)
}

export class AudioCaptureService {
  private context: AudioContext | null = null
  private contextErrorHandler: (() => void) | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private lowpassFilter: BiquadFilterNode | null = null
  private worklet: AudioWorkletNode | null = null
  private silentGain: GainNode | null = null
  private stream: MediaStream | null = null
  private nativeEndFrame: number | undefined
  private nativeBuffer: Float32Array = new Float32Array(0)
  private sampleRate = 48_000
  private running = false
  private opening = false
  private startGeneration = 0
  private levelListeners = new Set<AudioLevelListener>()
  private errorListeners = new Set<AudioErrorListener>()
  private ltcListeners = new Set<AudioLtcListener>()
  private ltcChannelIndex = -1
  private channelMode: InputChannelMode = DEFAULT_INPUT_CHANNEL_MODE
  private recordingEnabled = false
  private recordingChannelCount = 1
  private liveCaptureEnabled = true
  private activeTopology: AudioTopology | null = null
  private pendingStart: Promise<AudioCaptureStartResult> | null = null

  get isRunning(): boolean {
    return this.running
  }

  get isOpening(): boolean {
    return this.opening
  }

  async waitForPendingStart(): Promise<AudioCaptureStartResult | null> {
    if (!this.pendingStart) return null
    return this.pendingStart
  }

  get currentGeneration(): number {
    return this.startGeneration
  }

  /** Native AudioContext sample rate of the active capture session (0 if stopped). */
  get nativeSampleRate(): number {
    return this.running ? this.sampleRate : 0
  }

  /** Channel count observed from the worklet while running (1+). */
  get captureChannelCount(): number {
    return this.running ? this.recordingChannelCount : 0
  }

  get isRecordingTeeEnabled(): boolean {
    return this.recordingEnabled
  }

  get isLiveCaptureEnabled(): boolean {
    return this.liveCaptureEnabled
  }

  getActiveTopology(): AudioTopology | null {
    return this.running ? this.activeTopology : null
  }

  /** Enable/disable pushing 16 kHz mono frames to main ASR & VAD without stopping the stream. */
  setLiveCaptureEnabled(enabled: boolean): void {
    const wasEnabled = this.liveCaptureEnabled
    this.liveCaptureEnabled = enabled
    if (wasEnabled && !enabled) {
      this.nativeEndFrame = undefined
      this.nativeBuffer = new Float32Array(0)
      void window.api?.audio?.resetVadSession?.()
    }
  }

  /**
   * Enable/disable the multichannel recording tee on the worklet.
   * Does not start/stop capture — caller owns the MediaStream lifecycle.
   */
  setRecordingEnabled(enabled: boolean): void {
    this.recordingEnabled = enabled
    this.worklet?.port.postMessage({ recordingEnabled: enabled })
  }

  /**
   * Select a channel index for LTC tap on the worklet. Pass a negative value
   * (default) to disable the tap. The ASR mono mix is unchanged.
   */
  setLtcChannelIndex(index: number): void {
    const normalized = Number.isInteger(index) && index >= 0 ? index : -1
    this.ltcChannelIndex = normalized
    this.worklet?.port.postMessage({ ltcChannelIndex: normalized })
  }

  /** Currently active LTC tap channel index (or -1 when disabled). */
  get currentLtcChannelIndex(): number {
    return this.ltcChannelIndex
  }

  /** Select input channel isolation mode ('mono-mix' | 'left-only' | 'right-only') for ASR capture. */
  setChannelMode(mode: InputChannelMode): void {
    const normalized = normalizeInputChannelMode(mode)
    this.channelMode = normalized
    this.worklet?.port.postMessage({ channelMode: normalized })
  }

  get currentChannelMode(): InputChannelMode {
    return this.channelMode
  }

  onLtcSamples(listener: AudioLtcListener): () => void {
    this.ltcListeners.add(listener)
    return () => {
      this.ltcListeners.delete(listener)
    }
  }

  onLevel(listener: AudioLevelListener): () => void {
    this.levelListeners.add(listener)
    return () => {
      this.levelListeners.delete(listener)
    }
  }

  onError(listener: AudioErrorListener): () => void {
    this.errorListeners.add(listener)
    return () => {
      this.errorListeners.delete(listener)
    }
  }

  async listDevices(): Promise<AudioDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter(
        (device) =>
          device.kind === 'audioinput' &&
          device.deviceId !== '' &&
          device.deviceId !== SYSTEM_DEFAULT_AUDIO_DEVICE_ID
      )
      .map((device) => ({
        deviceId: device.deviceId,
        label: device.label.trim() || 'Microphone',
        groupId: device.groupId
      }))
  }

  /**
   * Open a short-lived stream WITHOUT forcing channelCount:1, read topology, then close.
   * Does not start the live ASR pipeline.
   */
  async inspectDeviceTopology(deviceId?: string): Promise<AudioTopology> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone APIs are unavailable in this environment.')
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia(inspectConstraints(deviceId))
    } catch (error) {
      throw new Error(mapCaptureError(error))
    }

    try {
      const track = stream.getAudioTracks?.()[0] ?? stream.getTracks()[0]
      if (!track) {
        throw new Error('No audio track was returned by the selected input device.')
      }
      return buildTopologyFromTrack(track, deviceId)
    } finally {
      for (const track of stream.getTracks()) {
        track.stop()
      }
    }
  }

  async start(options: AudioCaptureStartOptions): Promise<AudioCaptureStartResult> {
    const generation = ++this.startGeneration
    this.opening = true
    this.liveCaptureEnabled = options.liveCaptureEnabled !== false
    if (this.recordingEnabled && this.running) {
      void window.api?.recording?.recordDiscontinuity?.('capture_restart')
    }
    this.teardown()

    const run = this.startSession(generation, options).finally(() => {
      if (this.pendingStart === run) {
        this.pendingStart = null
      }
      if (generation === this.startGeneration) {
        this.opening = false
      }
    })
    this.pendingStart = run
    return run
  }

  private async startSession(
    generation: number,
    options: AudioCaptureStartOptions
  ): Promise<AudioCaptureStartResult> {
    let opened: { stream: MediaStream; fallbackToDefault: boolean }
    try {
      opened = await this.openStream(options)
    } catch (error) {
      if (generation !== this.startGeneration) {
        return { generation, started: false, fallbackToDefault: false }
      }
      const message = mapCaptureError(error)
      this.emitError(message)
      throw new Error(message)
    }

    if (generation !== this.startGeneration) {
      this.stopTracks(opened.stream)
      return { generation, started: false, fallbackToDefault: false }
    }

    const context = new AudioContext()
    const onContextError = (): void => {
      if (generation !== this.startGeneration) return
      console.warn('[audioCaptureService] AudioContext reported a device/renderer error')
      this.startGeneration += 1
      this.opening = false
      this.finalizeRecordingSessionIfActive('audiocontext_error')
      this.teardown()
      this.emitError('Audio capture device encountered an error.')
    }
    this.contextErrorHandler = onContextError
    context.addEventListener?.('error', onContextError)
    try {
      await context.audioWorklet.addModule(workletUrl)
      if (generation !== this.startGeneration) {
        this.stopTracks(opened.stream)
        await context.close()
        return { generation, started: false, fallbackToDefault: false }
      }

      let captureOriginMs: number | undefined
      const worklet = new AudioWorkletNode(context, PROCESSOR_NAME)
      worklet.port.onmessage = (
        event: MessageEvent<{
          rms?: number
          samples?: Float32Array
          interleaved?: Float32Array
          channelCount?: number
          endFrame?: number
          ltcChannel?: Float32Array
          ltcChannelIndex?: number
        }>
      ) => {
        if (generation !== this.startGeneration) return
        const rms = typeof event.data?.rms === 'number' ? event.data.rms : 0
        this.emitLevel(rms)
        if (typeof event.data?.channelCount === 'number' && event.data.channelCount > 0) {
          this.recordingChannelCount = event.data.channelCount
        }
        if (this.liveCaptureEnabled && event.data?.samples) {
          captureOriginMs ??=
            performance.timeOrigin + performance.now() - context.currentTime * 1000
          this.ingestNative(event.data.samples, event.data.endFrame, captureOriginMs)
        }
        if (this.recordingEnabled && event.data?.interleaved) {
          window.api.recording?.pushFrame(event.data.interleaved)
        }
        if (
          event.data?.ltcChannel &&
          typeof event.data.ltcChannelIndex === 'number' &&
          this.ltcListeners.size > 0
        ) {
          const arrivedAtWallMs =
            typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number'
              ? performance.timeOrigin + performance.now()
              : Date.now()
          this.emitLtcSamples({
            channelIndex: event.data.ltcChannelIndex,
            samples: event.data.ltcChannel,
            arrivedAtWallMs
          })
        }
      }
      if (this.recordingEnabled) {
        worklet.port.postMessage({ recordingEnabled: true })
      }
      if (this.ltcChannelIndex >= 0) {
        worklet.port.postMessage({ ltcChannelIndex: this.ltcChannelIndex })
      }
      if (this.channelMode !== DEFAULT_INPUT_CHANNEL_MODE) {
        worklet.port.postMessage({ channelMode: this.channelMode })
      }

      const source = context.createMediaStreamSource(opened.stream)
      const silentGain = context.createGain()
      silentGain.gain.value = 0
      let lowpassFilter: BiquadFilterNode | null = null
      if (options.processingEnabled && typeof context.createBiquadFilter === 'function') {
        lowpassFilter = context.createBiquadFilter()
        lowpassFilter.type = 'lowpass'
        lowpassFilter.frequency.value = 7200
        lowpassFilter.Q.value = 0.7071
        source.connect(lowpassFilter)
        lowpassFilter.connect(worklet)
      } else {
        source.connect(worklet)
      }
      worklet.connect(silentGain)
      silentGain.connect(context.destination)
      if (context.state === 'suspended') {
        await context.resume()
      }
      if (generation !== this.startGeneration) {
        worklet.port.onmessage = null
        worklet.disconnect()
        silentGain.disconnect()
        lowpassFilter?.disconnect()
        source.disconnect()
        this.stopTracks(opened.stream)
        await context.close()
        return { generation, started: false, fallbackToDefault: false }
      }

      this.stream = opened.stream
      this.context = context
      this.worklet = worklet
      this.silentGain = silentGain
      this.lowpassFilter = lowpassFilter
      this.source = source
      this.sampleRate = context.sampleRate
      this.nativeEndFrame = undefined
      this.nativeBuffer = new Float32Array(0)
      const track = opened.stream.getAudioTracks?.()[0] ?? opened.stream.getTracks()[0]
      if (track) {
        const channelCount = tryReadChannelCount(track)
        if (channelCount != null) {
          this.recordingChannelCount = channelCount
        }
        this.activeTopology = tryBuildTopologyFromTrack(
          track,
          opened.fallbackToDefault ? undefined : options.deviceId,
          this.sampleRate
        )
      }
      this.running = true
      this.bindTrackEnded(opened.stream)
      return { generation, started: true, fallbackToDefault: opened.fallbackToDefault }
    } catch (error) {
      context.removeEventListener?.('error', onContextError)
      if (this.contextErrorHandler === onContextError) {
        this.contextErrorHandler = null
      }
      this.stopTracks(opened.stream)
      void context.close()
      if (generation !== this.startGeneration) {
        return { generation, started: false, fallbackToDefault: false }
      }
      const message = mapCaptureError(error)
      this.emitError(message)
      throw new Error(message)
    }
  }

  stop(): void {
    this.startGeneration += 1
    this.opening = false
    this.finalizeRecordingSessionIfActive('capture_stopped')
    this.teardown()
  }

  stopIfGeneration(generation: number): void {
    if (!this.recordingEnabled && this.ltcChannelIndex < 0 && generation === this.startGeneration) {
      this.stop()
    }
  }

  private finalizeRecordingSessionIfActive(reason: string): void {
    if (!this.recordingEnabled) return
    void window.api?.recording?.recordDiscontinuity?.(reason)
    this.recordingEnabled = false
    if (!window.api?.recording?.stop) return
    void window.api.recording.stop().then(() => {
      window.dispatchEvent(new CustomEvent('versai:recording-interrupted'))
    })
  }

  private async openStream(
    options: AudioCaptureStartOptions
  ): Promise<{ stream: MediaStream; fallbackToDefault: boolean }> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        audioConstraints(options.processingEnabled, options.deviceId)
      )
      return { stream, fallbackToDefault: false }
    } catch (error) {
      if (options.deviceId && isMissingSelectedDevice(error)) {
        const stream = await navigator.mediaDevices.getUserMedia(
          audioConstraints(options.processingEnabled)
        )
        return { stream, fallbackToDefault: true }
      }
      throw error
    }
  }

  private teardown(): void {
    this.running = false
    this.recordingChannelCount = 1
    this.activeTopology = null
    this.nativeBuffer = new Float32Array(0)
    void window.api?.audio?.resetVadSession?.()

    if (this.worklet) {
      this.worklet.port.onmessage = null
      this.worklet.disconnect()
      this.worklet = null
    }
    if (this.lowpassFilter) {
      this.lowpassFilter.disconnect()
      this.lowpassFilter = null
    }
    if (this.silentGain) {
      this.silentGain.disconnect()
      this.silentGain = null
    }
    if (this.source) {
      this.source.disconnect()
      this.source = null
    }
    if (this.context) {
      if (this.contextErrorHandler) {
        this.context.removeEventListener?.('error', this.contextErrorHandler)
        this.contextErrorHandler = null
      }
      void this.context.close()
      this.context = null
    }
    if (this.stream) {
      this.stopTracks(this.stream)
      this.stream = null
    }
  }

  private bindTrackEnded(stream: MediaStream): void {
    const tracks = stream.getAudioTracks?.() ?? stream.getTracks()
    for (const track of tracks) {
      if (track.readyState && track.readyState !== 'live') {
        this.handleTrackEnded()
        return
      }
      track.addEventListener('ended', this.handleTrackEnded)
    }
  }

  private handleTrackEnded = (): void => {
    if (!this.running) return
    this.startGeneration += 1
    this.finalizeRecordingSessionIfActive('input_track_ended')
    this.teardown()
    this.emitError(INPUT_DEVICE_DISCONNECTED_MESSAGE)
  }

  private stopTracks(stream: MediaStream): void {
    for (const track of stream.getTracks()) {
      track.removeEventListener?.('ended', this.handleTrackEnded)
      track.stop()
    }
  }

  private ingestNative(chunk: Float32Array, endFrame?: number, originMs?: number): void {
    if (
      endFrame !== undefined &&
      this.nativeEndFrame !== undefined &&
      endFrame - chunk.length !== this.nativeEndFrame
    ) {
      this.nativeBuffer = new Float32Array(0)
    }
    this.nativeEndFrame = endFrame
    const merged = new Float32Array(this.nativeBuffer.length + chunk.length)
    merged.set(this.nativeBuffer)
    merged.set(chunk, this.nativeBuffer.length)

    const nativeFrame = Math.max(1, Math.round(this.sampleRate * 0.02))
    let offset = 0
    while (merged.length - offset >= nativeFrame) {
      const slice = merged.subarray(offset, offset + nativeFrame)
      const pcm16 = floatToPcm16(downsampleTo16kHz(slice, this.sampleRate))
      if (pcm16.length >= AUDIO_FRAME_TARGET_SAMPLES / 2) {
        const capturedEndMs =
          endFrame === undefined || originMs === undefined
            ? undefined
            : originMs +
              ((endFrame - merged.length + offset + nativeFrame) / this.sampleRate) * 1000
        window.api.audio?.pushFrame(pcm16, capturedEndMs)
      }
      offset += nativeFrame
    }
    this.nativeBuffer = merged.slice(offset)
  }

  private emitLevel(rms: number): void {
    for (const listener of this.levelListeners) listener(rms)
  }

  private emitError(message: string): void {
    for (const listener of this.errorListeners) listener(message)
  }

  private emitLtcSamples(sample: AudioLtcChannelSample): void {
    for (const listener of this.ltcListeners) listener(sample)
  }
}

export const audioCaptureService = new AudioCaptureService()

/** Re-export for callers attaching topology summaries to device list entries. */
export { summarizeAudioTopology }
