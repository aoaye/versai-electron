import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { ModelTier } from '../shared/retrieval/types'
import {
  ModelManager,
  type ModelInstallProgressEvent,
  type ModelManagerSnapshot
} from './retrieval/modelManager'
import { getAppSettings, updateAppSettings } from './store'

let managerPromise: Promise<ModelManager> | null = null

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
      // VRS-128 will set indexReady and may disable engine-only activate for search.
      allowEngineOnlyActivate: true,
      initialState: {
        desiredTier: getAppSettings().desiredEmbeddingTier ?? 'fast'
      }
    })
  }
  return managerPromise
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

export async function activateRetrievalModel(modelId: string): Promise<ModelManagerSnapshot> {
  const manager = await getModelManager()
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
}
