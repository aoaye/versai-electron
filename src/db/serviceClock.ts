/**
 * App-owned monotonic service clock for VRS-161.
 * Lives with the repository layer; main/renderer read elapsed via getServiceClockStartMs.
 * INTERRUPTED runs clear the clock — do not continue across restart (VRS-174 owns mappings later).
 */

let runStartedAtMs: number | null = null

export function setServiceClockStartedAt(startedAtMs: number): void {
  runStartedAtMs = startedAtMs
}

export function clearServiceClock(): void {
  runStartedAtMs = null
}

export function getServiceClockStartedAt(): number | null {
  return runStartedAtMs
}

/** Returns service-relative ms, or null when no ACTIVE clock owner is set. */
export function getServiceClockStartMs(nowMs: number = Date.now()): number | null {
  if (runStartedAtMs === null) return null
  return Math.max(0, Math.floor(nowMs - runStartedAtMs))
}
