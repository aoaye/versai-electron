import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import {
  ASR_PACKS,
  type AsrPackId,
  type AsrStreamPolicy
} from '../../shared/transcription/modelPacks'
import type {
  TranscriptionAudioFrameTiming,
  TranscriptionConfig,
  TranscriptionEngine,
  TranscriptionHypothesis
} from '../../shared/transcription'
import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'
import { ParakeetOfflineDecoder } from './parakeetOfflineDecoder'
import type { SecondPassFinalizer } from './whisperSecondPassFinalizer'

interface UtteranceSnapshot {
  utteranceId: string
  revision: number
  startMs: number
  endMs: number
  capturedStartMs?: number
  capturedEndMs?: number
}

interface Stream {
  acceptWaveform(packet: { sampleRate: number; samples: Float32Array }): void
  inputFinished(): void
  setOption(key: string, value: string): void
}
interface Recognizer {
  createStream(): Stream
  isReady(stream: Stream): boolean
  decode(stream: Stream): void
  getResult(stream: Stream): { text?: string }
}

const MAX_SEGMENT_SAMPLES = 30 * AUDIO_SAMPLE_RATE

function concatFloat32Arrays(chunks: readonly Float32Array[], totalSamples: number): Float32Array {
  if (chunks.length === 1 && chunks[0].length === totalSamples) return chunks[0]
  const out = new Float32Array(totalSamples)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

/**
 * Strip the previously committed stream prefix from a cumulative `OnlineRecognizer`
 * result so `TranscriptStabilizer` receives only the current utterance delta.
 */
export function extractStreamDelta(fullText: string, committedPrefix: string): string {
  const trimmedFull = fullText.trim()
  const trimmedPrefix = committedPrefix.trim()
  if (!trimmedPrefix) return trimmedFull
  if (!trimmedFull) return ''
  const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30FC]/u
  const WORD_CHAR = /[\p{L}\p{M}\p{N}']/u
  const cleanTail = (s: string): string =>
    s
      .trim()
      .replace(/^[,.;:!?、。，：；？！]+/, '')
      .trim()

  if (trimmedFull.startsWith(trimmedPrefix)) {
    const prevChar = trimmedPrefix.at(-1) ?? ''
    const nextChar = trimmedFull[trimmedPrefix.length]
    if (
      nextChar === undefined ||
      !WORD_CHAR.test(nextChar) ||
      CJK_CHAR.test(prevChar) ||
      CJK_CHAR.test(nextChar)
    ) {
      return cleanTail(trimmedFull.slice(trimmedPrefix.length))
    }
  }

  // Spaceless CJK / non-whitespace-delimited text (including mixed-script code-switching):
  // compare stripped alphanumeric/letter runs and advance by Unicode code point.
  if (CJK_CHAR.test(trimmedPrefix) || CJK_CHAR.test(trimmedFull)) {
    const stripPunct = (s: string): string => s.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()
    const normPrefix = stripPunct(trimmedPrefix)
    if (normPrefix.length > 0 && stripPunct(trimmedFull).startsWith(normPrefix)) {
      let matched = 0
      let cut = 0
      let lastMatchedChar = ''
      for (const ch of trimmedFull) {
        if (matched >= normPrefix.length) {
          if (/\p{M}/u.test(ch)) {
            cut += ch.length
            continue
          }
          break
        }
        const chNorm = stripPunct(ch)
        if (chNorm.length > 0) {
          matched += chNorm.length
          lastMatchedChar = ch
        }
        cut += ch.length
      }
      const nextChar = trimmedFull[cut]
      const splitsNonCjkWord =
        nextChar !== undefined &&
        WORD_CHAR.test(nextChar) &&
        !CJK_CHAR.test(lastMatchedChar) &&
        !CJK_CHAR.test(nextChar)
      if (!splitsNonCjkWord) {
        return cleanTail(trimmedFull.slice(cut))
      }
    } else if (CJK_CHAR.test(trimmedPrefix) && CJK_CHAR.test(trimmedFull)) {
      const strippedPrefix = trimmedPrefix.replace(/[^\p{L}\p{M}\p{N}]+$/u, '')
      const trailingCjk = strippedPrefix.match(
        /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30FC]{2,}$/u
      )?.[0]
      if (trailingCjk) {
        const expectedIdx = strippedPrefix.length - trailingCjk.length
        const maxIdx = expectedIdx + 8
        let bestIdx = -1
        let bestDist = Infinity
        let pos = trimmedFull.indexOf(trailingCjk)
        while (pos !== -1 && pos <= maxIdx) {
          const dist = Math.abs(pos - expectedIdx)
          if (dist < bestDist) {
            bestDist = dist
            bestIdx = pos
          }
          pos = trimmedFull.indexOf(trailingCjk, pos + 1)
        }
        if (bestIdx !== -1) {
          return cleanTail(trimmedFull.slice(bestIdx + trailingCjk.length))
        }
      }
    }
  }

  // Unicode-aware word tokenization (supports all 28 languages in nemotron-multi).
  const norm = (w: string): string =>
    w.toLowerCase().replace(/^[^\p{L}\p{M}\p{N}']+|[^\p{L}\p{M}\p{N}']+$/gu, '')
  const prefixWords = trimmedPrefix.split(/\s+/).map(norm).filter(Boolean)
  const fullTokens = trimmedFull
    .split(/\s+/)
    .map((raw) => ({ raw, norm: norm(raw) }))
    .filter((t) => t.norm.length > 0)

  if (prefixWords.length === 0) return trimmedFull
  if (fullTokens.length === 0) return ''

  // 1. Exact normalized word-prefix match (handles boundary punctuation/casing shifts).
  if (fullTokens.length >= prefixWords.length) {
    let matched = 0
    for (let i = 0; i < prefixWords.length; i++) {
      if (fullTokens[i].norm !== prefixWords[i]) break
      matched++
    }
    if (matched === prefixWords.length) {
      return cleanTail(
        fullTokens
          .slice(prefixWords.length)
          .map((t) => t.raw)
          .join(' ')
      )
    }
  }

  // 2. Tail-anchor match if an earlier word in the prefix was revised (e.g. "It is" -> "It's").
  // Search outward from expected tail index so repeated common words match the nearest occurrence.
  for (let anchorLen = Math.min(4, prefixWords.length); anchorLen >= 1; anchorLen--) {
    const anchor = prefixWords.slice(prefixWords.length - anchorLen)
    const expected = prefixWords.length - anchorLen
    const maxBack = anchorLen === 1 ? 1 : 3
    const searchFrom = Math.max(0, expected - maxBack)
    const searchTo = Math.min(fullTokens.length - anchorLen, expected + 2)
    const candidates: number[] = []
    if (expected >= searchFrom && expected <= searchTo) candidates.push(expected)
    for (let d = 1; d <= Math.max(maxBack, 2); d++) {
      if (d <= maxBack && expected - d >= searchFrom && expected - d <= searchTo) {
        candidates.push(expected - d)
      }
      if (d <= 2 && expected + d >= searchFrom && expected + d <= searchTo) {
        candidates.push(expected + d)
      }
    }
    for (const i of candidates) {
      let ok = true
      for (let j = 0; j < anchorLen; j++) {
        if (fullTokens[i + j].norm !== anchor[j]) {
          ok = false
          break
        }
      }
      if (ok) {
        return cleanTail(
          fullTokens
            .slice(i + anchorLen)
            .map((t) => t.raw)
            .join(' ')
        )
      }
    }
  }

  // 3. Safe tail fallback: never re-emit the entire prior committed stream.
  return fullTokens.length > prefixWords.length
    ? cleanTail(
        fullTokens
          .slice(prefixWords.length)
          .map((t) => t.raw)
          .join(' ')
      )
    : ''
}

