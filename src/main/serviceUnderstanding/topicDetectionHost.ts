import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistTopics,
  regenerateTopics,
  type BuildTopicsOptions
} from '../../db/repositories/topicDetectionRepository'
import type { BuildTopicsResult } from '../../shared/serviceUnderstanding/topic'
import { getAppSettings } from '../store'

/** Hard-disabled: VRS-227 liveProvisional gate is BLOCKED; never enable from synthetic evidence. */
export const liveProvisionalEnabled = false as const

let buildChain: Promise<void> = Promise.resolve()
const controllersByRun = new Map<string, AbortController>()

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

async function resolveVectorsFromModelManager(
  texts: string[],
  signal?: AbortSignal
): Promise<Array<Float32Array | number[]> | null> {
  try {
    const { getModelManager } = await import('../modelManagerDriver')
    const manager = await getModelManager()
    const result = await manager.embedWithActive(texts, 'passage', { signal })
    return result.vectors
  } catch {
    return null
  }
}

function buildOptions(signal?: AbortSignal): BuildTopicsOptions {
  return {
    recordAnalysisRun: retentionAllowsAnalysisRun(),
    signal,
    resolveVectors: resolveVectorsFromModelManager
  }
}

function beginRunController(serviceRunId: string): AbortController {
  const previous = controllersByRun.get(serviceRunId)
  previous?.abort()
  const controller = new AbortController()
  controllersByRun.set(serviceRunId, controller)
  return controller
}

function clearRunController(serviceRunId: string, controller: AbortController): void {
  if (controllersByRun.get(serviceRunId) === controller) {
    controllersByRun.delete(serviceRunId)
  }
}

/**
 * Post-service advisory topic detection. Schedule after plan-actual alignment
 * (or after timeline when alignment fails — still run topics).
 * Never blocks callers; errors are swallowed. Live provisional path is disabled.
 */
export function scheduleTopicDetectionForRun(serviceRunId: string): void {
  if (liveProvisionalEnabled) {
    // Intentionally unreachable while VRS-227 forces liveProvisional BLOCKED.
    return
  }

  const controller = beginRunController(serviceRunId)

  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistTopics(serviceRunId, buildOptions(controller.signal))
      } catch {
        // Topic detection must never block endRun or Live.
      } finally {
        clearRunController(serviceRunId, controller)
      }
    })
    .catch(() => undefined)
}

/**
 * Operator regenerate — same embedding resolver + AbortController as post-service build
 * so cancel works and results stay consistent with the endRun path.
 */
export async function regenerateTopicsForRun(serviceRunId: string): Promise<BuildTopicsResult> {
  const controller = beginRunController(serviceRunId)
  try {
    return await regenerateTopics(serviceRunId, buildOptions(controller.signal))
  } finally {
    clearRunController(serviceRunId, controller)
  }
}

/** Cancel in-flight topic build/regenerate for a run (operator IPC). */
export function cancelTopicDetectionForRun(serviceRunId: string): boolean {
  const controller = controllersByRun.get(serviceRunId)
  if (!controller) return false
  controller.abort()
  controllersByRun.delete(serviceRunId)
  return true
}

/** Await in-flight topic work (tests). */
export async function flushTopicDetections(): Promise<void> {
  await buildChain
}

export function resetTopicDetectionChainForTests(): void {
  for (const controller of controllersByRun.values()) {
    controller.abort()
  }
  controllersByRun.clear()
  buildChain = Promise.resolve()
}
