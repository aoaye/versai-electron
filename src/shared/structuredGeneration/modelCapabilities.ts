import decisionManifest from './manifests/decision-manifest.v1.json'
import type { StructuredGenerationModelSnapshot } from './ipcTypes'
import type { StructuredTaskId } from './types'

const APPROVED_TASKS_BY_MODEL: Record<string, readonly StructuredTaskId[]> = {
  [decisionManifest.minimumTier.modelId]: decisionManifest.minimumTier
    .approvedTasks as StructuredTaskId[],
  [decisionManifest.balancedTier.modelId]: decisionManifest.balancedTier
    .approvedTasks as StructuredTaskId[]
}

export function isSlmRuntimeInstalledAndActive(
  snapshot: StructuredGenerationModelSnapshot | null
): boolean {
  if (!snapshot?.activeModelId) return false
  const active = snapshot.models.find((m) => m.modelId === snapshot.activeModelId)
  return Boolean(active && active.installed && active.runtime === 'llama-cpp-gguf')
}

export function isSongAuthoringTaskEnabled(
  snapshot: StructuredGenerationModelSnapshot | null,
  taskId: StructuredTaskId
): boolean {
  if (!isSlmRuntimeInstalledAndActive(snapshot)) return false
  const activeId = snapshot?.activeModelId
  if (!activeId) return false
  const approved = APPROVED_TASKS_BY_MODEL[activeId]
  return Boolean(approved && approved.includes(taskId))
}
