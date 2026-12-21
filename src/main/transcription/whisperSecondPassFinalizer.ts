import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import type { SystemPerformanceMode } from '../../shared/transcription'
import { resolveAsrNumThreads } from './asrThreads'
import { stripNonSpeechTags } from './nonWordGuard'

export const WHISPER_SECOND_PASS_MODEL_DIR = 'sherpa-onnx-whisper-tiny.en'
export const MIN_SECOND_PASS_SAMPLES = 4000
export const MAX_SECOND_PASS_SAMPLES = AUDIO_SAMPLE_RATE * 15
export const SHORT_UTTERANCE_MS = 3500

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
    'small.en-encoder.int8.onnx',
    'encoder.int8.onnx',
    'encoder.onnx'
  ])
  const decoder = findFirstExisting(dir, [
    'tiny.en-decoder.int8.onnx',
    'tiny.en-decoder.onnx',
    'small.en-decoder.int8.onnx',
    'decoder.int8.onnx',
    'decoder.onnx'
  ])
  const tokens = findFirstExisting(dir, ['tiny.en-tokens.txt', 'small.en-tokens.txt', 'tokens.txt'])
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

export interface SecondPassFinalizer {
  isAvailable(): boolean
  isPending?(): boolean
  transcribe(
    samples: Float32Array,
    sampleRate?: number,
    signal?: AbortSignal
  ): string | Promise<string>
  dispose?(): void
}

/**
 * Second-pass offline Whisper utterance finalizer powered by `sherpa-onnx-node`
 * `OfflineRecognizer`. Degrades cleanly to unavailable (`isAvailable() === false`)
 * when model files are absent so Pass 1 streaming continues uninterrupted.
 */
export class WhisperSecondPassFinalizer implements SecondPassFinalizer {
  private recognizer: SherpaModel<SherpaOfflineRecognizer> | null = null
  private readonly available: boolean

