import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistTopics,
  type BuildTopicsOptions
} from '../../db/repositories/topicDetectionRepository'
import { getAppSettings } from '../store'

/** Hard-disabled until VRS-227 live resource gate passes. */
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

/**
 * Post-service advisory topic detection. Schedule after plan-actual alignment
 * (or after timeline when alignment fails — still run topics).
 * Never blocks callers; errors are swallowed. Live provisional path is disabled.
 */
export function scheduleTopicDetectionForRun(serviceRunId: string): void {
  if (liveProvisionalEnabled) {
    // Intentionally unreachable until VRS-227 — keeps the invariant explicit.
    return
  }

  const previous = controllersByRun.get(serviceRunId)
  previous?.abort()
  const controller = new AbortController()
  controllersByRun.set(serviceRunId, controller)

  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistTopics(serviceRunId, buildOptions(controller.signal))
      } catch {
        // Topic detection must never block endRun or Live.
      } finally {
        if (controllersByRun.get(serviceRunId) === controller) {
          controllersByRun.delete(serviceRunId)
        }
      }
    })
    .catch(() => undefined)
}

/** Cancel in-flight topic build for a run (operator IPC). */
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
