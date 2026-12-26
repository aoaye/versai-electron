import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let mockUserDataDir = ''
jest.mock('electron', () => ({
  app: { getPath: () => mockUserDataDir },
  BrowserWindow: { getAllWindows: () => [] }
}))

import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
import {
  getStructuredGenerationModelManifest,
  STRUCTURED_GENERATION_MODEL_MANIFESTS
} from '../../../src/main/structuredGeneration/modelManifest'
import { DeterministicStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/deterministicRuntime'
import { asrPackDirectory, removeAsrPack } from '../../../src/main/transcription/packInstaller'
import { beginCleanup, finishCleanup } from '../../../src/main/structuredGeneration/cleanupJob'
import {
  bindStructuredGenerationEngineForTests,
  removeStructuredGenerationModel,
  resetStructuredGenerationForTests
} from '../../../src/main/structuredGeneration/driver'
import type { LocalStructuredGenerationEngineImpl } from '../../../src/main/structuredGeneration/engine'

describe('VRS-465 safe model removal & disk reclamation', () => {
  let rootDir: string
  let slmDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'vrs465-root-'))
    slmDir = await mkdtemp(join(tmpdir(), 'vrs465-slm-'))
    mockUserDataDir = rootDir
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
    await rm(slmDir, { recursive: true, force: true })
  })

  it('removes active SLM cleanly, deletes GGUF file, and falls back to deterministic-parser', async () => {
    const payload = Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(64, 0x11)])
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const baseManifest = getStructuredGenerationModelManifest('granite-4.0-h-1b')!
    const manifests = STRUCTURED_GENERATION_MODEL_MANIFESTS.map((m) =>
      m.id === 'granite-4.0-h-1b'
        ? { ...baseManifest, packageBytes: payload.byteLength, packageSha256: sha256 }
        : m
    )

    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      slmModelsDir: slmDir,
      manifests,
      download: async (_url, destPath) => {
        await writeFile(destPath, payload)
      },
      createRuntime: () => new DeterministicStructuredGenerationRuntime()
    })

    await manager.install('granite-4.0-h-1b')
    await manager.activate('granite-4.0-h-1b')
    const weightPath = join(slmDir, 'granite-4.0-h-1b', 'granite-4.0-h-1b-Q4_K_M.gguf')
    expect(existsSync(weightPath)).toBe(true)

    // In-use guard blocks removal.
    await expect(manager.remove('granite-4.0-h-1b', { isInUse: () => true })).rejects.toThrow(
      /actively in use/i
    )
    expect(existsSync(weightPath)).toBe(true)

    // Built-in deterministic-parser cannot be removed.
    await expect(manager.remove('deterministic-parser')).rejects.toThrow(/cannot be removed/i)

    // Safe removal deletes file and falls back to deterministic-parser.
    const after = await manager.remove('granite-4.0-h-1b', { isInUse: () => false })
    expect(existsSync(weightPath)).toBe(false)
    expect(after.activeModelId).toBe('deterministic-parser')
    expect(after.models.find((m) => m.modelId === 'granite-4.0-h-1b')?.installed).toBe(false)
  })

  it('removeAsrPack deletes pack directory idempotently', async () => {
    const dir = asrPackDirectory(rootDir, 'nemotron-en')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'model.onnx'), 'dummy')
    expect(existsSync(dir)).toBe(true)

    await removeAsrPack(rootDir, 'nemotron-en')
    expect(existsSync(dir)).toBe(false)
    // Idempotent second removal does not throw.
    await expect(removeAsrPack(rootDir, 'nemotron-en')).resolves.toBeUndefined()
  })

  it('driver removeStructuredGenerationModel guards active cleanup jobs and unloads active host', async () => {
    resetStructuredGenerationForTests()
    const controller = beginCleanup('session-1')
    try {
      await expect(removeStructuredGenerationModel('spokenly-cleanup-1')).rejects.toThrow(
        /running/i
      )
    } finally {
      finishCleanup(controller)
    }

    // Install & activate granite-4.0-h-1b via the driver's userData rootDir.
    const payload = Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(64, 0x22)])
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const baseManifest = getStructuredGenerationModelManifest('granite-4.0-h-1b')!
    const manifests = STRUCTURED_GENERATION_MODEL_MANIFESTS.map((m) =>
      m.id === 'granite-4.0-h-1b'
        ? { ...baseManifest, packageBytes: payload.byteLength, packageSha256: sha256 }
        : m
    )
    const manager = await StructuredGenerationModelManager.create({
      rootDir: join(rootDir, 'structured-generation'),
      slmModelsDir: join(rootDir, 'models', 'slm'),
      manifests,
      download: async (_url, destPath) => {
        await writeFile(destPath, payload)
      },
      createRuntime: () => new DeterministicStructuredGenerationRuntime()
    })
    await manager.install('granite-4.0-h-1b')
    await manager.activate('granite-4.0-h-1b')

    resetStructuredGenerationForTests()
    const unload = jest.fn().mockResolvedValue(undefined)
    let activeRunId: string | null = 'run-1'
    bindStructuredGenerationEngineForTests({
      getStatus: () => ({ activeRunId }),
      getHost: () => ({ unload })
    } as unknown as LocalStructuredGenerationEngineImpl)
    try {
      await expect(removeStructuredGenerationModel('granite-4.0-h-1b')).rejects.toThrow(/running/i)
      expect(unload).not.toHaveBeenCalled()

      activeRunId = null
      const snapshot = await removeStructuredGenerationModel('granite-4.0-h-1b')
      expect(unload).toHaveBeenCalledTimes(1)
      expect(snapshot.activeModelId).toBe('deterministic-parser')
    } finally {
      resetStructuredGenerationForTests()
    }
  })
})
