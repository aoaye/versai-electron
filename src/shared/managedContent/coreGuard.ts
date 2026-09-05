/**
 * Core Free / manual package remote reclassification guard (VRS-238).
 * Remote catalogues cannot mark Core Free or manual packages as paid software features.
 * Licensed content (songbooks, Bibles, templates, models) may still declare its own entitlement.
 */

import { isCoreFreeCapabilityKey } from '../capabilities/coreBaseline'
import type { PackageEntitlementRequirement, SignedPackageManifest } from './types'

export type CoreReclassFailReason =
  | 'reclassify_core_as_paid'
  | 'core_manual_paid_gate'
  | 'core_free_entitlement_gate'

export interface CoreReclassOk {
  ok: true
}

export interface CoreReclassFail {
  ok: false
  reason: CoreReclassFailReason
  detail: string
}

export type CoreReclassResult = CoreReclassOk | CoreReclassFail

/**
 * Fail closed when a remote package/catalogue claim would reclassify Core Free
 * presentation / manual baseline as a paid software feature.
 *
 * Allowed: licensed content requiring a non-core capability key (e.g. content.songbook.premium).
 * Rejected: `reclassifyCoreAsPaid`, gating coreFree keys, or coreManual + paid software claim.
 */
export function assertCoreNotRemotelyReclassified(input: {
  manifest?: Pick<
    SignedPackageManifest,
    'coreManual' | 'reclassifyCoreAsPaid' | 'entitlementRequirements' | 'channel'
  >
  entitlementRequirements?: readonly PackageEntitlementRequirement[]
  /** Explicit remote flag (catalogue or channel adapter). */
  reclassifyCoreAsPaid?: boolean
  coreManual?: boolean
}): CoreReclassResult {
  const reclassify =
    input.reclassifyCoreAsPaid === true || input.manifest?.reclassifyCoreAsPaid === true
  if (reclassify) {
    return {
      ok: false,
      reason: 'reclassify_core_as_paid',
      detail: 'Remote catalogue cannot reclassify Core Free / manual packages as paid software'
    }
  }

  const coreManual = input.coreManual === true || input.manifest?.coreManual === true
  const reqs = input.entitlementRequirements ?? input.manifest?.entitlementRequirements ?? []

  for (const req of reqs) {
    if (isCoreFreeCapabilityKey(req.capabilityKey)) {
      return {
        ok: false,
        reason: 'core_free_entitlement_gate',
        detail: `Remote package cannot require paid entitlement over Core Free key ${req.capabilityKey}`
      }
    }
  }

  if (coreManual) {
    // Core / manual packages must not carry paid software entitlement gates.
    const paidGates = reqs.filter((r) => r.required !== false)
    if (paidGates.length > 0) {
      return {
        ok: false,
        reason: 'core_manual_paid_gate',
        detail:
          'Core manual packages cannot declare required entitlement gates that reclassify them as paid software'
      }
    }
  }

  return { ok: true }
}
