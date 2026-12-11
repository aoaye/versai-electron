import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import {
  sileroThresholdFromSensitivity,
  type VadConfig,
  type VadEvent,
  type VoiceActivityDetector,
  defaultVadConfig
} from '../../shared/audioVad'

const SILERO_WINDOW_SAMPLES = 512
const SILERO_CIRCULAR_CAPACITY = AUDIO_SAMPLE_RATE * 10
const SILERO_BUFFER_SECONDS = 30
const SILERO_MAX_SPEECH_SECONDS = 18.0
const SILERO_MIN_SPEECH_SECONDS = 0.25
const SILERO_MIN_SILENCE_SECONDS = 0.3

interface SherpaVadInstance {
  acceptWaveform(samples: Float32Array): void
  isDetected(): boolean
  isEmpty(): boolean
  pop(): void
  reset(): void
}

interface SherpaCircularBufferInstance {
  push(samples: Float32Array): void
  get(startIndex: number, n: number, enableExternalBuffer?: boolean): Float32Array
  pop(n: number): void
  size(): number
  head(): number
  reset(): void
}

interface SherpaOnnxModule {
  Vad: new (config: Record<string, unknown>, bufferSizeInSeconds: number) => SherpaVadInstance
  CircularBuffer: new (capacity: number) => SherpaCircularBufferInstance
}

export function resolveSileroVadModelPath(appPath?: string): string | null {
  const candidates: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(join(process.resourcesPath, 'models', 'vad', 'silero_vad.onnx'))
  }
  if (appPath) {
    candidates.push(join(appPath, 'resources', 'models', 'vad', 'silero_vad.onnx'))
  }
  candidates.push(join(process.cwd(), 'resources', 'models', 'vad', 'silero_vad.onnx'))

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function loadSherpaOnnx(): SherpaOnnxModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as SherpaOnnxModule
}

/**
 * Silero VAD v5 detector backed by `sherpa-onnx-node` + `CircularBuffer`
 * (`enableExternalBuffer: false` for Electron memory safety).
 */
export class SileroVad implements VoiceActivityDetector {
  readonly id = 'silero' as const
  private readonly modelPath: string
  private readonly sherpa: SherpaOnnxModule
  private config: VadConfig = defaultVadConfig({ backend: 'silero' })
  private vad: SherpaModel<SherpaVadInstance> | null = null
  private buffer: SherpaCircularBufferInstance
  private inSpeech = false
  private processedSamples = 0

  constructor(modelPath?: string, sherpaModule?: SherpaOnnxModule) {
    const resolved = modelPath ?? resolveSileroVadModelPath()
    if (!resolved) {
      throw new Error('silero_vad.onnx not found in resources/models/vad')
    }
    this.modelPath = resolved
    this.sherpa = sherpaModule ?? loadSherpaOnnx()
    this.buffer = new this.sherpa.CircularBuffer(SILERO_CIRCULAR_CAPACITY)
    this.initVad()
  }

  private initVad(): void {
    const minSpeechDuration = Math.max(
      0.05,
      this.config.minSpeechMs > 0 ? this.config.minSpeechMs / 1000 : SILERO_MIN_SPEECH_SECONDS
    )
    const minSilenceDuration = Math.max(
      0.1,
      this.config.minSilenceMs > 0 ? this.config.minSilenceMs / 1000 : SILERO_MIN_SILENCE_SECONDS
    )
    this.vad = createSherpaModel(
      'Speech detection · Silero',
      (provider) =>
        new this.sherpa.Vad(
          {
            sileroVad: {
              model: this.modelPath,
              threshold: sileroThresholdFromSensitivity(this.config.sensitivity),
              minSilenceDuration,
              minSpeechDuration,
              maxSpeechDuration: SILERO_MAX_SPEECH_SECONDS,
              windowSize: SILERO_WINDOW_SAMPLES
            },
            sampleRate: AUDIO_SAMPLE_RATE,
            numThreads: 1,
            provider,
            debug: 0
          },
          SILERO_BUFFER_SECONDS
        )
    )
  }

  configure(config: VadConfig): void {
    const thresholdChanged =
      sileroThresholdFromSensitivity(config.sensitivity) !==
      sileroThresholdFromSensitivity(this.config.sensitivity)
    const timingChanged =
      config.minSpeechMs !== this.config.minSpeechMs ||
      config.minSilenceMs !== this.config.minSilenceMs

    this.config = { ...config, backend: 'silero' }
    if (thresholdChanged || timingChanged || !this.vad) {
      this.inSpeech = false
      this.buffer.reset()
      this.initVad()
    }
  }

  reset(): void {
    this.inSpeech = false
    this.processedSamples = 0
    this.buffer.reset()
    this.vad?.run((vad) => vad.reset())
  }

  getInSpeech(): boolean {
    return this.inSpeech
  }

  process(pcm16: Int16Array, audioTimeMsAtChunkStart: number): VadEvent[] {
    if (!this.vad || pcm16.length === 0) return []

    const float = new Float32Array(pcm16.length)
    for (let i = 0; i < pcm16.length; i += 1) {
      float[i] = (pcm16[i] ?? 0) / 32768
    }

    this.buffer.push(float)
    const events: VadEvent[] = []
    let windowIndex = 0

    while (this.buffer.size() >= SILERO_WINDOW_SAMPLES) {
      // enableExternalBuffer = false so Electron/V8 owns the returned Float32Array safely.
      const slice = this.buffer.get(this.buffer.head(), SILERO_WINDOW_SAMPLES, false)
      this.buffer.pop(SILERO_WINDOW_SAMPLES)
      const detected = this.vad.run((vad) => {
        vad.acceptWaveform(slice)
        while (!vad.isEmpty()) vad.pop()
        return vad.isDetected()
      })
      const windowEndMs =
        audioTimeMsAtChunkStart +
        ((windowIndex + 1) * SILERO_WINDOW_SAMPLES * 1000) / AUDIO_SAMPLE_RATE
      if (detected && !this.inSpeech) {
        this.inSpeech = true
        events.push({
          type: 'speechStart',
          audioTimeMs: Math.round(windowEndMs),
          wallTimeMs: Date.now(),
          backend: 'silero',
          reason: 'vad'
        })
      } else if (!detected && this.inSpeech) {
        this.inSpeech = false
        events.push({
          type: 'speechEnd',
          audioTimeMs: Math.round(windowEndMs),
          wallTimeMs: Date.now(),
          backend: 'silero',
          reason: 'vad'
        })
      }
      windowIndex += 1
      this.processedSamples += SILERO_WINDOW_SAMPLES
    }

    return events
  }
}
