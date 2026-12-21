import {
  parseTranscriptRetentionMode,
  type TranscriptRetentionMode
} from '../../shared/serviceTranscript'
import { getAppSettings } from '../store'

const perRunRetentionOverrides = new Map<string, TranscriptRetentionMode>()

/** Record an explicit per-session transcript retention choice from the Start Service dialog (VRS-422). */
export function setSessionTranscriptRetentionOverride(
  runId: string,
  mode: TranscriptRetentionMode
): void {
  perRunRetentionOverrides.set(runId, mode)
}

/** Return the effective transcript retention mode for a service run without mutating global settings. */
export function getEffectiveTranscriptRetentionMode(
  runId?: string | null
): TranscriptRetentionMode {
  if (runId) {
    const override = perRunRetentionOverrides.get(runId)
    if (override) return override
  }
  return parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
}

/** Clear a finished run's in-memory override. */
export function clearSessionTranscriptRetentionOverride(runId: string): void {
  perRunRetentionOverrides.delete(runId)
}

/** Test helper: clear all in-memory overrides. */
export function resetSessionTranscriptRetentionOverridesForTests(): void {
  perRunRetentionOverrides.clear()
}