  constructor(
    modelDir?: string | null,
    sherpaModule?: SherpaOfflineAsrModule,
    options?: { performanceMode?: SystemPerformanceMode; numThreads?: number }
  ) {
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
      this.recognizer = createSherpaModel(
        'Whisper · ' + basename(files.encoder),
        (provider) =>
          new sherpa.OfflineRecognizer({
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
                // This Small English export expects the full 3,000-frame encoder input.
                tailPaddings: basename(files.encoder) === 'small.en-encoder.int8.onnx' ? 3000 : -1
              },
              tokens: files.tokens,
              numThreads:
                options?.numThreads ??
                resolveAsrNumThreads(options?.performanceMode, 'whisper-second-pass'),
              provider,
              debug: 0
            }
          })
      )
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
      return this.recognizer.run((model) => {
        const stream = model.createStream()
        stream.acceptWaveform({ sampleRate, samples })
        model.decode(stream)
        const result = model.getResult(stream)
        return stripNonSpeechTags(result.text ?? '')
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[transcription] Second-pass decode failed (${message})`)
      return ''
    }
  }
}

function normalizeWordToken(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9'-]/g, '')
}

function capitalizeWord(word: string): string {
  if (!word) return word
  return word[0]!.toUpperCase() + word.slice(1)
}

function trailingPunctuation(word: string): string {
  const match = word.match(/[.,!?;:]+$/)
  return match ? match[0] : ''
}

function spliceProtectedTermIntoSecondPass(
  pass1Words: readonly string[],
  secondWords: string[],
  term: string
): boolean {
  const p1Idx = pass1Words.findIndex((w) => normalizeWordToken(w) === term)
  if (p1Idx < 0) return false

  let s2LeftIdx = -1
  for (let offset = 1; offset <= 3 && p1Idx - offset >= 0; offset += 1) {
    const anchor = normalizeWordToken(pass1Words[p1Idx - offset]!)
    if (!anchor) continue
    const found = secondWords.findIndex((w) => normalizeWordToken(w) === anchor)
    if (found >= 0) {
      s2LeftIdx = found
      break
    }
  }

  let s2RightIdx = -1
  for (let offset = 1; offset <= 3 && p1Idx + offset < pass1Words.length; offset += 1) {
    const anchor = normalizeWordToken(pass1Words[p1Idx + offset]!)
    if (!anchor) continue
    const searchFrom = s2LeftIdx >= 0 ? s2LeftIdx + 1 : 0
    const found = secondWords.findIndex(
      (w, idx) => idx >= searchFrom && normalizeWordToken(w) === anchor
    )
    if (found >= 0) {
      s2RightIdx = found
      break
    }
  }

  const replacement = capitalizeWord(term)
  if (s2LeftIdx >= 0 && s2RightIdx > s2LeftIdx && s2RightIdx - s2LeftIdx <= 6) {
    const replacedCount = s2RightIdx - s2LeftIdx - 1
    if (replacedCount >= 1) {
      const punct = trailingPunctuation(secondWords[s2RightIdx - 1]!)
      secondWords.splice(s2LeftIdx + 1, replacedCount, `${replacement}${punct}`)
      return true
    }
  }

  if (s2RightIdx > 0 && p1Idx === 0 && s2RightIdx <= 4) {
    const punct = trailingPunctuation(secondWords[s2RightIdx - 1]!)
    secondWords.splice(0, s2RightIdx, `${replacement}${punct}`)
    return true
  }

  if (s2LeftIdx >= 0 && s2LeftIdx + 1 < secondWords.length) {
    const punct = trailingPunctuation(secondWords[s2LeftIdx + 1]!)
    secondWords[s2LeftIdx + 1] = `${replacement}${punct}`
    return true
  }

  return false
}

/**
 * Reconciles Pass 1 (hotword-biased Zipformer) and Pass 2 (unbiased Whisper).
 * For short utterances (`< 3.5 s`), keeps Pass 1 if it detected a protected Bible
 * book or context term (>= 4 chars) that Pass 2 dropped. For longer utterances
 * (`>= 3.5 s`), preserves Whisper's high-accuracy paragraph prose and splices
 * Pass 1's protected term into Pass 2 in place.
 */
export function reconcileDualPassText(
  pass1Text: string,
  secondPassText: string,
  protectedTerms: ReadonlySet<string>,
  options?: { durationMs?: number }
): { text: string; fromSecondPass: boolean } {
  const trimmedSecond = stripNonSpeechTags(secondPassText)
  const trimmedFirst = stripNonSpeechTags(pass1Text)
  if (!trimmedSecond) {
    return { text: trimmedFirst, fromSecondPass: false }
  }
  if (!trimmedFirst || protectedTerms.size === 0) {
    return { text: trimmedSecond, fromSecondPass: true }
  }

  const firstTokens = trimmedFirst.toLowerCase().match(/[a-z0-9'-]+/g) ?? []
  const secondTokenSet = new Set(trimmedSecond.toLowerCase().match(/[a-z0-9'-]+/g) ?? [])
  const missingProtectedTerms: string[] = []
  for (const token of firstTokens) {
    if (token.length < 4 || GENERIC_ALLOWLIST_WORDS.has(token)) continue
    if (protectedTerms.has(token) && !secondTokenSet.has(token)) {
      if (!missingProtectedTerms.includes(token)) {
        missingProtectedTerms.push(token)
      }
    }
  }

  if (missingProtectedTerms.length === 0) {
    return { text: trimmedSecond, fromSecondPass: true }
  }

  const durationMs = options?.durationMs ?? 0
  if (durationMs < SHORT_UTTERANCE_MS) {
    return { text: trimmedFirst, fromSecondPass: false }
  }

  const pass1Words = trimmedFirst.split(/\s+/).filter(Boolean)
  const secondWords = trimmedSecond.split(/\s+/).filter(Boolean)
  let splicedAny = false
  for (const term of missingProtectedTerms) {
    if (spliceProtectedTermIntoSecondPass(pass1Words, secondWords, term)) {
      splicedAny = true
    }
  }

  if (splicedAny) {
    return { text: secondWords.join(' '), fromSecondPass: true }
  }
  if (secondWords.length >= pass1Words.length * 1.3) {
    return { text: trimmedSecond, fromSecondPass: true }
  }
  return { text: trimmedFirst, fromSecondPass: false }
}
