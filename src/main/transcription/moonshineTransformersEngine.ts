import {
  MOONSHINE_TINY_BACKEND_ID,
  MOONSHINE_TINY_MODEL_ID,
  type TranscriptionCapabilities,
  type TranscriptionConfig,
  defaultTranscriptionConfig
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'
import { withMlLock } from './mlSerialize'

export type AsrFn = (pcm: Float32Array, sampleRate: number) => Promise<string>

export type CreateAsrFn = (config: TranscriptionConfig) => Promise<AsrFn>

function textFromAsrResult(result: unknown): string {
  if (Array.isArray(result)) {
    const first = result[0] as { text?: unknown } | undefined
    return typeof first?.text === 'string' ? first.text.trim() : ''
  }
  if (result && typeof result === 'object' && 'text' in result) {
    const text = (result as { text?: unknown }).text
    return typeof text === 'string' ? text.trim() : ''
  }
  return ''
}

export const createTransformersMoonshineAsr: CreateAsrFn = async (config) => {
  let pipeline: (
    task: 'automatic-speech-recognition',
    model: string
  ) => Promise<(audio: Float32Array, options?: { sampling_rate?: number }) => Promise<unknown>>
  try {
    const transformers = await import('@huggingface/transformers')
    pipeline = transformers.pipeline as typeof pipeline
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(
      `Transcription runtime unavailable: ${detail}. Install the optional @huggingface/transformers dependency so onnxruntime-node can load.`
    )
  }

  const asr = await pipeline('automatic-speech-recognition', config.modelId)
  return async (pcm, sampleRate) => {
    const result = await withMlLock(async () => asr(pcm, { sampling_rate: sampleRate }))
    return textFromAsrResult(result)
  }
}

/**
 * Production Moonshine tiny window decoder. Inject `createAsr` in tests so CI
 * exercises this module without downloading weights.
 */
export class MoonshineTransformersEngine {
  readonly id = MOONSHINE_TINY_BACKEND_ID
  readonly capabilities: TranscriptionCapabilities = {
    languages: ['en'],
    contextPrompt: false
  }

  private asr: AsrFn | null = null
  private config = defaultTranscriptionConfig()
  private readonly createAsr: CreateAsrFn

  constructor(options?: { createAsr?: CreateAsrFn }) {
    this.createAsr = options?.createAsr ?? createTransformersMoonshineAsr
  }

  async start(config: TranscriptionConfig): Promise<void> {
    await this.stop()
    this.config = defaultTranscriptionConfig(config)
    this.asr = await this.createAsr(this.config)
  }

  /** Moonshine tiny Transformers path has no prompt API in v1 — intentional no-op. */
  async updateContext(context: TranscriptionContext): Promise<void> {
    void context
  }

  async decodeWindow(pcm: Float32Array): Promise<string> {
    if (!this.asr) {
      throw new Error('Moonshine engine is not started')
    }
    if (pcm.length === 0) return ''
    return this.asr(pcm, this.config.sampleRate)
  }

  async stop(): Promise<void> {
    this.asr = null
  }

  get modelId(): string {
    return this.config.modelId || MOONSHINE_TINY_MODEL_ID
  }
}
