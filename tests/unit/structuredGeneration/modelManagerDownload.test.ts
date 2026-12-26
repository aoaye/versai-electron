import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
import {
  CLEANUP_MODEL_ID,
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

  it('approves only the pinned Spokenly model for transcript cleanup', () => {
    const models = STRUCTURED_GENERATION_MODEL_MANIFESTS.filter((model) =>
      model.approvedTasks.includes('transcript-display-polish')
    )
    expect(models).toEqual([
      expect.objectContaining({
        id: 'spokenly-cleanup-1',
        approvedTasks: ['transcript-display-polish'],
        licence: 'Apache-2.0',
        quantization: 'Q8_0',
        packageBytes: 639442784,
        packageSha256: '66509e0fe1578d2ac4b0773c79a6c83e8d6f218618dfe11e4532beacd999b6e8',
        downloadUrl:
          'https://huggingface.co/spokenly/cleanup-1-gguf/resolve/79936c95e5c0ea9162ae7a435e64cb3127020e36/cleanup-1-q8_0.gguf?download=true'
      })
    ])
  })

  it('keeps cleanup install-only, rejects changed bytes and repairs only on request', async () => {
    const payload = Buffer.from('GGUF-sample')
    const corrupt = Buffer.from('GGUF-broken')
    const manifest = {
      ...getStructuredGenerationModelManifest(CLEANUP_MODEL_ID)!,
      packageBytes: payload.length,
      packageSha256: createHash('sha256').update(payload).digest('hex')
    }
    const download = jest.fn(async (_url: string, dest: string) => writeFile(dest, payload))
    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir,
      manifests: [manifest],
      download
    })
    const before = manager.getActiveRuntime()
    await expect(manager.activate(CLEANUP_MODEL_ID)).rejects.toThrow('install-only')
    await expect(manager.verifiedCleanupPath()).rejects.toMatchObject({
      code: 'MODEL_NOT_INSTALLED'
    })
    expect(download).not.toHaveBeenCalled()
    download.mockImplementationOnce(async (_url, dest) => writeFile(dest, corrupt))
    await expect(manager.install(CLEANUP_MODEL_ID)).rejects.toThrow('unexpected model file')
    const installed = await manager.install(CLEANUP_MODEL_ID)
    expect(installed.models).toContainEqual(
      expect.objectContaining({
        modelId: CLEANUP_MODEL_ID,
        installed: true,
        isActive: false
      })
    )
    const path = await manager.verifiedCleanupPath()
    expect(path).toBe(join(slmDir, CLEANUP_MODEL_ID, manifest.filename!))
    await writeFile(path, corrupt)
    await expect(manager.verifiedCleanupPath()).rejects.toMatchObject({
      code: 'MODEL_NOT_INSTALLED'
    })
    expect(download).toHaveBeenCalledTimes(2)
    await manager.install(CLEANUP_MODEL_ID)
    await expect(manager.verifiedCleanupPath()).resolves.toBe(path)
    await expect(manager.activate(CLEANUP_MODEL_ID)).rejects.toThrow('install-only')
    expect(manager.getActiveRuntime()).toBe(before)
    await writeFile(
      join(rootDir, 'state.json'),
      JSON.stringify({
        activeModelId: CLEANUP_MODEL_ID,
        installedModelIds: [CLEANUP_MODEL_ID]
      })
    )
    const restarted = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir
    })
    expect(restarted.getActiveModelId()).toBe('deterministic-parser')
  })

  it('downloads SHA-256-verified GGUF artifact into slmModelsDir and defers GGUF load to utility host', async () => {
    const payload = Buffer.from('GGUF\x03\x00\x00\x00test-weights')
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const baseManifest = getStructuredGenerationModelManifest('granite-4.0-h-1b')!
    const manifests = STRUCTURED_GENERATION_MODEL_MANIFESTS.map((m) =>
      m.id === 'granite-4.0-h-1b'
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

    await manager.install('granite-4.0-h-1b')
    const expectedPath = join(slmDir, 'granite-4.0-h-1b', 'granite-4.0-h-1b-Q4_K_M.gguf')
    expect(existsSync(expectedPath)).toBe(true)

    const snapshot = await manager.activate('granite-4.0-h-1b')
    expect(snapshot.activeModelId).toBe('granite-4.0-h-1b')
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

    await expect(manager.install('granite-4.0-h-1b')).rejects.toThrow(
      'Downloaded file is not a valid GGUF model artifact'
    )
    const destPath = join(slmDir, 'granite-4.0-h-1b', 'granite-4.0-h-1b-Q4_K_M.gguf')
    expect(existsSync(destPath)).toBe(false)
    expect(existsSync(`${destPath}.tmp`)).toBe(false)
    expect(events).toContain('granite-4.0-h-1b:error')
    expect(manager.list().models.find((m) => m.modelId === 'granite-4.0-h-1b')?.installed).toBe(
      false
    )
  })
})
