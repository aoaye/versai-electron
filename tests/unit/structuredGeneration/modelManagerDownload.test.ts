import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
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

  it('downloads GGUF artifact into slmModelsDir and passes modelPath to createRuntime', async () => {
    const seenPaths: Array<string | undefined> = []
    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir,
      download: async (_url, destPath, onProgress) => {
        onProgress?.(0.5)
        await writeFile(destPath, Buffer.from('GGUF\x03\x00\x00\x00test-weights'))
        onProgress?.(1)
      },
      createRuntime: (manifest, opts) => {
        seenPaths.push(opts?.modelPath)
        expect(manifest.id).toBeDefined()
        return new DeterministicStructuredGenerationRuntime()
      }
    })

    await manager.install('qwen3-1.7b')
    const expectedPath = join(slmDir, 'qwen3-1.7b', 'Qwen3-1.7B-Q4_K_M.gguf')
    expect(existsSync(expectedPath)).toBe(true)

    const snapshot = await manager.activate('qwen3-1.7b')
    expect(snapshot.activeModelId).toBe('qwen3-1.7b')
    expect(seenPaths).toContain(expectedPath)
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
