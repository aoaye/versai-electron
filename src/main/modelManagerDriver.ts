import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { ModelTier } from '../shared/retrieval/types'
import { defaultArtifactsDir, IndexService } from './retrieval/indexActivation'
import { ensureIndexForModel } from './retrieval/indexBuildDriver'
import {
  DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID,
  ensureBundledArtifactInstalled,
  resolveBundledRetrievalDir
} from './retrieval/bundledArtifacts'
import { getManifestByTier } from './retrieval/modelManifest'
import {
  ModelManager,
  type ModelInstallProgressEvent,
  type ModelManagerSnapshot
} from './retrieval/modelManager'
import { getAppSettings, updateAppSettings } from './store'

let managerPromise: Promise<ModelManager> | null = null
let indexService: IndexService | null = null
let autoActivationCount = 0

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
        desiredTier: getAppSettings().desiredEmbeddingTier ?? 'balanced'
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

export async function getRetrievalModelStatus(): Promise<
  ModelManagerSnapshot & { activeSemanticCorpusId: string | null; autoActivating: boolean }
> {
  const snapshot = await listRetrievalModels()
  const record = (await getIndexService()).getActiveRecord()
  const activeSemanticCorpusId =
    record && record.indexKey.modelId === snapshot.activeModelId ? record.indexKey.pivotId : null
  return { ...snapshot, activeSemanticCorpusId, autoActivating: autoActivationCount > 0 }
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
  const bundledDir = resolveBundledRetrievalDir(app.getAppPath())

  let effectiveModelId = modelId
  if (
    !manager.list().models.find((entry) => entry.manifest.id === effectiveModelId)?.modelInstalled
  ) {
    const installedBundled = await ensureBundledArtifactInstalled(
      effectiveModelId,
      manager,
      bundledDir
    )
    if (!installedBundled && effectiveModelId !== DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID) {
      const fallbackBundled = await ensureBundledArtifactInstalled(
        DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID,
        manager,
        bundledDir
      )
      if (fallbackBundled) {
        effectiveModelId = DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID
      }
    }
    if (
      !manager.list().models.find((entry) => entry.manifest.id === effectiveModelId)?.modelInstalled
    ) {
      await manager.install(effectiveModelId)
    }
  }

  await ensureIndexForModel({
    modelId: effectiveModelId,
    modelManager: manager,
    indexService: service,
    loadEngineForIndexing: async () => {
      await manager.loadEngineForIndexing(effectiveModelId)
    }
  })

  await manager.setIndexReady(effectiveModelId, true)
  await manager.activate(effectiveModelId)
  updateAppSettings({ desiredEmbeddingTier: manager.list().desiredTier })
  return manager.list()
}

export async function setDesiredEmbeddingTier(tier: ModelTier): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  await manager.setDesiredTierAndPersist(tier)
  updateAppSettings({ desiredEmbeddingTier: tier })
  return manager.list()
}

export async function removeRetrievalModel(modelId: string): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
  const service = await getIndexService()
  const wasActive = manager.list().activeModelId === modelId
  const snapshot = await manager.remove(modelId, DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID)
  await service.deleteModel(modelId)
  if (wasActive) {
    updateAppSettings({ desiredEmbeddingTier: 'balanced' })
    const restored = await autoActivateBundledRetrievalModel()
    if (!restored) {
      service.unload()
    }
    return manager.list()
  }
  return snapshot
}

/**
 * Auto-activate the bundled retrieval model on startup when no vector index is
 * active yet and a precomputed artifact is present on disk. Never triggers
 * network downloads or fails startup if the bundled artifact is absent.
 */
export async function autoActivateBundledRetrievalModel(): Promise<boolean> {
  autoActivationCount += 1
  let succeeded = false
  let targetModelId = DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID
  try {
    const service = await getIndexService()
    const manager = await getModelManager()
    if (service.getActive() && manager.list().activeModelId) {
      succeeded = true
      return true
    }
    let modelId =
      getManifestByTier(manager.list().desiredTier)?.id ?? DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID
    const bundledDir = resolveBundledRetrievalDir(app.getAppPath())
    let available = await ensureBundledArtifactInstalled(modelId, manager, bundledDir)
    if (!available && modelId !== DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID) {
      modelId = DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID
      available = await ensureBundledArtifactInstalled(modelId, manager, bundledDir)
    }
    targetModelId = modelId
    if (!available) {
      return false
    }
    await activateRetrievalModel(modelId)
    succeeded = true
    return true
  } finally {
    autoActivationCount = Math.max(0, autoActivationCount - 1)
    if (!succeeded && autoActivationCount === 0) {
      broadcastProgress({
        modelId: targetModelId,
        phase: 'failed',
        progress: 0,
        error: 'Bundled retrieval model could not be activated automatically.'
      })
    }
  }
}

/** Test-only reset. */
export function resetModelManagerForTests(): void {
  managerPromise = null
  indexService = null
  autoActivationCount = 0
}
