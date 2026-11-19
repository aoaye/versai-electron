/**
 * VRS-326 — Epic 33 fail-closed helpers.
 *
 * Optional professional subsystems (Stage / NDI / audio / recording / timecode)
 * may be BLOCKED without gating off core Audience presentation. Mirrors the
 * Epic 44 review-usable fail-closed contract for hosts.
 */

import type {
  Epic33CapabilityGateResult,
  Epic33CapabilityId,
  Epic33FailClosedResult,
  Epic33GateDecision
} from './types'

/** Optional capabilities that never gate off core Audience presentation. */
export const EPIC33_OPTIONAL_CAPABILITIES = [
  'stage',
  'ndi',
  'audio',
  'recording',
  'timecode'
] as const satisfies readonly Epic33CapabilityId[]

export function isCorePresentationUsable(input: {
  coreDecision: Epic33GateDecision
  coreGatedOffByOptionalFailure?: boolean
}): boolean {
  if (input.coreGatedOffByOptionalFailure === true) return false
  return input.coreDecision !== 'BLOCKED'
}

export function evaluateEpic33FailClosed(input: {
  capabilities: ReadonlyArray<Pick<Epic33CapabilityGateResult, 'capability' | 'decision'>>
  coreGatedOffByOptionalFailure?: boolean
  optionalCapabilities?: ReadonlyArray<Epic33CapabilityId>
}): Epic33FailClosedResult {
  const byId = new Map(input.capabilities.map((row) => [row.capability, row.decision]))
  const coreDecision = byId.get('corePresentation') ?? 'BLOCKED'
  const optionalIds = input.optionalCapabilities ?? EPIC33_OPTIONAL_CAPABILITIES

  const optionalSubsystemBlocked = optionalIds.some((id) => byId.get(id) === 'BLOCKED')

  const corePresentationUsable = isCorePresentationUsable({
    coreDecision,
    coreGatedOffByOptionalFailure: input.coreGatedOffByOptionalFailure
  })

  const evidence: string[] = [
    `coreDecision=${coreDecision}`,
    `optionalSubsystemBlocked=${optionalSubsystemBlocked}`,
    `corePresentationUsable=${corePresentationUsable}`
  ]

  if (optionalSubsystemBlocked && corePresentationUsable) {
    evidence.push(
      'Fail-closed OK: optional subsystem BLOCKED while core Audience presentation remains usable'
    )
  }
  if (!corePresentationUsable) {
    evidence.push('Fail-closed VIOLATION: core Audience presentation is not usable')
  }

  return {
    corePresentationUsable,
    optionalSubsystemBlocked,
    evidence
  }
}
