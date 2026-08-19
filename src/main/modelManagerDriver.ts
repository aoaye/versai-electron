import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { ModelTier } from '../shared/retrieval/types'
import { defaultArtifactsDir, IndexService } from './retrieval/indexActivation'
import { ensureIndexForModel } from './retrieval/indexBuildDriver'
import {
  ModelManager,
  type ModelInstallProgressEvent,
  type ModelManagerSnapshot
} from './retrieval/modelManager'
import { getAppSettings, updateAppSettings } from './store'

let managerPromise: Promise<ModelManager> | null = null
let indexService: IndexService | null = null

function retrievalRoot(): string {
  return join(app.getPath('userData'), 'retrieval')
}

function broadcastProgress(event: ModelInstallProgressEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('retrieval:model-install-progress', event)
  }
}

export async function getModelManager(): Promise<ModelManager> {
  if (!managerPromise) {
    managerPromise = ModelManager.create({
      rootDir: retrievalRoot(),
      onProgress: broadcastProgress,
      // Search activation requires index readiness (VRS-128).
      allowEngineOnlyActivate: false,
      initialState: {
        desiredTier: getAppSettings().desiredEmbeddingTier ?? 'fast'
      }
    })
  }
  return managerPromise
}

export async function getIndexService(): Promise<IndexService> {
  if (!indexService) {
    const manager = await getModelManager()
    indexService = new IndexService({
      artifactsDir: defaultArtifactsDir(retrievalRoot()),
      setIndexReady: (modelId, ready) => manager.setIndexReady(modelId, ready)
    })
    try {
      await indexService.loadActiveFromDisk()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[retrieval] Failed to reload active vector index: ${message}`)
    }
  }
  return indexService
}

export async function listRetrievalModels(): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  return manager.list()
}

export async function getRetrievalModelStatus(): Promise<ModelManagerSnapshot> {
  return listRetrievalModels()
}

export async function installRetrievalModel(modelId: string): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  await manager.install(modelId)
  return manager.list()
}

/**
 * Ensure the vector index is ready, then activate the embedding engine for search.
 */
export async function activateRetrievalModel(modelId: string): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  const service = await getIndexService()

  if (!manager.list().models.find((entry) => entry.manifest.id === modelId)?.modelInstalled) {
    await manager.install(modelId)
  }

  await ensureIndexForModel({
    modelId,
    modelManager: manager,
    indexService: service,
    loadEngineForIndexing: async () => {
      await manager.loadEngineForIndexing(modelId)
    }
  })

  await manager.setIndexReady(modelId, true)
  await manager.activate(modelId)
  updateAppSettings({ desiredEmbeddingTier: manager.list().desiredTier })
  return manager.list()
}

export async function setDesiredEmbeddingTier(tier: ModelTier): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  await manager.setDesiredTierAndPersist(tier)
  updateAppSettings({ desiredEmbeddingTier: tier })
  return manager.list()
}

/** Test-only reset. */
export function resetModelManagerForTests(): void {
  managerPromise = null
  indexService = null
}
