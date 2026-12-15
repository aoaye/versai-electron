import { existsSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import { updateInferenceMetrics } from '../ml/inferenceDiagnostics'
import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'
import { stripNonSpeechTags } from './nonWordGuard'
import { MIN_SECOND_PASS_SAMPLES, type SecondPassFinalizer } from './whisperSecondPassFinalizer'

export const PARAKEET_DEFAULT_NUM_THREADS = 4

export function dualPassParakeetThreads(cpuCount = cpus().length): number {
  if (cpuCount <= 4) return 1
  if (cpuCount <= 8) return 2
  return Math.min(PARAKEET_DEFAULT_NUM_THREADS, Math.max(2, Math.floor(cpuCount / 4)))
}
export const PARAKEET_SILENCE_WINDOW_MIN_S = 11
export const PARAKEET_SILENCE_WINDOW_MAX_S = 18
export const PARAKEET_ENERGY_FRAME_MS = 40
export const PARAKEET_GAIN_MIN_PEAK = 0.02
export const PARAKEET_GAIN_MAX_PEAK = 0.75
export const PARAKEET_GAIN_TARGET_PEAK = 0.85
export const PARAKEET_GAIN_CAP = 5

export interface ParakeetOfflineStream {
  acceptWaveform(input: { sampleRate: number; samples: Float32Array }): void
}

export interface ParakeetOfflineRecognizer {
  createStream(): ParakeetOfflineStream
  decodeAsync(stream: ParakeetOfflineStream): Promise<{ text?: string }>
}

export interface ParakeetOfflineAsrModule {
  OfflineRecognizer: new (config: Record<string, unknown>) => ParakeetOfflineRecognizer
}

export interface ParakeetOfflineDecoderOptions {
  numThreads?: number
  sherpaModule?: ParakeetOfflineAsrModule
}

export interface ParakeetDiagnostics {
  modelDir: string | null
  numThreads: number
  lastRtf: number | null
  provider: string | null
}

function loadSherpaOnnx(): ParakeetOfflineAsrModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as ParakeetOfflineAsrModule
}

interface ParakeetModelFiles {
  encoder: string
  decoder: string
  joiner: string
  tokens: string
}

function resolveParakeetFiles(modelDir: string): ParakeetModelFiles | null {
  const encoder = join(modelDir, 'encoder.int8.onnx')
  const decoder = join(modelDir, 'decoder.int8.onnx')
  const joiner = join(modelDir, 'joiner.int8.onnx')
  const tokens = join(modelDir, 'tokens.txt')
  if (!existsSync(encoder) || !existsSync(decoder) || !existsSync(joiner) || !existsSync(tokens)) {
    return null
  }
  return { encoder, decoder, joiner, tokens }
}

export interface SilenceValleyCutOptions {
  minSamples: number
  maxSamples: number
  frameMs?: number
  searchOffset?: number
  prefixSq?: Float64Array
}

function buildPrefixSquares(samples: Float32Array): Float64Array {
  const prefixSq = new Float64Array(samples.length + 1)
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]
    prefixSq[i + 1] = prefixSq[i] + (Number.isFinite(v) ? v * v : 0)
  }
  return prefixSq
}

/**
 * Finds the midpoint sample index of the lowest-energy `frameMs` (default 40 ms)
 * window within `[searchOffset + minSamples, searchOffset + maxSamples]`.
 */
