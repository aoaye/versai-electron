/**
 * Dynamic import of the optional Transformers.js runtime.
 * Keep this in one module so ASR and embeddings share the same load failure.
 */
export async function importHuggingfaceTransformers(): Promise<
  typeof import('@huggingface/transformers')
> {
  return import('@huggingface/transformers')
}

export function wrapTransformersLoadError(
  kind: 'Transcription' | 'Embedding',
  error: unknown
): Error {
  const detail = error instanceof Error ? error.message : String(error)
  return new Error(
    `${kind} runtime unavailable: ${detail}. Install the optional @huggingface/transformers dependency so onnxruntime-node can load.`
  )
}
