import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistAlignment,
  type BuildAlignmentOptions
} from '../../db/repositories/planActualAlignmentRepository'
import { getAppSettings } from '../store'

let buildChain: Promise<void> = Promise.resolve()

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

function buildOptions(): BuildAlignmentOptions {
  return { recordAnalysisRun: retentionAllowsAnalysisRun() }
}

/**
 * Post-service advisory plan↔actual alignment. Schedule after timeline build.
 * Never blocks callers; errors are swallowed.
 */
export function schedulePlanActualAlignmentForRun(serviceRunId: string): void {
  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistAlignment(serviceRunId, buildOptions())
      } catch {
        // Alignment must never block endRun or Live.
      }
    })
    .catch(() => undefined)
}

/** Await in-flight alignment work (tests). */
export async function flushPlanActualAlignments(): Promise<void> {
  await buildChain
}

export function resetPlanActualAlignmentChainForTests(): void {
  buildChain = Promise.resolve()
}
