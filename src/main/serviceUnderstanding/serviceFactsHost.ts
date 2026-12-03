import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistFacts,
  regenerateFacts,
  type BuildFactsOptions
} from '../../db/repositories/serviceFactsRepository'
import type { BuildFactsResult, FactParseReference } from '../../shared/serviceUnderstanding/facts'
import { getAppSettings } from '../store'
import {
  parseEmbeddedScriptureReferences,
  parseScriptureReferenceQuery
} from '../referenceParserService'

/** Hard-disabled: VRS-227 liveProvisional gate is BLOCKED; never enable from synthetic evidence. */
export const liveProvisionalEnabled = false as const

let buildChain: Promise<void> = Promise.resolve()
const controllersByRun = new Map<string, AbortController>()

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

const parseReference: FactParseReference = (text) => {
  const result = parseScriptureReferenceQuery(text, 'en', 'auto')
  if (result.ok) {
    return {
      ok: true,
      value: {
        canonicalIds: result.value.canonicalIds,
        bookId: result.value.bookId,
        label: text.trim()
      }
    }
  }
  const embedded = parseEmbeddedScriptureReferences(text, 'en')
  if (embedded.length > 0) {
    const first = embedded[0]!
    return {
      ok: true,
      value: {
        canonicalIds: first.canonicalIds,
        bookId: first.bookId,
        label: text.trim()
      }
    }
  }
  return result
}

function buildOptions(signal?: AbortSignal): BuildFactsOptions {
  return {
    recordAnalysisRun: retentionAllowsAnalysisRun(),
    signal,
    parseReference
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
 * Post-service advisory fact extraction. Schedule after topic detection flush.
 * Never blocks callers; errors are swallowed. Never creates external tasks/messages.
 * Live provisional path is disabled.
 */
export function scheduleFactExtractionForRun(serviceRunId: string): void {
  if (liveProvisionalEnabled) {
    // Intentionally unreachable while VRS-227 forces liveProvisional BLOCKED.
    return
  }

  const controller = beginRunController(serviceRunId)

  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistFacts(serviceRunId, buildOptions(controller.signal))
      } catch {
        // Fact extraction must never block endRun or Live.
      } finally {
        clearRunController(serviceRunId, controller)
      }
    })
    .catch(() => undefined)
}

/**
 * Operator regenerate — same parseReference + AbortController as post-service build.
 */
export async function regenerateFactsForRun(serviceRunId: string): Promise<BuildFactsResult> {
  const controller = beginRunController(serviceRunId)
  try {
    return await regenerateFacts(serviceRunId, buildOptions(controller.signal))
  } finally {
    clearRunController(serviceRunId, controller)
  }
}

/** Cancel in-flight fact build/regenerate for a run (operator IPC). */
export function cancelFactExtractionForRun(serviceRunId: string): boolean {
  const controller = controllersByRun.get(serviceRunId)
  if (!controller) return false
  controller.abort()
  controllersByRun.delete(serviceRunId)
  return true
}

/** Await in-flight fact work (tests). */
export async function flushFactExtractions(): Promise<void> {
  await buildChain
}

export function resetFactExtractionChainForTests(): void {
  for (const controller of controllersByRun.values()) {
    controller.abort()
  }
  controllersByRun.clear()
  buildChain = Promise.resolve()
}
