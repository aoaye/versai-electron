import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isCorruptModelLoadError,
  purgeTransformersModelCache
} from '../../../src/main/ml/huggingfaceTransformers'

describe('corrupt Transformers cache recovery', () => {
  const original = process.env.VERSAI_TRANSFORMERS_CACHE_DIR
  let cacheDir: string

  beforeEach(() => {
    cacheDir = mkdtempSync(join(tmpdir(), 'versai-hf-cache-'))
    process.env.VERSAI_TRANSFORMERS_CACHE_DIR = cacheDir
  })

  afterEach(() => {
    if (original === undefined) delete process.env.VERSAI_TRANSFORMERS_CACHE_DIR
    else process.env.VERSAI_TRANSFORMERS_CACHE_DIR = original
    rmSync(cacheDir, { recursive: true, force: true })
  })

  it('recognises the Windows "system error number 13" load failure', () => {
    expect(
      isCorruptModelLoadError(
        new Error('Load model from C:\\x\\decoder_model_merged.onnx failed:system error number 13')
      )
    ).toBe(true)
    expect(isCorruptModelLoadError(new Error('network unreachable'))).toBe(false)
  })

  it('purges only the requested model directory from the userData cache', () => {
    const target = join(cacheDir, 'onnx-community', 'moonshine-base-ONNX', 'onnx')
    const other = join(cacheDir, 'Xenova', 'keep-me')
    mkdirSync(target, { recursive: true })
    mkdirSync(other, { recursive: true })
    writeFileSync(join(target, 'decoder_model_merged.onnx'), 'partial')

    expect(purgeTransformersModelCache('onnx-community/moonshine-base-ONNX')).toBe(true)
    expect(existsSync(join(cacheDir, 'onnx-community', 'moonshine-base-ONNX'))).toBe(false)
    expect(existsSync(other)).toBe(true)
    expect(purgeTransformersModelCache('onnx-community/moonshine-base-ONNX')).toBe(false)
  })
})
