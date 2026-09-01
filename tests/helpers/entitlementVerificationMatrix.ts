/**
 * Epic 34 verification matrix helpers (VRS-190).
 * Test-only corpus — do not import from production renderer/main paths.
 */

import {
  emptyEntitlementSubjectContext,
  type EntitlementSubjectContext
} from '../../src/shared/entitlements'
import { MAX_OFFLINE_GRACE_MS } from '../../src/shared/entitlements/signing'
import { AUDIO_ROUTING_MULTICHANNEL_CAPABILITY } from '../../src/shared/audioRouting/types'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi/types'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles/types'
import { buildCapabilityCatalogue, CORE_FREE_CAPABILITY_KEYS } from '../../src/shared/capabilities'
import type { CapabilityKey } from '../../src/shared/capabilities'

export const VERIFICATION_T0_MS = 1_700_000_000_000

export const VERIFICATION_CLOCK_POINTS = {
  t0: VERIFICATION_T0_MS,
  graceMinus1: VERIFICATION_T0_MS + MAX_OFFLINE_GRACE_MS - 1,
  graceExact: VERIFICATION_T0_MS + MAX_OFFLINE_GRACE_MS,
  gracePlus1: VERIFICATION_T0_MS + MAX_OFFLINE_GRACE_MS + 1,
  rollback: VERIFICATION_T0_MS - 24 * 60 * 60 * 1000
} as const

export type VerificationClockPoint = keyof typeof VERIFICATION_CLOCK_POINTS

export const VERIFICATION_CONTEXTS: Readonly<Record<string, EntitlementSubjectContext>> = {
  empty: emptyEntitlementSubjectContext(),
  account: { ...emptyEntitlementSubjectContext(), accountId: 'acct-verify-1' },
  organization: {
    ...emptyEntitlementSubjectContext(),
    accountId: 'acct-verify-1',
    organizationId: 'org-verify-1'
  },
  location: {
    ...emptyEntitlementSubjectContext(),
    accountId: 'acct-verify-1',
    organizationId: 'org-verify-1',
    locationId: 'loc-verify-1'
  },
  device: {
    ...emptyEntitlementSubjectContext(),
    accountId: 'acct-verify-1',
    deviceId: 'dev-verify-1'
  }
}

/** Soft commercial keys that must never be Core Free and must have a named gate. */
export const PREMIUM_SOFT_CAPABILITY_KEYS: readonly CapabilityKey[] = [
  STAGE_MULTI_PROFILE_CAPABILITY,
  NDI_INTEGRATION_CAPABILITY,
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  'ai.remote.allowance',
  'ai.local.transcription',
  'cloud.collaboration.projects',
  'organization.publishing',
  'outputs.stage.route_limit'
]

export type EnforcementLayer =
  | 'main_require'
  | 'ipc'
  | 'renderer_ux'
  | 'persist_retain'
  | 'live_freeze'
  | 'evaluate_only'

export interface CapabilityEnforcementAuditRow {
  key: CapabilityKey
  coreFree: boolean
  layers: readonly EnforcementLayer[]
  notes: string
}

/**
 * Explicit enforcement map for every catalogue soft key + Core Free keys.
 * New catalogue keys must extend this table or tests fail.
 */
export function buildCapabilityEnforcementAudit(): CapabilityEnforcementAuditRow[] {
  const catalogue = buildCapabilityCatalogue()
  const rows: CapabilityEnforcementAuditRow[] = []

  for (const def of catalogue.capabilities) {
    if (def.coreFree) {
      rows.push({
        key: def.key,
        coreFree: true,
        layers: ['evaluate_only', 'main_require'],
        notes: 'Compiled Core Free — always ALLOWED; requireCapability short-circuits'
      })
      continue
    }
    switch (def.key) {
      case STAGE_MULTI_PROFILE_CAPABILITY:
        rows.push({
          key: def.key,
          coreFree: false,
          layers: ['main_require', 'ipc', 'renderer_ux', 'persist_retain', 'live_freeze'],
          notes: 'stageCapabilityGate + Stage route IPC; settings retained on downgrade'
        })
        break
      case NDI_INTEGRATION_CAPABILITY:
        rows.push({
          key: def.key,
          coreFree: false,
          layers: ['main_require', 'ipc', 'renderer_ux', 'persist_retain', 'live_freeze'],
          notes:
            'ndi:start IPC gated; settings retained on downgrade (applySettings not capability-gated)'
        })
        break
      case AUDIO_ROUTING_MULTICHANNEL_CAPABILITY:
        rows.push({
          key: def.key,
          coreFree: false,
          layers: ['main_require', 'renderer_ux', 'persist_retain'],
          notes: 'AudioRoutingEngine.activate; no main audio service IPC yet'
        })
        break
      case 'ai.remote.allowance':
      case 'ai.local.transcription':
      case 'cloud.collaboration.projects':
      case 'organization.publishing':
      case 'outputs.stage.route_limit':
        rows.push({
          key: def.key,
          coreFree: false,
          layers: ['evaluate_only', 'renderer_ux'],
          notes: 'Catalogue / future capability — no domain activation path shipped yet'
        })
        break
      default:
        rows.push({
          key: def.key,
          coreFree: false,
          layers: ['evaluate_only'],
          notes: 'Unmapped soft key — must assign an enforcement layer before shipping activation'
        })
    }
  }
  return rows
}

export const PRIVACY_FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /accessToken/i,
  /"signature"\s*:/i,
  /secret-token/i,
  /privateKey/i,
  /BEGIN PRIVATE KEY/i,
  /"prompt"\s*:/i,
  /"transcript"\s*:/i,
  /"scripture"\s*:/i,
  /"songTitle"\s*:/i,
  /"filePath"\s*:/i,
  /"mediaHash"\s*:/i,
  /"libraryId"\s*:/i
]

export function assertNoPrivacyLeak(json: string, label: string): void {
  for (const pattern of PRIVACY_FORBIDDEN_PATTERNS) {
    if (pattern.test(json)) {
      throw new Error(`Privacy leak in ${label}: matched ${pattern}`)
    }
  }
}

export function assertCoreKeysAllowed(
  decisions: Readonly<Record<string, { outcome: string }>>
): void {
  for (const key of CORE_FREE_CAPABILITY_KEYS) {
    if (decisions[key]?.outcome !== 'ALLOWED') {
      throw new Error(`Core invariant broken for ${key}: ${decisions[key]?.outcome ?? 'missing'}`)
    }
  }
}

export function assertPremiumDenied(
  decisions: Readonly<Record<string, { outcome: string }>>,
  keys: readonly CapabilityKey[] = PREMIUM_SOFT_CAPABILITY_KEYS
): void {
  for (const key of keys) {
    const outcome = decisions[key]?.outcome
    if (outcome === 'ALLOWED') {
      throw new Error(`Premium key ${key} must not be ALLOWED under Core / denied fixture`)
    }
  }
}