/** Decode in the transcription worker. The capture front end supplies speech boundaries. */
export class PackedAsrEngine implements TranscriptionEngine {
  readonly capabilities
  private readonly chunkMs: number
  private readonly chunkSamples: number
  private readonly tailSamples: number
  private readonly streamPolicy: AsrStreamPolicy
  private model?: SherpaModel<Recognizer>
  private parakeet?: SecondPassFinalizer
  private stream?: Stream
  private owner?: Recognizer
  private frames: Float32Array[] = []
  private utteranceFrames: Float32Array[] = []
  private pendingChunks: Float32Array[] = []
  private pendingSamples = 0
  private samples = 0
  private streamSamples = 0
  private startMs = 0
  private endMs = 0
  private capturedStartMs?: number
  private capturedEndMs?: number
  private utteranceId = ''
  private revision = 0
  private partial = ''
  private committedStreamText = ''
  private language = 'auto'
  private sessionGeneration = 0
  private activeAbort?: AbortController
  private pendingFinal: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()

  constructor(
    readonly id: AsrPackId,
    private readonly dir?: string,
    private readonly createParakeet: (dir: string) => SecondPassFinalizer = (modelDir) =>
      new ParakeetOfflineDecoder(modelDir)
  ) {
    const pack = ASR_PACKS[id]
    this.capabilities = {
      languages: id === 'qwen-mixed' ? ['en', 'zh'] : [...pack.capability.languages],
      contextPrompt: false
    }
    const streaming = pack.streaming
    this.chunkMs = streaming?.chunkMs ?? 0
    this.chunkSamples = streaming ? Math.round((streaming.chunkMs * AUDIO_SAMPLE_RATE) / 1000) : 0
    const rawTail = streaming ? Math.round((streaming.tailMs * AUDIO_SAMPLE_RATE) / 1000) : 0
    this.tailSamples = this.chunkSamples > 0 ? Math.min(rawTail, this.chunkSamples) : 0
    this.streamPolicy = streaming?.streamPolicy ?? 'per-utterance'
  }

