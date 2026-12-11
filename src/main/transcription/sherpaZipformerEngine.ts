import { createSherpaModel, preferredProvider, type SherpaModel } from '../ml/inferenceProvider'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import {
  ZIPFORMER_EN_BACKEND_ID,
  ZIPFORMER_EN_MODEL_ID,
  defaultTranscriptionConfig,
  type SystemPerformanceMode,
  type TranscriptionAudioFrameTiming,
  type TranscriptionCapabilities,
  type TranscriptionConfig,
  type TranscriptionEngine,
  type TranscriptionHypothesis
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'
import { buildHotwordsContent, hashHotwordsContent, writeHotwordsFile } from './hotwords'
import { cleanDisplayTranscriptWords, stripNonSpeechTags } from './nonWordGuard'
import { OnlinePunctuationService } from './onlinePunctuation'
import {
  MAX_SECOND_PASS_SAMPLES,
  MIN_SECOND_PASS_SAMPLES,
  WhisperSecondPassFinalizer,
  reconcileDualPassText
} from './whisperSecondPassFinalizer'

interface SherpaOnlineStream {
  acceptWaveform(obj: { sampleRate: number; samples: Float32Array }): void
  inputFinished(): void
}

interface SherpaOnlineRecognizer {
  createStream(): SherpaOnlineStream
  isReady(stream: SherpaOnlineStream): boolean
  decode(stream: SherpaOnlineStream): void
  isEndpoint(stream: SherpaOnlineStream): boolean
  getResult(stream: SherpaOnlineStream): { text?: string }
}

interface SherpaOnnxAsrModule {
  OnlineRecognizer: new (config: Record<string, unknown>) => SherpaOnlineRecognizer
}

export interface ZipformerFinalizationTrace {
  pass1Text: string
  secondPassText?: string
  reconciledText: string
  fromSecondPass: boolean
  secondPassMs?: number
}

export interface SherpaZipformerEngineOptions {
  modelDir?: string
  sherpaModule?: SherpaOnnxAsrModule
  hotwordsDir?: string
  bookNames?: readonly string[]
  punctuation?: OnlinePunctuationService
  secondPass?: Pick<WhisperSecondPassFinalizer, 'isAvailable' | 'transcribe'>
  onFinalization?: (trace: ZipformerFinalizationTrace) => void
  onFinalizationAudio?: (audio: Float32Array, protectedTerms: ReadonlySet<string>) => void
}

const ZIPFORMER_FINAL_PADDING_MS = 640

const DEFAULT_BOOK_NAMES = [
  'Genesis',
  'Exodus',
  'Leviticus',
  'Numbers',
  'Deuteronomy',
  'Joshua',
  'Judges',
  'Ruth',
  '1 Samuel',
  '2 Samuel',
  '1 Kings',
  '2 Kings',
  '1 Chronicles',
  '2 Chronicles',
  'Ezra',
  'Nehemiah',
  'Esther',
  'Job',
  'Psalms',
  'Proverbs',
  'Ecclesiastes',
  'Song of Solomon',
  'Isaiah',
  'Jeremiah',
  'Lamentations',
  'Ezekiel',
  'Daniel',
  'Hosea',
  'Joel',
  'Amos',
  'Obadiah',
  'Jonah',
  'Micah',
  'Nahum',
  'Habakkuk',
  'Zephaniah',
  'Haggai',
  'Zechariah',
  'Malachi',
  'Matthew',
  'Mark',
  'Luke',
  'John',
  'Acts',
  'Romans',
  '1 Corinthians',
  '2 Corinthians',
  'Galatians',
  'Ephesians',
  'Philippians',
  'Colossians',
  '1 Thessalonians',
  '2 Thessalonians',
  '1 Timothy',
  '2 Timothy',
  'Titus',
  'Philemon',
  'Hebrews',
  'James',
  '1 Peter',
  '2 Peter',
  '1 John',
  '2 John',
  '3 John',
  'Jude',
  'Revelation'
] as const

export function resolveZipformerModelDir(
  modelId: string = ZIPFORMER_EN_MODEL_ID,
  appPath?: string
): string | null {
  const candidates: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(join(process.resourcesPath, 'models', 'asr', modelId))
  }
  if (appPath) {
    candidates.push(join(appPath, 'resources', 'models', 'asr', modelId))
  }
  candidates.push(join(process.cwd(), 'resources', 'models', 'asr', modelId))

  for (const dir of candidates) {
    if (existsSync(join(dir, 'tokens.txt'))) {
      return dir
    }
  }
  return null
}

