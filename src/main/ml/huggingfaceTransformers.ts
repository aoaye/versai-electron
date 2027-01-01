import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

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
  const explicitDir = process.env.VERSAI_BUNDLED_RETRIEVAL_DIR?.trim()
  if (explicitDir) {
    if (existsSync(explicitDir)) {
      env.localModelPath = explicitDir
      env.allowLocalModels = true
    }
    return
  }
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  const fallbackCandidates = [
    resourcesPath ? join(resourcesPath, 'models', 'retrieval') : undefined,
    join(process.cwd(), 'resources', 'models', 'retrieval')
  ].filter((dir): dir is string => Boolean(dir))
  for (const bundledDir of fallbackCandidates) {
    if (existsSync(bundledDir)) {
      env.localModelPath = bundledDir
      env.allowLocalModels = true
      break
    }
  }
}

/**
 * Dynamic import of the optional Transformers.js runtime.
 * Keep this in one module so ASR and embeddings share the same load failure
 * and environment configuration.
 */
export async function importHuggingfaceTransformers(
  device: string
): Promise<typeof import('@huggingface/transformers')> {
  // Transformers.js 3.8 caches the first ONNX session promise, including a
  // rejection. Its separately built CommonJS entry has its own cache, allowing
  // a CPU session to start after a GPU initialization failure in the ESM entry.
  const transformers: typeof import('@huggingface/transformers') =
    device === 'cpu'
      ? // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('@huggingface/transformers')
      : await import('@huggingface/transformers')
  const moduleWithEnv = transformers as unknown as { env?: TransformersEnvLike }
  configureTransformersEnv(moduleWithEnv.env)
  return transformers
}

/**
 * Delete a model's downloaded files from the userData Transformers cache so the next load
 * re-downloads them. Returns true when a cache directory was removed. Never touches bundled
 * (read-only) model directories.
 */
export function purgeTransformersModelCache(modelId: string): boolean {
  const cacheDir = process.env.VERSAI_TRANSFORMERS_CACHE_DIR?.trim()
  if (!cacheDir || !modelId.trim()) return false
  const target = join(cacheDir, ...modelId.split('/').filter(Boolean))
  if (!target.startsWith(cacheDir) || !existsSync(target)) return false
  rmSync(target, { recursive: true, force: true })
  return true
}

/** True for ONNX/protobuf load failures that indicate a truncated or corrupt cached file. */
export function isCorruptModelLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /Load model from .* failed|system error number|Protobuf parsing failed|invalid data|Unexpected end/i.test(
    message
  )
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