export function findLowestEnergyCut(
  samples: Float32Array,
  sampleRate = AUDIO_SAMPLE_RATE,
  options: SilenceValleyCutOptions
): number {
  const rawOffset = options.searchOffset ?? 0
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(rawOffset)) {
    return samples.length
  }
  const offset = Math.max(0, Math.floor(rawOffset))
  if (samples.length <= offset + 1) {
    return samples.length
  }
  const frameMs =
    options.frameMs !== undefined && Number.isFinite(options.frameMs) && options.frameMs > 0
      ? options.frameMs
      : PARAKEET_ENERGY_FRAME_MS
  const frameSamples = Math.max(1, Math.round((frameMs / 1000) * sampleRate))
  const minSamples = Number.isFinite(options.minSamples)
    ? Math.max(1, Math.floor(options.minSamples))
    : 1
  const maxSamples = Number.isFinite(options.maxSamples)
    ? Math.max(minSamples, Math.floor(options.maxSamples))
    : minSamples
  const remaining = samples.length - offset
  if (remaining <= Math.max(minSamples, frameSamples)) {
    return samples.length
  }

  const step = Math.max(1, Math.floor(frameSamples / 2))
  const prefixSq = options.prefixSq ?? buildPrefixSquares(samples)

  const searchStart = Math.max(offset, Math.min(offset + minSamples, samples.length - frameSamples))
  const searchEnd = Math.min(offset + maxSamples, samples.length) - frameSamples
  if (searchEnd < searchStart) {
    return samples.length
  }
  let bestFrameStart = searchStart
  let bestEnergy = Infinity

  for (let pos = searchStart; pos <= searchEnd; pos += step) {
    const energy = prefixSq[pos + frameSamples] - prefixSq[pos]
    if (energy < bestEnergy) {
      bestEnergy = energy
      bestFrameStart = pos
    }
  }

  return Math.min(
    offset + maxSamples,
    Math.max(offset + 1, bestFrameStart + Math.floor(frameSamples / 2))
  )
}

/**
 * Splits audio longer than 18 s at the midpoint of the lowest-energy 40 ms frame
 * within each [11 s, 18 s] search window. Guarantees every returned chunk is <= 18 s
 * (avoiding Parakeet-TDT's ~69 s long-clip truncation) while keeping cuts in pauses.
 */
export function splitAudioAtSilenceValleys(
  samples: Float32Array,
  sampleRate = AUDIO_SAMPLE_RATE
): Float32Array[] {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    return [samples]
  }
  const minSamples = Math.round(PARAKEET_SILENCE_WINDOW_MIN_S * sampleRate)
  const maxSamples = Math.round(PARAKEET_SILENCE_WINDOW_MAX_S * sampleRate)
  if (samples.length === 0 || samples.length <= maxSamples) {
    return [samples]
  }

  // Prefix sum of squared sample values for O(1) frame energy queries.
  const prefixSq = buildPrefixSquares(samples)
  const chunks: Float32Array[] = []
  let cursor = 0
  while (cursor < samples.length) {
    const remaining = samples.length - cursor
    if (remaining <= maxSamples) {
      chunks.push(samples.subarray(cursor))
      break
    }

    const cut = findLowestEnergyCut(samples, sampleRate, {
      minSamples,
      maxSamples,
      searchOffset: cursor,
      prefixSq
    })
    chunks.push(samples.subarray(cursor, cut))
    cursor = cut
  }

  return chunks
}

/**
 * Peak-normalises quiet audio (0.02 < peak < 0.75) to 0.85 with a 5x gain cap
 * to avoid the upstream sherpa-onnx quiet-input front-end degradation (#4024).
 * Never mutates the input buffer; returns it untouched when no scaling is needed.
 */
export function normalizePeakGain(samples: Float32Array): Float32Array {
  let peak = 0
  let hasNonFinite = false
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]
    if (!Number.isFinite(v)) {
      hasNonFinite = true
      continue
    }
    const abs = Math.abs(v)
    if (abs > peak) peak = abs
  }

  const shouldScale = peak > PARAKEET_GAIN_MIN_PEAK && peak < PARAKEET_GAIN_MAX_PEAK
  if (!shouldScale && !hasNonFinite) {
    return samples
  }

  const gain = shouldScale ? Math.min(PARAKEET_GAIN_CAP, PARAKEET_GAIN_TARGET_PEAK / peak) : 1
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]
    out[i] = Number.isFinite(v) ? v * gain : 0
  }
  return out
}

function hasAudioSignal(samples: Float32Array): boolean {
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]
    if (Number.isFinite(v) && v !== 0) return true
  }
  return false
}

const DIAGNOSTIC_MODEL_LABEL = 'Parakeet TDT · parakeet-tdt-en'

/**
 * Offline high-accuracy English ASR decoder powered by NVIDIA Parakeet-TDT 0.6B v2 INT8
 * via `sherpa-onnx-node` `OfflineRecognizer.decodeAsync`. Serializes native decode calls,
 * splits > 18 s clips at silence valleys, normalizes quiet peaks, and supports AbortSignal
 * cancellation between chunks.
 */
