import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import type {
  TranscriptionAudioFrameTiming,
  TranscriptionEngine,
  TranscriptionHypothesis
} from '../../src/shared/transcription'

interface OnlineStream {
  acceptWaveform(input: { sampleRate: number; samples: Float32Array }): void
  inputFinished(): void
}

interface OnlineRecognizer {
  createStream(): OnlineStream
  isReady(stream: OnlineStream): boolean
  decode(stream: OnlineStream): void
  getResult(stream: OnlineStream): { text?: string }
}

export class StreamingCandidate implements TranscriptionEngine {
  readonly capabilities = { languages: ['en'], contextPrompt: false }
  private recognizer: OnlineRecognizer | undefined
  private stream?: ReturnType<OnlineRecognizer['createStream']>
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()
  private startMs?: number
  private endMs = 0
  private capturedStartMs?: number
  private capturedEndMs?: number
  private utteranceId = ''
  private revision = 0
  private partial = ''

  constructor(
    readonly id: string,
    private readonly modelDir: string,
    private readonly threads: number,
    private readonly beam?: number,
    private readonly hotwordsFile?: string
  ) {}

  async start(): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { OnlineRecognizer } = require('sherpa-onnx-node') as {
      OnlineRecognizer: new (config: Record<string, unknown>) => OnlineRecognizer
    }
    this.recognizer = new OnlineRecognizer({
      featConfig: { sampleRate: AUDIO_SAMPLE_RATE, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: join(this.modelDir, 'encoder.int8.onnx'),
          decoder: join(this.modelDir, 'decoder.int8.onnx'),
          joiner: join(this.modelDir, 'joiner.int8.onnx')
        },
        tokens: join(this.modelDir, 'tokens.txt'),
        provider: 'cpu',
        numThreads: this.threads
      },
      decodingMethod: this.beam ? 'modified_beam_search' : 'greedy_search',
      maxActivePaths: this.beam ?? 4,
      hotwordsFile: this.hotwordsFile ?? '',
      enableEndpoint: false
    })
    this.resetBuffer()
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    if (!this.recognizer || pcm.length === 0) return
    this.stream ??= this.recognizer.createStream()
    const start = timing?.audioStartMs ?? this.endMs
    if (this.startMs === undefined) {
      this.startMs = start
      this.capturedStartMs = timing?.capturedStartMs
      this.utteranceId = randomUUID()
    }
    const durationMs = (1000 * pcm.length) / AUDIO_SAMPLE_RATE
    this.endMs = start + durationMs
    this.capturedEndMs =
      timing?.capturedStartMs === undefined ? undefined : timing.capturedStartMs + durationMs
    this.stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples: pcm })
    this.decode('partial')
  }

  notifySpeechEnd(): void {
    if (this.startMs === undefined || !this.stream) return
    this.stream.acceptWaveform({
      sampleRate: AUDIO_SAMPLE_RATE,
      samples: new Float32Array(AUDIO_SAMPLE_RATE)
    })
    this.stream.inputFinished()
    this.decode('final')
    this.resetBuffer()
  }

  resetBuffer(): void {
    // Allocate on the first frame so consecutive resets do not create unused native streams.
    this.stream = undefined
    this.startMs = undefined
    this.partial = ''
    this.revision = 0
  }

  onHypothesis(listener: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async stop(): Promise<void> {
    this.recognizer = undefined
    this.resetBuffer()
  }

  private decode(kind: 'partial' | 'final'): void {
    if (!this.recognizer || !this.stream || this.startMs === undefined) return
    let decoded = false
    while (this.recognizer.isReady(this.stream)) {
      this.recognizer.decode(this.stream)
      decoded = true
    }
    if (!decoded && kind === 'partial') return
    const text = this.recognizer.getResult(this.stream).text?.trim() ?? ''
    if (!text || (kind === 'partial' && text === this.partial)) return
    this.partial = text
    const event: TranscriptionHypothesis = {
      text,
      kind,
      utteranceId: this.utteranceId,
      revision: ++this.revision,
      capturedStartMs: this.capturedStartMs,
      capturedEndMs: this.capturedEndMs,
      audioTimeMs: this.endMs,
      wallTimeMs: Date.now(),
      windowStartMs: this.startMs,
      windowEndMs: this.endMs,
      backendId: this.id,
      profileId: this.id,
      hypothesisContract: 'streaming-incremental',
      hopMs: 560
    }
    for (const listener of this.listeners) listener(event)
  }
}
