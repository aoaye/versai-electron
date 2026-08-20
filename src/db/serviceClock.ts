/**
 * App-owned monotonic service clock for an ACTIVE VRS-161 run (VRS-174).
 *
 * Origin is `performance.now()` at run start — immune to OS wall-clock jumps.
 * `runStartedAtWallMs` is retained for display / archival only.
 * INTERRUPTED runs clear the clock; do not continue across process restart.
 */

import {
  assertServiceTimeMs,
  assertServiceTimeUs,
  serviceTimeMsFromUs,
  type ServiceClockSnapshot,
  type ServiceTimeMs,
  type ServiceTimeUs
} from '../shared/serviceClockMapping'

type PerfNow = () => number

let perfNow: PerfNow = () => performance.now()
let performanceOrigin: number | null = null
let runStartedAtWallMs: number | null = null
let activeRunId: string | null = null

/** Test seam: inject a fake performance.now (pass null to restore). */
export function setServiceClockPerfNow(fn: PerfNow | null): void {
  perfNow = fn ?? (() => performance.now())
}

export type { ServiceClockSnapshot }

/**
 * Begin the monotonic clock for an ACTIVE service run.
 * Captures `performance.now()` immediately; wall ms is display-only.
 */
export function startServiceClock(runId: string, wallStartedAtMs: number = Date.now()): void {
  performanceOrigin = perfNow()
  runStartedAtWallMs = wallStartedAtMs
  activeRunId = runId
}

/**
 * @deprecated Prefer {@link startServiceClock}. Kept for callers that only
 * have a wall timestamp; still captures a fresh performance.now() origin.
 */
export function setServiceClockStartedAt(startedAtMs: number): void {
  startServiceClock(activeRunId ?? 'legacy', startedAtMs)
}

export function clearServiceClock(): void {
  performanceOrigin = null
  runStartedAtWallMs = null
  activeRunId = null
}

/** Wall started-at for display; null when no ACTIVE clock owner. */
export function getServiceClockStartedAt(): number | null {
  return runStartedAtWallMs
}

export function getActiveServiceRunId(): string | null {
  return activeRunId
}

/** Returns service-relative µs from performance.now delta, or null if inactive. */
export function nowServiceUs(): ServiceTimeUs | null {
  if (performanceOrigin === null) return null
  const deltaMs = perfNow() - performanceOrigin
  const us = Math.max(0, Math.floor(deltaMs * 1000))
  return assertServiceTimeUs(us)
}

/** Floor projection of {@link nowServiceUs} to milliseconds. */
export function nowServiceMs(): ServiceTimeMs | null {
  const us = nowServiceUs()
  if (us === null) return null
  return serviceTimeMsFromUs(us)
}

/**
 * Returns service-relative ms for event stamping, or null when inactive.
 * Ignores any wall `nowMs` argument — retained for call-site compatibility.
 */
export function getServiceClockStartMs(nowMs?: number): ServiceTimeMs | null {
  void nowMs
  return nowServiceMs()
}

export function getServiceClockSnapshot(): ServiceClockSnapshot {
  const serviceUs = nowServiceUs()
  return {
    active: performanceOrigin !== null,
    runId: activeRunId,
    runStartedAtWallMs,
    serviceUs,
    serviceMs: serviceUs === null ? null : serviceTimeMsFromUs(serviceUs)
  }
}

export function assertActiveServiceMs(): ServiceTimeMs {
  const ms = nowServiceMs()
  if (ms === null) {
    throw new Error('No ACTIVE service clock')
  }
  return assertServiceTimeMs(ms)
}
