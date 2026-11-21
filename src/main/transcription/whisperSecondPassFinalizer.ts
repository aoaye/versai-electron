import { existsSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'

export const WHISPER_SECOND_PASS_MODEL_DIR = 'sherpa-onnx-whisper-tiny.en'
export const MIN_SECOND_PASS_SAMPLES = 4000
export const MAX_SECOND_PASS_SAMPLES = AUDIO_SAMPLE_RATE * 15

const NON_SPEECH_TAG_RE = /\([^)]*\)|\[[^\]]*\]/g
const GENERIC_ALLOWLIST_WORDS = new Set(['first', 'second', 'third', 'of', 'the', 'song', 'book'])

interface SherpaOfflineStream {
  acceptWaveform(obj: { sampleRate: number; samples: Float32Array }): void
}

interface SherpaOfflineRecognizer {
  createStream(): SherpaOfflineStream
  decode(stream: SherpaOfflineStream): void
  getResult(stream: SherpaOfflineStream): { text?: string }
}

export interface SherpaOfflineAsrModule {
  OfflineRecognizer: new (config: Record<string, unknown>) => SherpaOfflineRecognizer
}

function findFirstExisting(dir: string, names: readonly string[]): string | null {
  for (const name of names) {
    const candidate = join(dir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function resolveWhisperFiles(dir: string): {
  encoder: string
  decoder: string
  tokens: string
} | null {
  const encoder = findFirstExisting(dir, [
    'tiny.en-encoder.int8.onnx',
    'tiny.en-encoder.onnx',
    'encoder.int8.onnx',
    'encoder.onnx'
  ])
  const decoder = findFirstExisting(dir, [
    'tiny.en-decoder.int8.onnx',
    'tiny.en-decoder.onnx',
    'decoder.int8.onnx',
    'decoder.onnx'
  ])
  const tokens = findFirstExisting(dir, ['tiny.en-tokens.txt', 'tokens.txt'])
  if (!encoder || !decoder || !tokens) return null
  return { encoder, decoder, tokens }
}

export function resolveWhisperSecondPassModelDir(appPath?: string): string | null {
  const candidates: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(join(process.resourcesPath, 'models', 'asr', WHISPER_SECOND_PASS_MODEL_DIR))
  }
  if (appPath) {
    candidates.push(join(appPath, 'resources', 'models', 'asr', WHISPER_SECOND_PASS_MODEL_DIR))
  }
  candidates.push(join(process.cwd(), 'resources', 'models', 'asr', WHISPER_SECOND_PASS_MODEL_DIR))

  for (const dir of candidates) {
    if (resolveWhisperFiles(dir)) {
      return dir
    }
  }
  return null
}

function loadSherpaOnnx(): SherpaOfflineAsrModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as SherpaOfflineAsrModule
}

/**
 * Second-pass offline Whisper utterance finalizer powered by `sherpa-onnx-node`
 * `OfflineRecognizer`. Degrades cleanly to unavailable (`isAvailable() === false`)
 * when model files are absent so Pass 1 streaming continues uninterrupted.
 */
export class WhisperSecondPassFinalizer {
  private recognizer: SherpaOfflineRecognizer | null = null
  private readonly available: boolean

  constructor(modelDir?: string | null, sherpaModule?: SherpaOfflineAsrModule) {
    const resolved = modelDir === undefined ? resolveWhisperSecondPassModelDir() : modelDir
    if (!resolved) {
      this.available = false
      return
    }
    const files = resolveWhisperFiles(resolved)
    if (!files) {
      this.available = false
      return
    }
    try {
      const sherpa = sherpaModule ?? loadSherpaOnnx()
      this.recognizer = new sherpa.OfflineRecognizer({
        featConfig: {
          sampleRate: AUDIO_SAMPLE_RATE,
          featureDim: 80
        },
        modelConfig: {
          whisper: {
            encoder: files.encoder,
            decoder: files.decoder,
            language: 'en',
            task: 'transcribe',
            tailPaddings: -1
          },
          tokens: files.tokens,
          numThreads: Math.min(4, Math.max(2, Math.floor(cpus().length / 2))),
          provider: 'cpu',
          debug: 0
        }
      })
      this.available = true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[transcription] WhisperSecondPassFinalizer unavailable (${message})`)
      this.available = false
    }
  }

  isAvailable(): boolean {
    return this.available
  }

  transcribe(samples: Float32Array, sampleRate = AUDIO_SAMPLE_RATE): string {
    if (!this.recognizer || samples.length < MIN_SECOND_PASS_SAMPLES) {
      return ''
    }
    try {
      const stream = this.recognizer.createStream()
      stream.acceptWaveform({ sampleRate, samples })
      this.recognizer.decode(stream)
      const result = this.recognizer.getResult(stream)
      const cleaned = (result.text ?? '')
        .replace(NON_SPEECH_TAG_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      return cleaned
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[transcription] Second-pass decode failed (${message})`)
      return ''
    }
  }
}

/**
 * Reconciles Pass 1 (hotword-biased Zipformer) and Pass 2 (unbiased Whisper).
 * If Pass 1 recognized a protected Bible book or context term (>= 4 chars) that
 * Pass 2 dropped or phonetically garbled, keep Pass 1 so Whisper never erases
 * hotword-boosted domain vocabulary.
 */
export function reconcileDualPassText(
  pass1Text: string,
  secondPassText: string,
  protectedTerms: ReadonlySet<string>
): { text: string; fromSecondPass: boolean } {
  const trimmedSecond = secondPassText.trim()
  const trimmedFirst = pass1Text.trim()
  if (!trimmedSecond) {
    return { text: trimmedFirst, fromSecondPass: false }
  }
  if (!trimmedFirst || protectedTerms.size === 0) {
    return { text: trimmedSecond, fromSecondPass: true }
  }

  const firstTokens = trimmedFirst.toLowerCase().match(/[a-z0-9'-]+/g) ?? []
  const secondTokenSet = new Set(trimmedSecond.toLowerCase().match(/[a-z0-9'-]+/g) ?? [])
  for (const token of firstTokens) {
    if (token.length < 4 || GENERIC_ALLOWLIST_WORDS.has(token)) continue
    if (protectedTerms.has(token) && !secondTokenSet.has(token)) {
      return { text: trimmedFirst, fromSecondPass: false }
    }
  }
  return { text: trimmedSecond, fromSecondPass: true }
}