function ensureBpeVocab(modelDir: string): string | undefined {
  const bpeVocabPath = join(modelDir, 'bpe.vocab')
  if (existsSync(bpeVocabPath)) return bpeVocabPath
  const tokensPath = join(modelDir, 'tokens.txt')
  if (!existsSync(tokensPath)) return undefined
  try {
    const lines = readFileSync(tokensPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => `${line.split(' ')[0]}\t0`)
    writeFileSync(bpeVocabPath, `${lines.join('\n')}\n`, 'utf8')
    return bpeVocabPath
  } catch {
    return undefined
  }
}

function loadSherpaOnnx(): SherpaOnnxAsrModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as SherpaOnnxAsrModule
}

function formatTranscriptCase(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return trimmed.toLowerCase()
}

/**
 * Frame-synchronous streaming English ASR powered by `sherpa-onnx-node`
 * Zipformer (`int8`) with BPE `modified_beam_search` hotword boosting.
 */
export class SherpaZipformerEngine implements TranscriptionEngine {
  readonly id = ZIPFORMER_EN_BACKEND_ID
  readonly capabilities: TranscriptionCapabilities = {
    languages: ['en'],
    contextPrompt: true
  }

  private readonly options: SherpaZipformerEngineOptions
  private readonly listeners = new Set<(h: TranscriptionHypothesis) => void>()
  private config: TranscriptionConfig = defaultTranscriptionConfig()
  private modelDir: string | null = null
  private recognizer: SherpaModel<SherpaOnlineRecognizer> | null = null
  private cpuAfterFailure = false
  private streamOwner: SherpaOnlineRecognizer | null = null
  private recoveryFrames: Float32Array[] = []
  private recoverySamples = 0
  private stream: SherpaOnlineStream | null = null
  private activeContext: TranscriptionContext | undefined
  private hotwordsHash = ''
  private hotwordsPath = ''
  private allowlist: Set<string> = new Set()
  private punctuationService: OnlinePunctuationService | null = null
  private secondPassFinalizer: SherpaZipformerEngineOptions['secondPass'] = undefined
  private segmentChunks: Float32Array[] = []
  private segmentSampleCount = 0
  private audioTimeMs = 0
  private segmentStartMs = 0
  private lastPartial = ''
  private segmentTruncated = false
  private segmentOpen = false
  private utteranceId = ''
  private revision = 0
  private capturedStartMs: number | undefined
  private capturedEndMs: number | undefined
  private contextPending = false
  private running = false
  private performanceMode: SystemPerformanceMode = 'balanced'

  constructor(options: SherpaZipformerEngineOptions = {}) {
    this.options = options
  }

  async start(config: TranscriptionConfig): Promise<void> {
    this.config = config
    this.cpuAfterFailure = false
    this.performanceMode = config.performanceMode ?? 'balanced'
    const resolvedDir =
      this.options.modelDir ?? resolveZipformerModelDir(config.modelId || ZIPFORMER_EN_MODEL_ID)
    if (!resolvedDir) {
      throw new Error(
        `Zipformer ASR model files not found for ${config.modelId || ZIPFORMER_EN_MODEL_ID}`
      )
    }
    this.modelDir = resolvedDir
    this.punctuationService = this.options.punctuation ?? new OnlinePunctuationService()
    this.configureSecondPass()
    this.allowlist = this.buildAllowlist()
    this.clearSegmentBuffer()
    this.audioTimeMs = 0
    this.segmentStartMs = 0
    this.segmentOpen = false
    this.contextPending = false
    this.lastPartial = ''
    this.rebuildRecognizer(this.activeContext)
    this.running = true
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    if (!this.running || !this.recognizer || !this.stream || pcm.length === 0) return

    const durationMs = (pcm.length / (this.config.sampleRate || AUDIO_SAMPLE_RATE)) * 1000
    if (!this.segmentOpen) {
      this.segmentOpen = true
      this.utteranceId = randomUUID()
      this.revision = 0
      this.segmentStartMs = timing?.audioStartMs ?? this.audioTimeMs
      this.capturedStartMs = timing?.capturedStartMs
    }
    this.capturedEndMs =
      timing?.capturedStartMs === undefined ? undefined : timing.capturedStartMs + durationMs
    this.appendSegmentAudio(pcm)
    this.audioTimeMs = (timing?.audioStartMs ?? this.audioTimeMs) + durationMs
    const result = this.decodeFrame(pcm, false)
    if (result.endpoint) {
      this.notifySpeechEnd()
      return
    }

    const text = formatTranscriptCase(result.text)
    if (text && text !== this.lastPartial) {
      this.lastPartial = text
      this.emit('partial', text)
    }
  }

