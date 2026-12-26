import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ModelManager,
  type ModelInstallProgressEvent
} from '../../../src/main/retrieval/modelManager'

describe('VRS-474 ModelManager.activate event emission', () => {
  let rootDir: string

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'versai-mm-activate-'))
  })

  afterEach(() => {
    rmSync(rootDir, { recursive: true, force: true })
  })

  it('emits phase active only when indexReady is true and suppresses it during loadEngineForIndexing', async () => {
    const events: ModelInstallProgressEvent[] = []
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: false,
      onProgress: (event) => events.push(event),
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async () => [],
        dispose: async () => undefined
      })
    })

    const modelId = 'balanced-arctic-embed-s'
    await manager.install(modelId)
    events.length = 0

    // Engine-only load before index is ready must NOT emit phase 'active'.
    await manager.loadEngineForIndexing(modelId)
    expect(events.some((evt) => evt.phase === 'active')).toBe(false)

    // Real activation once indexReady is true MUST emit phase 'active' with progress 1.
    await manager.setIndexReady(modelId, true)
    await manager.activate(modelId)
    expect(events).toContainEqual(
      expect.objectContaining({
        modelId,
        phase: 'active',
        progress: 1
      })
    )
  })
})
