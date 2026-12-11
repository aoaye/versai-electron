import { createDevicePipeline, type DevicePipeline } from '../ml/inferenceProvider'
import {
  MOONSHINE_BASE_BACKEND_ID,
  MOONSHINE_BASE_MODEL_ID,
  type TranscriptionCapabilities,
  type TranscriptionConfig,
  defaultTranscriptionConfig
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'
import {
  importHuggingfaceTransformers,
  isCorruptModelLoadError,
  purgeTransformersModelCache,
  wrapTransformersLoadError
} from '../ml/huggingfaceTransformers'
import { scheduleMl } from './mlSerialize'
import { stripNonSpeechTags } from './nonWordGuard'

export type AsrFn = ((pcm: Float32Array, sampleRate: number) => Promise<string>) & {
  dispose?: () => Promise<void>
}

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

export const createTransformersAsr: CreateAsrFn = async (config) => {
  type AsrPipelineFactory = (
    task: 'automatic-speech-recognition',
    model: string,
    options: { device: string }
  ) => Promise<
    ((audio: Float32Array, options?: { sampling_rate?: number }) => Promise<unknown>) & {
      dispose?: () => Promise<unknown>
    }
  >
  const load = (): Promise<DevicePipeline<Awaited<ReturnType<AsrPipelineFactory>>>> =>
    createDevicePipeline('Speech · ' + config.modelId, async (device) => {
      const transformers = await importHuggingfaceTransformers(device).catch((error) => {
        throw wrapTransformersLoadError('Transcription', error)
      })
      const pipeline = transformers.pipeline as AsrPipelineFactory
      return pipeline('automatic-speech-recognition', config.modelId, { device })
    })
  let asr
  try {
    asr = await load()
  } catch (error: unknown) {
    // A truncated/corrupt cached download (e.g. Windows "system error number 13") would fail
    // forever; purge the userData cache copy once and re-download.
    if (!isCorruptModelLoadError(error) || !purgeTransformersModelCache(config.modelId)) {
      throw error
    }
    asr = await load()
  }
  const decode: AsrFn = async (pcm, sampleRate) => {
    const result = await scheduleMl({ class: 'asr' }, async () =>
      asr.run((session) => session(pcm, { sampling_rate: sampleRate }))
    )
    return textFromAsrResult(result)
  }
  decode.dispose = asr.dispose
  return decode
}

/** @deprecated Use createTransformersAsr */
export const createTransformersMoonshineAsr = createTransformersAsr

/**
 * Transformers.js ONNX ASR window decoder (Moonshine / Whisper). Inject `createAsr`
 * in tests so CI exercises this module without downloading weights.
 */
export class MoonshineTransformersEngine {
  private _id = MOONSHINE_BASE_BACKEND_ID
  readonly capabilities: TranscriptionCapabilities = {
    languages: ['en'],
    contextPrompt: false
  }

  private asr: AsrFn | null = null
  private config = defaultTranscriptionConfig()
  private readonly createAsr: CreateAsrFn

  constructor(options?: { createAsr?: CreateAsrFn }) {
    this.createAsr = options?.createAsr ?? createTransformersAsr
  }

  get id(): string {
    return this._id
  }

  async start(config: TranscriptionConfig): Promise<void> {
    await this.stop()
    this.config = defaultTranscriptionConfig(config)
    this._id = this.config.backendId || MOONSHINE_BASE_BACKEND_ID
    this.asr = await this.createAsr(this.config)
  }

  /** Transformers Moonshine/Whisper path has no prompt API in v1 — intentional no-op. */
  async updateContext(context: TranscriptionContext): Promise<void> {
    void context
  }

  async decodeWindow(pcm: Float32Array): Promise<string> {
    if (!this.asr) {
      throw new Error('ASR engine is not started')
    }
    if (pcm.length === 0) return ''
    const raw = await this.asr(pcm, this.config.sampleRate)
    return stripNonSpeechTags(raw)
  }

  async stop(): Promise<void> {
    const previous = this.asr
    this.asr = null
    await previous?.dispose?.()
  }

  get modelId(): string {
    return this.config.modelId || MOONSHINE_BASE_MODEL_ID
  }
}
