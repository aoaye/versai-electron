import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  configureTransformersEnv,
  type TransformersEnvLike
} from '../../../src/main/ml/huggingfaceTransformers'

describe('configureTransformersEnv', () => {
  const originalCacheDir = process.env.VERSAI_TRANSFORMERS_CACHE_DIR
  const originalBundledDir = process.env.VERSAI_BUNDLED_RETRIEVAL_DIR
  let tempDir: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'versai-hf-env-'))
    delete process.env.VERSAI_TRANSFORMERS_CACHE_DIR
    delete process.env.VERSAI_BUNDLED_RETRIEVAL_DIR
  })

  afterEach(() => {
    if (originalCacheDir === undefined) delete process.env.VERSAI_TRANSFORMERS_CACHE_DIR
    else process.env.VERSAI_TRANSFORMERS_CACHE_DIR = originalCacheDir
    if (originalBundledDir === undefined) delete process.env.VERSAI_BUNDLED_RETRIEVAL_DIR
    else process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = originalBundledDir
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('sets cacheDir and localModelPath when env vars point to valid paths', () => {
    process.env.VERSAI_TRANSFORMERS_CACHE_DIR = join(tempDir, 'cache')
    process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = tempDir

    const env: TransformersEnvLike = {}
    configureTransformersEnv(env)

    expect(env.cacheDir).toBe(join(tempDir, 'cache'))
    expect(env.localModelPath).toBe(tempDir)
    expect(env.allowLocalModels).toBe(true)
  })

  it('does not set localModelPath when bundled dir does not exist on disk', () => {
    process.env.VERSAI_TRANSFORMERS_CACHE_DIR = join(tempDir, 'cache')
    process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = join(tempDir, 'missing')

    const env: TransformersEnvLike = {}
    configureTransformersEnv(env)

    expect(env.cacheDir).toBe(join(tempDir, 'cache'))
    expect(env.localModelPath).toBeUndefined()
    expect(env.allowLocalModels).toBeUndefined()
  })
})
