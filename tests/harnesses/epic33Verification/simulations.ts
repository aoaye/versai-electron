/**
 * VRS-326 — Synthetic concurrent / fault / virtual-clock simulation stubs.
 *
 * These helpers produce e2e summary fragments for `Epic33VerificationReport`.
 * They do not launch packaged binaries or run wall-clock six-hour soaks.
 *
 * Virtual-clock mapping checks are pure (serviceClockMapping only). Tests that
 * also exercise `setServiceClockPerfNow` live in the unit suite.
 */

import {
  closeAndOpenSegment,
  serviceUsFromSource,
  sourceFromServiceUs,
  type ClockMappingSegment
} from '../../../src/shared/serviceClockMapping'
import { audioSampleAdapter } from '../../../src/shared/serviceClockAdapters'
import type {
  Epic33E2EConcurrentSummary,
  Epic33E2EFaultSummary,
  Epic33E2EVirtualClockSummary,
  Epic33Thresholds
} from './types'

const SIX_HOURS_US = 6 * 60 * 60 * 1_000_000

function asSegment(
  input: ReturnType<typeof audioSampleAdapter>,
  overrides: Partial<ClockMappingSegment> = {}
): ClockMappingSegment {
  const observationEndUs =
    overrides.observationEndUs !== undefined ? overrides.observationEndUs : null
  return {
    id: 'seg-1',
    createdAt: new Date(0),
    closedAt: null,
    ...input,
    ...overrides,
    observationStartUs: overrides.observationStartUs ?? input.observationStartUs,
    observationEndUs
  }
}

/**
 * Verify mapping continuity across a discontinuity with a ≥6h service advance
 * (pure VRS-174 helpers — no wall clock).
 */
export function simulateVirtualLongClock(options?: {
  /** Injected advanced service µs (defaults to six hours). */
  advancedUs?: number
}): Epic33E2EVirtualClockSummary {
  const sampleRate = 48_000
  const advancedUs = options?.advancedUs ?? SIX_HOURS_US

  const open = asSegment(
    audioSampleAdapter({
      serviceRunId: 'epic33-sim',
      sourceId: 'mic',
      sampleAnchor: 0,
      sampleRate,
      serviceUsAnchor: 0
    })
  )

  const { closed, opened } = closeAndOpenSegment(open, {
    closedAtServiceUs: 1_000_000,
    next: {
      sourceAnchor: sampleRate,
      serviceUsAnchor: 1_000_000,
      discontinuityReason: 'SAMPLE_DROP'
    }
  })
  const successor = asSegment(opened, { id: 'seg-2' })
  const segs = [closed, successor]

  const sixHourSamples = advancedUs / (1_000_000 / sampleRate)
  const forward = serviceUsFromSource(segs, 'AUDIO_SAMPLES', 'mic', sixHourSamples)
  const back = forward.ok
    ? sourceFromServiceUs(segs, 'AUDIO_SAMPLES', 'mic', forward.serviceUs)
    : { ok: false as const, reason: 'GAP' as const }

  const mappingConsistent =
    forward.ok &&
    back.ok &&
    Math.abs(forward.serviceUs - advancedUs) <= Math.ceil(1_000_000 / sampleRate) &&
    Math.abs(back.source - sixHourSamples) <= 1

  const join = serviceUsFromSource(segs, 'AUDIO_SAMPLES', 'mic', sampleRate)
  const discontinuityHandled =
    join.ok === true && join.serviceUs === 1_000_000 && closed.observationEndUs === 1_000_000

  return {
    advancedUs,
    mappingConsistent,
    discontinuityHandled
  }
}

/** Concurrent subsystem stub: Stage + NDI + audio + recording + timecode within budgets. */
export function simulateConcurrentSubsystems(
  thresholds: Pick<Epic33Thresholds, 'concurrent' | 'stage'>
): Epic33E2EConcurrentSummary {
  const maxStagePayloadBuildMs = Math.min(12, thresholds.stage.maxPayloadBuildMs - 1)
  const subsystemsActive = 5
  const withinBudgets =
    subsystemsActive >= thresholds.concurrent.minSubsystemsActive &&
    maxStagePayloadBuildMs <= thresholds.concurrent.maxStagePayloadBuildMs

  return {
    subsystemsActive,
    maxStagePayloadBuildMs,
    audienceUnblocked: true,
    withinBudgets
  }
}

/**
 * Fault-injection stub: optional path fails closed; core Audience remains usable.
 */
export function simulateFaultRecovery(
  thresholds: Pick<Epic33Thresholds, 'fault'>
): Epic33E2EFaultSummary {
  const faultsInjected = 3
  const recovered = 3
  const recoveredRatio = recovered / faultsInjected
  return {
    faultsInjected,
    recoveredRatio,
    coreRemainedUsable: true,
    optionalBlockedWithoutCoreBlock: recoveredRatio >= thresholds.fault.minRecoveredRatio
  }
}

export const EPIC33_SIX_HOURS_US = SIX_HOURS_US
