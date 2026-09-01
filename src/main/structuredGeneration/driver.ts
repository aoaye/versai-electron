import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { StructuredGenerationModelSnapshot } from '../../shared/structuredGeneration/ipcTypes'
import type {
  InferencePriority,
  StructuredGenerationResult,
  StructuredTaskId
} from '../../shared/structuredGeneration/types'
import type { StructuredGenerationInstallProgressEvent } from './modelManager'
import { LocalStructuredGenerationEngineImpl } from './engine'
import { StructuredGenerationModelManager } from './modelManager'

let managerPromise: Promise<StructuredGenerationModelManager> | null = null
let engine: LocalStructuredGenerationEngineImpl | null = null

function structuredGenerationRoot(): string {
  return join(app.getPath('userData'), 'structured-generation')
}

function broadcastProgress(event: StructuredGenerationInstallProgressEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('structuredGeneration:install-progress', event)
  }
}

export async function getStructuredGenerationModelManager(): Promise<StructuredGenerationModelManager> {
  if (!managerPromise) {
    managerPromise = StructuredGenerationModelManager.create({
      rootDir: structuredGenerationRoot(),
      onProgress: broadcastProgress
    })
  }
  return managerPromise
}

export async function getStructuredGenerationEngine(): Promise<LocalStructuredGenerationEngineImpl> {
  if (!engine) {
    const modelManager = await getStructuredGenerationModelManager()
    engine = new LocalStructuredGenerationEngineImpl({ modelManager })
  }
  return engine
}

export async function listStructuredGenerationModels(): Promise<StructuredGenerationModelSnapshot> {
  const manager = await getStructuredGenerationModelManager()
  return manager.list()
}

export async function installStructuredGenerationModel(
  modelId: string
): Promise<StructuredGenerationModelSnapshot> {
  const manager = await getStructuredGenerationModelManager()
  await manager.install(modelId)
  return manager.list()
}

export async function activateStructuredGenerationModel(
  modelId: string
): Promise<StructuredGenerationModelSnapshot> {
  const manager = await getStructuredGenerationModelManager()
  await manager.activate(modelId)
  if (engine) {
    await engine.getHost().unload()
  }
  return manager.list()
}

export async function runStructuredGenerationTask(
  taskId: StructuredTaskId,
  input: unknown,
  priority: InferencePriority = 'interactive'
): Promise<StructuredGenerationResult<unknown>> {
  const activeEngine = await getStructuredGenerationEngine()
  return activeEngine.run(taskId, input, { priority })
}

export function cancelStructuredGenerationRun(runId: string): boolean {
  return engine?.cancel(runId) ?? false
}

export function preemptStructuredGenerationAuthoring(reason: string): void {
  engine?.getGovernor().preemptAuthoring(reason)
}

export function setStructuredGenerationServiceRunActive(active: boolean): void {
  engine?.getGovernor().setServiceRunActive(active)
}

export function resetStructuredGenerationForTests(): void {
  managerPromise = null
  engine = null
}

export function bindStructuredGenerationEngineForTests(
  instance: LocalStructuredGenerationEngineImpl
): void {
  engine = instance
}
