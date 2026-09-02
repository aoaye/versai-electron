/**
 * Live ML contention gate policy (VRS-323).
 * Runtime values come from the frozen thresholds JSON; packaged evidence starts fail-closed.
 */

import thresholds from './mlContentionThresholds.v1.json'

export type MlJobClass = 'asr' | 'embedding' | 'model-lifecycle' | 'structured-gen'
export type MlHardwareClass = 'low' | 'mid' | 'high'

export const ML_CONTENTION_POLICY_VERSION = thresholds.policyVersion as string

export const ML_JOB_PRIORITIES: Record<MlJobClass, number> = {
  asr: thresholds.scheduler.priorities.asr,
  'model-lifecycle': thresholds.scheduler.priorities['model-lifecycle'],
  'structured-gen': thresholds.scheduler.priorities['structured-gen'],
  embedding: thresholds.scheduler.priorities.embedding
}

export const DEFAULT_MAX_QUEUED_EMBEDDINGS = thresholds.scheduler.maxQueuedEmbeddings

export const ML_CONTENTION_CI = thresholds.ci

export const ML_CONTENTION_PACKAGED = thresholds.packaged

/** Fail-closed until packaged concurrent ASR+embed evidence records a pass. */
let packagedGatePassed = false
let activeHardwareClass: MlHardwareClass | null = null

export function isPackagedMlContentionGatePassed(): boolean {
  return packagedGatePassed
}

export function setPackagedMlContentionGatePassed(passed: boolean): void {
  packagedGatePassed = passed
}

export function getActiveMlHardwareClass(): MlHardwareClass | null {
  return activeHardwareClass
}

export function setActiveMlHardwareClass(hardwareClass: MlHardwareClass | null): void {
  activeHardwareClass = hardwareClass
}

/**
 * When packaged gates fail (or have not passed), semantic enrichment stays disabled.
 */
export function isSemanticEnrichmentAllowedForMlContention(): boolean {
  if (ML_CONTENTION_PACKAGED.onGateFail !== 'disable_semantic_enrichment') {
    return true
  }
  return packagedGatePassed
}

export function resetMlContentionPolicyForTests(): void {
  packagedGatePassed = false
  activeHardwareClass = null
}

export function getMlContentionThresholds(): typeof thresholds {
  return thresholds
}
