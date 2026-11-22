import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
import {
  getStructuredGenerationModelManifest,
  STRUCTURED_GENERATION_MODEL_MANIFESTS
} from '../../../src/main/structuredGeneration/modelManifest'
import { DeterministicStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/deterministicRuntime'

describe('StructuredGenerationModelManager GGUF download & activation (AI-07)', () => {
  let rootDir: string
  let slmDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-sg-root-'))
    slmDir = await mkdtemp(join(tmpdir(), 'versai-sg-slm-'))
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
    await rm(slmDir, { recursive: true, force: true })
  })

  it('downloads SHA-256-verified GGUF artifact into slmModelsDir and defers GGUF load to utility host', async () => {
    const payload = Buffer.from('GGUF\x03\x00\x00\x00test-weights')
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const baseManifest = getStructuredGenerationModelManifest('qwen3-1.7b')!
    const manifests = STRUCTURED_GENERATION_MODEL_MANIFESTS.map((m) =>
      m.id === 'qwen3-1.7b'
        ? { ...baseManifest, packageBytes: payload.byteLength, packageSha256: sha256 }
        : m
    )

    const seenPaths: Array<string | undefined> = []
    const slmLoadSpy = jest.fn(async () => {})
    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir,
      manifests,
      download: async (_url, destPath, onProgress) => {
        onProgress?.(0.5)
        await writeFile(destPath, payload)
        onProgress?.(1)
      },
      createRuntime: (manifest, opts) => {
        seenPaths.push(opts?.modelPath)
        const rt = new DeterministicStructuredGenerationRuntime()
        if (manifest.runtime === 'llama-cpp-gguf') {
          rt.load = slmLoadSpy
        }
        return rt
      }
    })

    await manager.install('qwen3-1.7b')
    const expectedPath = join(slmDir, 'qwen3-1.7b', 'Qwen3-1.7B-Q4_K_M.gguf')
    expect(existsSync(expectedPath)).toBe(true)

    const snapshot = await manager.activate('qwen3-1.7b')
    expect(snapshot.activeModelId).toBe('qwen3-1.7b')
    expect(seenPaths).toContain(expectedPath)
    expect(slmLoadSpy).not.toHaveBeenCalled()
  })

  it('rejects non-GGUF downloads, cleans temp file, and emits error progress', async () => {
    const events: string[] = []
    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir,
      onProgress: (e) => events.push(`${e.modelId}:${e.phase}`),
      download: async (_url, destPath) => {
        await writeFile(destPath, Buffer.from('NOT_A_GGUF_HTML_ERROR'))
      }
    })

    await expect(manager.install('qwen3-0.6b')).rejects.toThrow(
      'Downloaded file is not a valid GGUF model artifact'
    )
    const destPath = join(slmDir, 'qwen3-0.6b', 'Qwen3-0.6B-Q4_K_M.gguf')
    expect(existsSync(destPath)).toBe(false)
    expect(existsSync(`${destPath}.tmp`)).toBe(false)
    expect(events).toContain('qwen3-0.6b:error')
    expect(manager.list().models.find((m) => m.modelId === 'qwen3-0.6b')?.installed).toBe(false)
  })
})