  notifySpeechEnd(): void {
    if (!this.running || !this.recognizer || !this.stream || !this.segmentOpen) return
    const sampleRate = this.config.sampleRate || AUDIO_SAMPLE_RATE
    // Supply right context to the streaming encoder without extending the captured interval.
    const padding = new Float32Array(Math.round((sampleRate * ZIPFORMER_FINAL_PADDING_MS) / 1000))
    this.finishUtterance(formatTranscriptCase(this.decodeFrame(padding, true).text))
  }

  private decodeFrame(pcm: Float32Array, final: boolean): { text: string; endpoint: boolean } {
    const recognizer = this.recognizer!
    const sampleRate = this.config.sampleRate || AUDIO_SAMPLE_RATE
    // Keep at most thirty seconds of uncommitted audio for recovery. On unusually long
    // utterances only the retained tail can be reconstructed after device loss.
    const result = recognizer.run((model) => {
      if (this.streamOwner !== model) {
        this.cpuAfterFailure = true
        this.stream = model.createStream()
        this.streamOwner = model
        for (const samples of this.recoveryFrames) {
          this.stream.acceptWaveform({ sampleRate, samples })
          while (model.isReady(this.stream)) model.decode(this.stream)
        }
      }
      const stream = this.stream!
      stream.acceptWaveform({ sampleRate, samples: pcm })
      if (final) stream.inputFinished()
      while (model.isReady(stream)) model.decode(stream)
      const endpoint = !final && model.isEndpoint(stream)
      return { text: endpoint ? '' : (model.getResult(stream).text ?? ''), endpoint }
    })
    if (!final && recognizer.requestedProvider !== 'cpu') {
      this.recoveryFrames.push(pcm.slice())
      this.recoverySamples += pcm.length
      while (this.recoverySamples > sampleRate * 30 && this.recoveryFrames.length) {
        this.recoverySamples -= this.recoveryFrames.shift()!.length
      }
    } else {
      this.recoveryFrames = []
      this.recoverySamples = 0
    }
    return result
  }

  private finishUtterance(text: string): void {
    this.finalizeSegment(text)
    this.resetBuffer()
  }

  resetBuffer(): void {
    this.recoveryFrames = []
    this.recoverySamples = 0
    this.clearSegmentBuffer()
    this.segmentOpen = false
    if (!this.recognizer || !this.stream) return
    this.lastPartial = ''
    this.segmentStartMs = this.audioTimeMs
    if (this.contextPending) {
      this.contextPending = false
      this.allowlist = this.buildAllowlist()
      this.rebuildRecognizer(this.activeContext)
    } else {
      this.stream = this.recognizer.run((model) => model.createStream())
      this.streamOwner = this.recognizer.current
    }
  }

  async updateContext(context: TranscriptionContext): Promise<void> {
    this.activeContext = context
    if (!this.running || !this.modelDir) return
    const content = buildHotwordsContent(context, this.options.bookNames ?? DEFAULT_BOOK_NAMES)
    const nextHash = hashHotwordsContent(content)
    this.contextPending = nextHash !== this.hotwordsHash
    if (this.segmentOpen || !this.contextPending) return
    this.contextPending = false
    this.allowlist = this.buildAllowlist()
    this.rebuildRecognizer(context)
  }