  async start(config: TranscriptionConfig): Promise<void> {
    const dir = this.dir
    if (!dir) throw new Error('Transcription pack is missing. Download it in Settings → Audio.')
    await this.stop()
    this.endMs = 0
    this.language =
      config.spokenLanguage?.mode === 'fixed'
        ? new Intl.Locale(config.spokenLanguage.language).language
        : 'auto'

    if (this.id === 'parakeet-tdt-en') {
      const decoder = this.createParakeet(dir)
      if (!decoder.isAvailable()) {
        decoder.dispose?.()
        throw new Error(
          'Parakeet transcription pack is incomplete. Re-download it in Settings → Audio.'
        )
      }
      this.parakeet = decoder
      return
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sherpa = require('sherpa-onnx-node') as Record<
      'OnlineRecognizer' | 'OfflineRecognizer',
      new (options: Record<string, unknown>) => Recognizer
    >
    const file = (name: string): string => join(dir, name)
    const offline = this.id === 'qwen-mixed'
    const Constructor = offline ? sherpa.OfflineRecognizer : sherpa.OnlineRecognizer
    const architecture = offline
      ? {
          qwen3Asr: {
            convFrontend: file('conv_frontend.onnx'),
            encoder: file('encoder.int8.onnx'),
            decoder: file('decoder.int8.onnx'),
            tokenizer: file('tokenizer')
          },
          tokens: ''
        }
      : {
          transducer: {
            encoder: file('encoder.int8.onnx'),
            decoder: file('decoder.int8.onnx'),
            joiner: file('joiner.int8.onnx')
          },
          tokens: file('tokens.txt')
        }
    this.model = createSherpaModel(
      ASR_PACKS[this.id].modelId,
      (provider) =>
        new Constructor({
          featConfig: { sampleRate: AUDIO_SAMPLE_RATE, featureDim: 80 },
          modelConfig: { ...architecture, numThreads: 2, provider },
          decodingMethod: 'greedy_search',
          enableEndpoint: false
        })
    )

    if (this.id === 'nemotron-en' && config.secondPassPackDirectory) {
      const candidate = this.createParakeet(config.secondPassPackDirectory)
      if (candidate.isAvailable()) {
        this.parakeet = candidate
      } else {
        candidate.dispose?.()
      }
    }
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    if ((!this.model && !this.parakeet) || !pcm.length) return
    let offset = 0
    const baseTime = timing?.audioStartMs ?? this.endMs
    const capSamples = this.chunkSamples > 0 ? this.streamSamples : this.samples
    let activeCap = capSamples

    while (offset < pcm.length) {
      const remainingCap = MAX_SEGMENT_SAMPLES - activeCap
      const count = Math.min(pcm.length - offset, remainingCap)
      if (count <= 0) {
        if (this.chunkSamples > 0) this.finalizeOnline(true)
        else this.notifySpeechEnd()
        activeCap = 0
        continue
      }
      const frame = pcm.slice(offset, offset + count)
      if (!this.samples) {
        this.startMs = baseTime + (offset * 1000) / AUDIO_SAMPLE_RATE
        this.capturedStartMs =
          timing?.capturedStartMs === undefined
            ? undefined
            : timing.capturedStartMs + (offset * 1000) / AUDIO_SAMPLE_RATE
        this.utteranceId = randomUUID()
      }
      offset += count
      this.samples += count
      if (this.chunkSamples > 0) this.streamSamples += count
      activeCap = this.chunkSamples > 0 ? this.streamSamples : this.samples
      this.endMs = baseTime + (offset * 1000) / AUDIO_SAMPLE_RATE
      this.capturedEndMs =
        timing?.capturedStartMs === undefined
          ? undefined
          : timing.capturedStartMs + (offset * 1000) / AUDIO_SAMPLE_RATE

      if (this.chunkSamples > 0) {
        if (this.parakeet?.isAvailable()) {
          this.utteranceFrames.push(frame)
        }
        this.pendingChunks.push(frame)
        this.pendingSamples += count
        while (this.pendingSamples >= this.chunkSamples) {
          const chunk = this.drainPending(this.chunkSamples)
          this.frames.push(chunk)
          this.decodeOnline(chunk, false, false)
        }
        if (this.streamSamples >= MAX_SEGMENT_SAMPLES) {
          this.finalizeOnline(true)
          activeCap = 0
        }
      } else {
        this.frames.push(frame)
        if (this.samples >= MAX_SEGMENT_SAMPLES) {
          this.notifySpeechEnd()
          activeCap = 0
        }
      }
    }
  }

  private drainPending(targetSamples: number): Float32Array {
    const take = Math.min(targetSamples, this.pendingSamples)
    if (take <= 0) return new Float32Array(0)
    if (this.pendingChunks.length === 1 && this.pendingChunks[0].length === take) {
      const exact = this.pendingChunks.pop()!
      this.pendingSamples = 0
      return exact
    }
    const out = new Float32Array(take)
    let filled = 0
    while (filled < take && this.pendingChunks.length > 0) {
      const head = this.pendingChunks[0]
      const needed = take - filled
      if (head.length <= needed) {
        out.set(head, filled)
        filled += head.length
        this.pendingChunks.shift()
      } else {
        out.set(head.subarray(0, needed), filled)
        this.pendingChunks[0] = head.subarray(needed)
        filled += needed
      }
    }
    this.pendingSamples -= take
    return out
  }

  private decodeOnline(
    chunk: Float32Array | undefined,
    final: boolean,
    hardReset: boolean,
    suppressFinalEmit = false
  ): { fullText: string; deltaText: string } {
    const tail = final && this.tailSamples > 0 ? new Float32Array(this.tailSamples) : undefined
    const fullText = this.model!.run((recognizer) => {
      const createStream = !this.stream || this.owner !== recognizer
      const stream = createStream ? recognizer.createStream() : this.stream!
      let decoded = false
      const feed = (samples: Float32Array): void => {
        if (!samples.length) return
        stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples })
        while (recognizer.isReady(stream)) {
          recognizer.decode(stream)
          decoded = true
        }
      }
      if (createStream) {
        this.owner = recognizer
        this.stream = stream
        if (this.id === 'nemotron-multi') stream.setOption('language', this.language)
        // Replay buffered chunks once when creating or recovering a stream.
        for (const saved of this.frames) feed(saved)
      } else if (chunk) {
        feed(chunk)
      }
      if (final) {
        if (tail) feed(tail)
        if (hardReset) stream.inputFinished()
        while (recognizer.isReady(stream)) {
          recognizer.decode(stream)
          decoded = true
        }
      }
      return decoded || final ? (recognizer.getResult(stream).text?.trim() ?? '') : ''
    })
    // Commit tail to replay history only after model.run() succeeds (prevents double-tail on GPU->CPU fallback).
    if (tail && !hardReset) {
      this.frames.push(tail)
      this.streamSamples += tail.length
    }
    const deltaText =
      this.streamPolicy === 'continuous'
        ? extractStreamDelta(fullText, this.committedStreamText)
        : fullText
    if (!suppressFinalEmit) {
      this.emit(deltaText, final)
    }
    return { fullText, deltaText }
  }

  private ensureAbortController(): AbortController {
    if (!this.activeAbort || this.activeAbort.signal.aborted) {
      this.activeAbort = new AbortController()
    }
    return this.activeAbort
  }

  private captureUtteranceSnapshot(): UtteranceSnapshot {
    return {
      utteranceId: this.utteranceId,
      revision: ++this.revision,
      startMs: this.startMs,
      endMs: this.endMs,
      capturedStartMs: this.capturedStartMs,
      capturedEndMs: this.capturedEndMs
    }
  }

  private enqueueParakeetFinal(
    parakeet: SecondPassFinalizer,
    samples: Float32Array,
    fallbackText: string,
    snapshot: UtteranceSnapshot
  ): void {
    const generation = this.sessionGeneration
    const signal = this.ensureAbortController().signal
    const run = async (): Promise<void> => {
      if (generation !== this.sessionGeneration || signal.aborted) return
      const pass2Text = await parakeet.transcribe(samples, AUDIO_SAMPLE_RATE, signal)
      if (generation !== this.sessionGeneration || signal.aborted) return
      const finalText = pass2Text || fallbackText
      if (!finalText) return
      this.emitSnapshot(finalText, true, snapshot)
      // If a subsequent utterance is already active, allow its next partial to refresh provisionalTail.
      if (this.samples > 0) this.partial = ''
    }
    this.pendingFinal = this.pendingFinal.then(run, run)
  }

  private finalizeOnline(hardReset: boolean): void {
    const remainder = this.pendingSamples > 0 ? this.drainPending(this.pendingSamples) : undefined
    if (remainder && remainder.length > 0) {
      this.frames.push(remainder)
    }
    const parakeet = this.parakeet?.isAvailable() ? this.parakeet : undefined
    const { fullText, deltaText } = this.decodeOnline(remainder, true, hardReset, Boolean(parakeet))
    const utterancePcm = parakeet
      ? concatFloat32Arrays(this.utteranceFrames, this.samples)
      : undefined
    const snapshot = parakeet ? this.captureUtteranceSnapshot() : undefined
    if (hardReset) {
      this.clearStreamState()
    } else {
      if (fullText) this.committedStreamText = fullText
      this.samples = 0
      this.partial = ''
      this.revision = 0
      this.pendingChunks = []
      this.pendingSamples = 0
      this.utteranceFrames = []
    }
    if (parakeet && utterancePcm && snapshot) {
      this.enqueueParakeetFinal(parakeet, utterancePcm, deltaText, snapshot)
    }
  }

  notifySpeechEnd(): void {
    if ((!this.model && !this.parakeet) || !this.samples) return
    if (this.id === 'parakeet-tdt-en' && this.parakeet) {
      const samples = concatFloat32Arrays(this.frames, this.samples)
      const snapshot = this.captureUtteranceSnapshot()
      const parakeet = this.parakeet
      this.clearStreamState()
      this.enqueueParakeetFinal(parakeet, samples, '', snapshot)
      return
    }
    if (!this.model) return
    if (this.chunkSamples === 0) {
      const samples = concatFloat32Arrays(this.frames, this.samples)
      const text = this.model.run((recognizer) => {
        const stream = recognizer.createStream()
        stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples })
        recognizer.decode(stream)
        return recognizer.getResult(stream).text?.trim() ?? ''
      })
      this.emit(text, true)
      this.clearStreamState()
    } else {
      const hardReset =
        this.streamPolicy === 'per-utterance' ||
        this.streamSamples + this.tailSamples >= MAX_SEGMENT_SAMPLES
      this.finalizeOnline(hardReset)
    }
  }

  private emit(text: string, final: boolean): void {
    if (!text || (!final && this.partial === text)) return
    this.partial = text
    this.emitSnapshot(text, final, this.captureUtteranceSnapshot())
  }

  private emitSnapshot(text: string, final: boolean, snapshot: UtteranceSnapshot): void {
    if (!text) return
    const isOffline = !ASR_PACKS[this.id].streaming
    const event: TranscriptionHypothesis = {
      text,
      kind: final ? 'final' : 'partial',
      utteranceId: snapshot.utteranceId,
      revision: snapshot.revision,
      backendId: this.id,
      profileId: this.id,
      hypothesisContract: isOffline ? 'cumulative-utterance' : 'streaming-incremental',
      windowStartMs: snapshot.startMs,
      windowEndMs: snapshot.endMs,
      audioTimeMs: snapshot.endMs,
      wallTimeMs: Date.now(),
      capturedStartMs: snapshot.capturedStartMs,
      capturedEndMs: snapshot.capturedEndMs,
      hopMs: this.chunkMs > 0 ? this.chunkMs : snapshot.endMs - snapshot.startMs
    }
    for (const listener of this.listeners) listener(event)
  }

  private clearStreamState(): void {
    this.stream = undefined
    this.owner = undefined
    this.frames = []
    this.utteranceFrames = []
    this.pendingChunks = []
    this.pendingSamples = 0
    this.samples = 0
    this.streamSamples = 0
    this.partial = ''
    this.committedStreamText = ''
    this.revision = 0
  }

  resetBuffer(): void {
    this.sessionGeneration++
    this.activeAbort?.abort()
    this.activeAbort = undefined
    this.clearStreamState()
  }

  async flushPending(): Promise<void> {
    await this.pendingFinal
  }

  onHypothesis(listener: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async stop(): Promise<void> {
    this.resetBuffer()
    this.parakeet?.dispose?.()
    this.parakeet = undefined
    this.model = undefined
    await this.pendingFinal
  }
}
