import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistNotes,
  regenerateSection,
  type BuildNotesOptions
} from '../../db/repositories/serviceNotesRepository'
import type { BuildNotesResult } from '../../shared/serviceUnderstanding/notes'
import { getAppSettings } from '../store'

/** Hard-disabled: VRS-227 liveProvisional gate is BLOCKED; never enable from synthetic evidence. */
export const liveProvisionalEnabled = false as const

let buildChain: Promise<void> = Promise.resolve()
const controllersByRun = new Map<string, AbortController>()

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

function buildOptions(signal?: AbortSignal): BuildNotesOptions {
  return {
    recordAnalysisRun: retentionAllowsAnalysisRun(),
    signal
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
 * Post-service advisory notes draft. Schedule after fact extraction flush.
 * Never blocks callers; errors are swallowed. Never publish/email/upload or control Live.
 */
export function scheduleNotesForRun(serviceRunId: string): void {
  if (liveProvisionalEnabled) {
    return
  }

  const controller = beginRunController(serviceRunId)

  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistNotes(serviceRunId, buildOptions(controller.signal))
      } catch {
        // Notes must never block endRun or Live.
      } finally {
        clearRunController(serviceRunId, controller)
      }
    })
    .catch(() => undefined)
}

export async function regenerateNotesSectionForRun(
  serviceRunId: string,
  sectionIds: string[]
): Promise<BuildNotesResult> {
  const controller = beginRunController(serviceRunId)
  try {
    return await regenerateSection(serviceRunId, sectionIds, buildOptions(controller.signal))
  } finally {
    clearRunController(serviceRunId, controller)
  }
}

export function cancelNotesForRun(serviceRunId: string): boolean {
  const controller = controllersByRun.get(serviceRunId)
  if (!controller) return false
  controller.abort()
  controllersByRun.delete(serviceRunId)
  return true
}

export async function flushNotes(): Promise<void> {
  await buildChain
}

export function resetNotesChainForTests(): void {
  for (const controller of controllersByRun.values()) {
    controller.abort()
  }
  controllersByRun.clear()
  buildChain = Promise.resolve()
}
