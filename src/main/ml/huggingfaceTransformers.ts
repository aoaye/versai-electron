import { existsSync } from 'node:fs'

export interface TransformersEnvLike {
  cacheDir?: string
  localModelPath?: string
  allowLocalModels?: boolean
}

/**
 * Configure `@huggingface/transformers` environment before creating pipelines.
 * Ensures packaged builds never write to read-only `node_modules/.cache` and
 * resolves bundled local retrieval models offline when present.
 */
export function configureTransformersEnv(env: TransformersEnvLike | undefined): void {
  if (!env) return
  const cacheDir = process.env.VERSAI_TRANSFORMERS_CACHE_DIR?.trim()
  if (cacheDir) {
    env.cacheDir = cacheDir
  }
  const bundledDir = process.env.VERSAI_BUNDLED_RETRIEVAL_DIR?.trim()
  if (bundledDir && existsSync(bundledDir)) {
    env.localModelPath = bundledDir
    env.allowLocalModels = true
  }
}

/**
 * Dynamic import of the optional Transformers.js runtime.
 * Keep this in one module so ASR and embeddings share the same load failure
 * and environment configuration.
 */
export async function importHuggingfaceTransformers(): Promise<
  typeof import('@huggingface/transformers')
> {
  const transformers = await import('@huggingface/transformers')
  const moduleWithEnv = transformers as unknown as { env?: TransformersEnvLike }
  configureTransformersEnv(moduleWithEnv.env)
  return transformers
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
