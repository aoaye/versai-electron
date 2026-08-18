import type { TranscriptionBackend } from '../schema'
import { huggingfaceHubBytes } from './modelBytes'

export interface TransformersLoadResult {
  backend: TranscriptionBackend | null
  modelDownloadBytes: number
  notes: string[]
}

/**
 * Persistent Transformers.js ASR adapter. Optional dependency is loaded dynamically
 * so root `npm test` does not require the nested package install.
 */
export async function tryCreateTransformersBackend(
  modelId: string,
  audioCtx: number | 'default' = 'default'
): Promise<TransformersLoadResult> {
  const notes: string[] = []
  if (audioCtx !== 'default') {
    notes.push(
      `audio_ctx=${String(audioCtx)} cannot be applied: Transformers.js ONNX Whisper exports a fixed 30s mel encoder. Trim is a whisper.cpp C API / CLI -ac capability-gap on this runtime.`
    )
  }
  try {
    const transformers = await import('@huggingface/transformers')
    const pipe = await transformers.pipeline('automatic-speech-recognition', modelId)
    notes.push(`Loaded Transformers.js pipeline for ${modelId}`)
    notes.push(
      'High-level ASR pipeline re-decodes the supplied window; Moonshine native streaming increments are not exposed as a separate API.'
    )
    let calls = 0
    const backend: TranscriptionBackend = {
      id: `transformers-js:${modelId}`,
      async load(): Promise<void> {
        calls += 1
        if (calls > 1) notes.push('load() called more than once — unexpected')
      },
      async transcribeWindow(pcm, sampleRate): Promise<string> {
        const result = await pipe(pcm, { sampling_rate: sampleRate })
        const text = Array.isArray(result) ? result[0]?.text : result?.text
        return typeof text === 'string' ? text.trim() : ''
      },
      async stop(): Promise<void> {
        return
      }
    }
    await backend.load()
    return { backend, modelDownloadBytes: huggingfaceHubBytes(modelId), notes }
  } catch (err) {
    notes.push(
      `Transformers.js unavailable (${err instanceof Error ? err.message : String(err)}). Install optional dep in scripts/transcribe-spike to measure.`
    )
    return { backend: null, modelDownloadBytes: 0, notes }
  }
}
