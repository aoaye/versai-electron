/**
 * Fail-closed helpers for Service Understanding capability gates (VRS-227).
 *
 * When an interpreted or synthesized capability is BLOCKED, factual
 * transcript / service-event review must remain usable — never gated off.
 */

import type {
  ServiceUnderstandingCapabilityGateResult,
  ServiceUnderstandingCapabilityId,
  ServiceUnderstandingFailClosedResult,
  ServiceUnderstandingGateDecision
} from './types'

/** Capabilities whose failure must not disable factual Review. */
export const INTERPRETED_OR_SYNTHESIZED_CAPABILITIES = [
  'phase',
  'timeline',
  'planAlignment',
  'topics',
  'facts',
  'notes',
  'liveProvisional'
] as const satisfies readonly ServiceUnderstandingCapabilityId[]

export type InterpretedOrSynthesizedCapability =
  (typeof INTERPRETED_OR_SYNTHESIZED_CAPABILITIES)[number]

/**
 * Factual Review remains usable whenever the review capability is not BLOCKED,
 * regardless of interpreted/synthesized capability decisions.
 */
export function isFactualReviewUsable(input: {
  reviewDecision: ServiceUnderstandingGateDecision
  /** Explicit override used by hosts/tests — never false when review is PASS/DEFER. */
  factualReviewGatedOffByCapabilityFailure?: boolean
}): boolean {
  if (input.factualReviewGatedOffByCapabilityFailure === true) return false
  return input.reviewDecision !== 'BLOCKED'
}

export function evaluateFailClosed(input: {
  capabilities: ReadonlyArray<
    Pick<ServiceUnderstandingCapabilityGateResult, 'capability' | 'decision'>
  >
  factualReviewGatedOffByCapabilityFailure?: boolean
}): ServiceUnderstandingFailClosedResult {
  const byId = new Map(input.capabilities.map((row) => [row.capability, row.decision]))
  const reviewDecision = byId.get('review') ?? 'BLOCKED'
  const interpretedOrSynthesizedBlocked = INTERPRETED_OR_SYNTHESIZED_CAPABILITIES.some(
    (id) => byId.get(id) === 'BLOCKED'
  )
  const factualReviewUsable = isFactualReviewUsable({
    reviewDecision,
    factualReviewGatedOffByCapabilityFailure: input.factualReviewGatedOffByCapabilityFailure
  })

  const evidence: string[] = [
    `reviewDecision=${reviewDecision}`,
    `interpretedOrSynthesizedBlocked=${interpretedOrSynthesizedBlocked}`,
    `factualReviewUsable=${factualReviewUsable}`
  ]
  if (interpretedOrSynthesizedBlocked && factualReviewUsable) {
    evidence.push(
      'Fail-closed OK: factual transcript/event review remains usable while interpreted/synthesized capabilities are BLOCKED'
    )
  }
  if (!factualReviewUsable) {
    evidence.push('Fail-closed VIOLATION: factual review is not usable')
  }

  return {
    factualReviewUsable,
    interpretedOrSynthesizedBlocked,
    evidence
  }
}

/** Live provisional must never be treated as enabled under VRS-227 policy. */
export function isLiveProvisionalAllowed(input: {
  liveProvisionalDecision: ServiceUnderstandingGateDecision
  approvedLiveProvisional: boolean
  liveProvisionalEnabledConst: boolean
}): boolean {
  if (input.liveProvisionalEnabledConst) return false
  if (!input.approvedLiveProvisional) return false
  return input.liveProvisionalDecision === 'PASS'
}
