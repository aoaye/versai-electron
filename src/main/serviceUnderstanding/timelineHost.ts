import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  buildAndPersistTimeline,
  type BuildTimelineOptions
} from '../../db/repositories/serviceTimelineRepository'
import { getAppSettings } from '../store'

let buildChain: Promise<void> = Promise.resolve()

function retentionAllowsAnalysisRun(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

function buildOptions(): BuildTimelineOptions {
  return { recordAnalysisRun: retentionAllowsAnalysisRun() }
}

/**
 * Post-service advisory timeline build. Never blocks callers; errors are swallowed.
 */
export function scheduleTimelineBuildForRun(serviceRunId: string): void {
  buildChain = buildChain
    .then(async () => {
      try {
        await buildAndPersistTimeline(serviceRunId, buildOptions())
      } catch {
        // Timeline build must never block endRun or Live.
      }
    })
    .catch(() => undefined)
}

/** Await in-flight build work (tests). */
export async function flushTimelineBuilds(): Promise<void> {
  await buildChain
}

export function resetTimelineBuildChainForTests(): void {
  buildChain = Promise.resolve()
}
