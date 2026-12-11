import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import { ASR_PACKS, type AsrPackId } from '../../shared/transcription/modelPacks'
import type {
  TranscriptionAudioFrameTiming,
  TranscriptionConfig,
  TranscriptionEngine,
  TranscriptionHypothesis
} from '../../shared/transcription'
import { createSherpaModel, type SherpaModel } from '../ml/inferenceProvider'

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

/** Decode in the transcription worker. The capture front end supplies speech boundaries. */
export class PackedAsrEngine implements TranscriptionEngine {
  readonly capabilities
  private model?: SherpaModel<Recognizer>
  private stream?: Stream
  private owner?: Recognizer
  private frames: Float32Array[] = []
  private samples = 0
  private startMs = 0
  private endMs = 0
  private capturedStartMs?: number
  private capturedEndMs?: number
  private utteranceId = ''
  private revision = 0
  private partial = ''
  private language = 'auto'
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()

  constructor(
    readonly id: AsrPackId,
    private readonly dir?: string
  ) {
    this.capabilities = {
      languages: id === 'qwen-mixed' ? ['en', 'zh'] : [...ASR_PACKS[id].capability.languages],
      contextPrompt: false
    }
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
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    if (!this.model || !pcm.length) return
    let offset = 0
    const baseTime = timing?.audioStartMs ?? this.endMs
    while (offset < pcm.length) {
      const count = Math.min(pcm.length - offset, MAX_SEGMENT_SAMPLES - this.samples)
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
      this.endMs = baseTime + (offset * 1000) / AUDIO_SAMPLE_RATE
      this.capturedEndMs =
        timing?.capturedStartMs === undefined
          ? undefined
          : timing.capturedStartMs + (offset * 1000) / AUDIO_SAMPLE_RATE
      this.frames.push(frame)
      if (this.id !== 'qwen-mixed') this.decodeOnline(frame, false)
      if (this.samples >= MAX_SEGMENT_SAMPLES) this.notifySpeechEnd()
    }
  }

  private decodeOnline(frame: Float32Array | undefined, final: boolean): void {
    const text = this.model!.run((recognizer) => {
      const createStream = !this.stream || this.owner !== recognizer
      const stream = createStream ? recognizer.createStream() : this.stream!
      let decoded = false
      const feed = (samples: Float32Array): void => {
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
        // The current frame is already in frames. Replay once when creating or recovering a stream.
        for (const saved of this.frames) feed(saved)
      } else if (frame) feed(frame)
      if (final) {
        stream.acceptWaveform({
          sampleRate: AUDIO_SAMPLE_RATE,
          samples: new Float32Array(AUDIO_SAMPLE_RATE)
        })
        stream.inputFinished()
        while (recognizer.isReady(stream)) recognizer.decode(stream)
      }
      return decoded || final ? (recognizer.getResult(stream).text?.trim() ?? '') : ''
    })
    this.emit(text, final)
  }

  notifySpeechEnd(): void {
    if (!this.model || !this.samples) return
    if (this.id === 'qwen-mixed') {
      const samples = new Float32Array(this.samples)
      let offset = 0
      for (const frame of this.frames) {
        samples.set(frame, offset)
        offset += frame.length
      }
      const text = this.model.run((recognizer) => {
        const stream = recognizer.createStream()
        stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples })
        recognizer.decode(stream)
        return recognizer.getResult(stream).text?.trim() ?? ''
      })
      this.emit(text, true)
    } else this.decodeOnline(undefined, true)
    this.resetBuffer()
  }

  private emit(text: string, final: boolean): void {
    if (!text || (!final && this.partial === text)) return
    this.partial = text
    const event: TranscriptionHypothesis = {
      text,
      kind: final ? 'final' : 'partial',
      utteranceId: this.utteranceId,
      revision: ++this.revision,
      backendId: this.id,
      profileId: this.id,
      hypothesisContract:
        this.id === 'qwen-mixed' ? 'cumulative-utterance' : 'streaming-incremental',
      windowStartMs: this.startMs,
      windowEndMs: this.endMs,
      audioTimeMs: this.endMs,
      wallTimeMs: Date.now(),
      capturedStartMs: this.capturedStartMs,
      capturedEndMs: this.capturedEndMs,
      hopMs: this.id === 'qwen-mixed' ? this.endMs - this.startMs : 560
    }
    for (const listener of this.listeners) listener(event)
  }

  resetBuffer(): void {
    this.stream = undefined
    this.owner = undefined
    this.frames = []
    this.samples = 0
    this.partial = ''
    this.revision = 0
  }
  onHypothesis(listener: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  async stop(): Promise<void> {
    this.resetBuffer()
    this.model = undefined
  }
}
