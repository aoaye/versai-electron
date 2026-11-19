/**
 * VRS-274 — Epic 44 fail-closed helpers.
 *
 * When archive `search` or `retrieval` capabilities are BLOCKED, the canonical
 * Service Review path remains usable and the app falls back to
 * lexical/structured search — never crashes Live/renderer, never disables
 * factual review. Mirrors the shape of Service Understanding fail-closed
 * (VRS-227) so hosts can consume the two records the same way.
 */

import type {
  Epic44CapabilityGateResult,
  Epic44CapabilityId,
  Epic44FailClosedResult,
  Epic44GateDecision
} from './types'

/**
 * Capabilities whose BLOCKED decision means the app must transparently fall
 * back to lexical / structured search instead of turning archive off.
 */
export const EPIC44_SEMANTIC_OR_RETRIEVAL_CAPABILITIES = [
  'retrieval',
  'search'
] as const satisfies readonly Epic44CapabilityId[]

/** Capabilities that never gate off canonical Service Review. */
export const EPIC44_REVIEW_INDEPENDENT_CAPABILITIES = [
  'ingest',
  'retrieval',
  'search',
  'workspace',
  'collections',
  'maintenance',
  'liveConcurrency'
] as const satisfies readonly Epic44CapabilityId[]

/**
 * Canonical Service Review remains usable whenever the review capability is
 * not BLOCKED, regardless of ingest/search/maintenance decisions.
 */
export function isReviewUsable(input: {
  reviewDecision: Epic44GateDecision
  reviewGatedOffByCapabilityFailure?: boolean
}): boolean {
  if (input.reviewGatedOffByCapabilityFailure === true) return false
  return input.reviewDecision !== 'BLOCKED'
}

/**
 * True when the app must show lexical/structured search results in place of
 * a BLOCKED semantic/retrieval capability. This is the honesty contract:
 * hosts never silently drop archive search, they demote to lexical.
 */
export function isLexicalOrStructuredFallbackAvailable(input: {
  retrievalDecision: Epic44GateDecision
  searchDecision: Epic44GateDecision
  policyAllowsLexicalFallback: boolean
}): boolean {
  if (!input.policyAllowsLexicalFallback) return false
  if (input.retrievalDecision === 'BLOCKED' && input.searchDecision === 'BLOCKED') {
    // Both arms down — hosts must still return an empty structured result and
    // keep Service Review usable, but there is no lexical arm to render.
    return true
  }
  return true
}

export function evaluateEpic44FailClosed(input: {
  capabilities: ReadonlyArray<Pick<Epic44CapabilityGateResult, 'capability' | 'decision'>>
  reviewGatedOffByCapabilityFailure?: boolean
  policyAllowsLexicalFallback?: boolean
}): Epic44FailClosedResult {
  const byId = new Map(input.capabilities.map((row) => [row.capability, row.decision]))
  const reviewDecision = byId.get('review') ?? 'BLOCKED'
  const retrievalDecision = byId.get('retrieval') ?? 'BLOCKED'
  const searchDecision = byId.get('search') ?? 'BLOCKED'

  const semanticOrRetrievalBlocked = EPIC44_SEMANTIC_OR_RETRIEVAL_CAPABILITIES.some(
    (id) => byId.get(id) === 'BLOCKED'
  )

  const reviewUsable = isReviewUsable({
    reviewDecision,
    reviewGatedOffByCapabilityFailure: input.reviewGatedOffByCapabilityFailure
  })

  const lexicalOrStructuredFallbackAvailable = isLexicalOrStructuredFallbackAvailable({
    retrievalDecision,
    searchDecision,
    policyAllowsLexicalFallback: input.policyAllowsLexicalFallback !== false
  })

  const evidence: string[] = [
    `reviewDecision=${reviewDecision}`,
    `retrievalDecision=${retrievalDecision}`,
    `searchDecision=${searchDecision}`,
    `semanticOrRetrievalBlocked=${semanticOrRetrievalBlocked}`,
    `reviewUsable=${reviewUsable}`,
    `lexicalOrStructuredFallbackAvailable=${lexicalOrStructuredFallbackAvailable}`
  ]

  if (semanticOrRetrievalBlocked && lexicalOrStructuredFallbackAvailable) {
    evidence.push(
      'Fail-closed OK: search/retrieval BLOCKED but lexical/structured fallback remains usable'
    )
  }
  if (semanticOrRetrievalBlocked && reviewUsable) {
    evidence.push(
      'Fail-closed OK: canonical Service Review remains usable while archive search/retrieval BLOCKED'
    )
  }
  if (!reviewUsable) {
    evidence.push('Fail-closed VIOLATION: canonical Service Review is not usable')
  }

  return {
    reviewUsable,
    lexicalOrStructuredFallbackAvailable,
    semanticOrRetrievalBlocked,
    evidence
  }
}