  setPerformanceMode(mode: SystemPerformanceMode): void {
    const wasLowPower = this.performanceMode === 'low-power'
    this.performanceMode = mode
    if (this.running) this.configureSecondPass()
    if (wasLowPower && this.segmentOpen) this.segmentTruncated = true
    if (mode === 'low-power') {
      this.clearSegmentBuffer()
      this.segmentTruncated = this.segmentOpen
    }
  }

  private configureSecondPass(): void {
    if (this.performanceMode === 'low-power') {
      this.secondPassFinalizer = undefined
    } else {
      this.secondPassFinalizer ??=
        this.options.secondPass ??
        (this.options.onFinalizationAudio ? undefined : new WhisperSecondPassFinalizer())
    }
  }

  onHypothesis(cb: (hypothesis: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  async stop(): Promise<void> {
    this.running = false
    this.stream = null
    this.recognizer = null
    this.streamOwner = null
    this.recoveryFrames = []
    this.recoverySamples = 0
    this.secondPassFinalizer = undefined
    this.lastPartial = ''
    this.clearSegmentBuffer()
  }

  private rebuildRecognizer(context: TranscriptionContext | undefined): void {
    if (!this.modelDir) return
    const content = buildHotwordsContent(context, this.options.bookNames ?? DEFAULT_BOOK_NAMES)
    this.hotwordsHash = hashHotwordsContent(content)
    this.hotwordsPath = writeHotwordsFile(content, this.options.hotwordsDir)

    const bpeVocab = ensureBpeVocab(this.modelDir)
    const sherpa = this.options.sherpaModule ?? loadSherpaOnnx()

    const encoder = join(this.modelDir, 'encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx')
    const decoder = join(this.modelDir, 'decoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx')
    const joiner = join(this.modelDir, 'joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx')
    const tokens = join(this.modelDir, 'tokens.txt')

    const modelConfig: Record<string, unknown> = {
      transducer: { encoder, decoder, joiner },
      tokens,
      numThreads: 2,
      debug: 0
    }
    if (bpeVocab) {
      modelConfig.modelingUnit = 'bpe'
      modelConfig.bpeVocab = bpeVocab
    }

    const recognizerConfig: Record<string, unknown> = {
      featConfig: {
        sampleRate: this.config.sampleRate || AUDIO_SAMPLE_RATE,
        featureDim: 80
      },
      modelConfig,
      decodingMethod: bpeVocab ? 'modified_beam_search' : 'greedy_search',
      maxActivePaths: 4,
      enableEndpoint: 1,
      rule1MinTrailingSilence: 2.4,
      rule2MinTrailingSilence: 0.55,
      rule3MinUtteranceLength: 9,
      hotwordsScore: 1.6
    }
    if (bpeVocab && this.hotwordsPath) {
      recognizerConfig.hotwordsFile = this.hotwordsPath
    }

    const provider = this.cpuAfterFailure ? 'cpu' : preferredProvider('sherpa')
    const selected = createSherpaModel(
      'Live speech · ' + this.config.modelId,
      (provider) =>
        new sherpa.OnlineRecognizer({
          ...recognizerConfig,
          modelConfig: { ...modelConfig, provider }
        }),
      provider
    )
    if (provider !== 'cpu' && selected.requestedProvider === 'cpu') this.cpuAfterFailure = true
    this.recognizer = selected
    this.stream = this.recognizer.run((model) => model.createStream())
    this.streamOwner = this.recognizer.current
    this.lastPartial = ''
  }

  private buildAllowlist(): Set<string> {
    const allowlist = new Set<string>()
    const sources = [
      ...(this.options.bookNames ?? DEFAULT_BOOK_NAMES),
      ...(this.activeContext?.vocabulary ?? []),
      ...(this.activeContext?.phrases ?? [])
    ]
    for (const entry of sources) {
      for (const part of entry.toLowerCase().split(/\s+/)) {
        const cleaned = part.replace(/[^a-z0-9'-]/g, '')
        if (cleaned) allowlist.add(cleaned)
      }
    }
    return allowlist
  }

  private clearSegmentBuffer(): void {
    this.segmentTruncated = false
    this.segmentChunks = []
    this.segmentSampleCount = 0
  }

  private appendSegmentAudio(pcm: Float32Array): void {
    if (
      !this.options.onFinalizationAudio &&
      (this.performanceMode === 'low-power' || !this.secondPassFinalizer?.isAvailable())
    )
      return
    const remaining = MAX_SECOND_PASS_SAMPLES - this.segmentSampleCount
    if (pcm.length > remaining) this.segmentTruncated = true
    if (remaining <= 0) return
    const slice = pcm.length > remaining ? pcm.subarray(0, remaining) : pcm
    this.segmentChunks.push(slice.slice())
    this.segmentSampleCount += slice.length
  }

  private takeSegmentAudio(): Float32Array {
    if (this.segmentSampleCount === 0) return new Float32Array(0)
    const combined = new Float32Array(this.segmentSampleCount)
    let offset = 0
    for (const chunk of this.segmentChunks) {
      combined.set(chunk, offset)
      offset += chunk.length
    }
    this.clearSegmentBuffer()
    return combined
  }

  private finalizeSegment(pass1Text: string): void {
    const completeAudio = !this.segmentTruncated
    const segmentAudio = this.takeSegmentAudio()
    if (completeAudio && pass1Text && segmentAudio.length >= MIN_SECOND_PASS_SAMPLES) {
      this.options.onFinalizationAudio?.(segmentAudio, this.allowlist)
    }
    const trace = this.options.onFinalization
    let secondPassText: string | undefined
    let secondPassMs: number | undefined
    let finalText = { text: pass1Text, fromSecondPass: false }
    if (
      completeAudio &&
      this.performanceMode !== 'low-power' &&
      this.secondPassFinalizer?.isAvailable() &&
      segmentAudio.length >= MIN_SECOND_PASS_SAMPLES
    ) {
      const sampleRate = this.config.sampleRate || AUDIO_SAMPLE_RATE
      const durationMs = Math.round((segmentAudio.length / sampleRate) * 1000)
      const started = trace ? performance.now() : undefined
      secondPassText = this.secondPassFinalizer.transcribe(segmentAudio, sampleRate)
      if (started !== undefined) secondPassMs = performance.now() - started
      const reconciled = reconcileDualPassText(pass1Text, secondPassText, this.allowlist, {
        durationMs
      })
      if (reconciled.text) finalText = reconciled
    }
    trace?.({
      pass1Text,
      secondPassText,
      reconciledText: finalText.text,
      fromSecondPass: finalText.fromSecondPass,
      secondPassMs
    })
    if (finalText.text) this.emit('final', finalText.text, !finalText.fromSecondPass)
  }

  private emit(kind: 'partial' | 'final', text: string, applyPunctuation = true): void {
    let outputText = text
    if (kind === 'final') {
      outputText = cleanDisplayTranscriptWords(outputText, this.allowlist)
      if (!outputText) return
      if (applyPunctuation && this.punctuationService) {
        outputText = this.punctuationService.punctuate(outputText)
      }
    } else {
      outputText = stripNonSpeechTags(outputText)
      if (!outputText) return
    }

    const hypothesis: TranscriptionHypothesis = {
      text: outputText,
      utteranceId: this.segmentOpen ? this.utteranceId : undefined,
      revision: this.segmentOpen ? ++this.revision : undefined,
      capturedStartMs: this.capturedStartMs,
      capturedEndMs: this.capturedEndMs,
      kind,
      audioTimeMs: Math.round(this.audioTimeMs),
      wallTimeMs: Date.now(),
      backendId: this.config.backendId,
      profileId: this.config.profileId,
      hypothesisContract: this.config.hypothesisContract,
      windowStartMs: Math.round(this.segmentStartMs),
      windowEndMs: Math.round(this.audioTimeMs),
      hopMs: this.config.hopMs
    }
    for (const listener of this.listeners) {
      listener(hypothesis)
    }
  }
}