export class ParakeetOfflineDecoder implements SecondPassFinalizer {
  private recognizer: SherpaModel<ParakeetOfflineRecognizer> | null = null
  private readonly modelDir: string | null
  private readonly numThreads: number
  private available: boolean
  private disposed = false
  private lastRtf: number | null = null
  private pendingDecode: Promise<void> = Promise.resolve()

  constructor(modelDir?: string | null, options: ParakeetOfflineDecoderOptions = {}) {
    this.modelDir = modelDir ?? null
    this.numThreads = Math.max(1, Math.round(options.numThreads ?? PARAKEET_DEFAULT_NUM_THREADS))
    if (!this.modelDir) {
      this.available = false
      return
    }
    const files = resolveParakeetFiles(this.modelDir)
    if (!files) {
      this.available = false
      return
    }
    try {
      const sherpa = options.sherpaModule ?? loadSherpaOnnx()
      this.recognizer = createSherpaModel(
        DIAGNOSTIC_MODEL_LABEL,
        (provider) =>
          new sherpa.OfflineRecognizer({
            featConfig: {
              sampleRate: AUDIO_SAMPLE_RATE,
              featureDim: 80
            },
            modelConfig: {
              transducer: {
                encoder: files.encoder,
                decoder: files.decoder,
                joiner: files.joiner
              },
              tokens: files.tokens,
              numThreads: this.numThreads,
              provider,
              debug: 0,
              modelType: 'nemo_transducer'
            }
          })
      )
      updateInferenceMetrics(DIAGNOSTIC_MODEL_LABEL, { threads: this.numThreads })
      this.available = true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[transcription] ParakeetOfflineDecoder unavailable (${message})`)
      this.available = false
    }
  }

  isAvailable(): boolean {
    return this.available && !this.disposed && this.recognizer !== null
  }

  getDiagnostics(): ParakeetDiagnostics {
    return {
      modelDir: this.modelDir,
      numThreads: this.numThreads,
      lastRtf: this.lastRtf,
      provider: this.recognizer?.requestedProvider ?? null
    }
  }

  transcribe(
    samples: Float32Array,
    sampleRate = AUDIO_SAMPLE_RATE,
    signal?: AbortSignal
  ): Promise<string> {
    if (!this.isAvailable() || samples.length < MIN_SECOND_PASS_SAMPLES || signal?.aborted) {
      return Promise.resolve('')
    }

    let resolveResult!: (value: string) => void
    const resultPromise = new Promise<string>((resolve) => {
      resolveResult = resolve
    })

    const run = async (): Promise<void> => {
      if (this.disposed || !this.recognizer || signal?.aborted) {
        resolveResult('')
        return
      }
      const started = performance.now()
      const chunks = splitAudioAtSilenceValleys(samples, sampleRate)
      const parts: string[] = []
      try {
        for (const chunk of chunks) {
          if (this.disposed || !this.recognizer || signal?.aborted) {
            resolveResult('')
            return
          }
          if (chunk.length < MIN_SECOND_PASS_SAMPLES || !hasAudioSignal(chunk)) {
            continue
          }
          const normalized = normalizePeakGain(chunk)
          const rawText = await this.recognizer.runAsync(async (model) => {
            if (this.disposed || signal?.aborted) return ''
            const stream = model.createStream()
            stream.acceptWaveform({ sampleRate, samples: normalized })
            const res = await model.decodeAsync(stream)
            return res?.text ?? ''
          })
          if (this.disposed || !this.recognizer || signal?.aborted) {
            resolveResult('')
            return
          }
          const cleaned = stripNonSpeechTags(rawText)
          if (cleaned) parts.push(cleaned)
        }
        if (this.disposed || !this.recognizer || signal?.aborted) {
          resolveResult('')
          return
        }
        const elapsedMs = performance.now() - started
        const audioMs = (samples.length / sampleRate) * 1000
        if (audioMs > 0) {
          this.lastRtf = elapsedMs / audioMs
          updateInferenceMetrics(DIAGNOSTIC_MODEL_LABEL, {
            threads: this.numThreads,
            lastRtf: this.lastRtf
          })
        }
        resolveResult(parts.join(' ').trim())
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.warn(`[transcription] ParakeetOfflineDecoder decode failed (${message})`)
        resolveResult('')
      }
    }

    this.pendingDecode = this.pendingDecode.then(run, run)
    return resultPromise
  }

  dispose(): void {
    this.disposed = true
    this.available = false
    this.recognizer = null
  }
}
