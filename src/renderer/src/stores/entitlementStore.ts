import { create } from 'zustand'
import type { PublicEntitlementSnapshot } from '../../../shared/entitlements'
import type { CapabilityKey, EntitlementDecision } from '../../../shared/capabilities'
import {
  explainCapabilityDecision,
  formatCapabilityLockMessage,
  isCapabilityDecisionAllowed,
  type CapabilityExplanation
} from '../../../shared/capabilities/enforce'
import { emptyEntitlementSubjectContext } from '../../../shared/entitlements'

const EMPTY_SNAPSHOT: PublicEntitlementSnapshot = Object.freeze({
  resolveGeneration: 0,
  providerKind: 'core',
  context: emptyEntitlementSubjectContext(),
  catalogueRevision: 'core@1',
  product: {
    productId: 'product:core-free',
    displayName: 'Core',
    lifecycle: 'core' as const
  },
  status: 'ready' as const,
  errorCode: null,
  errorDetail: null,
  issuedAtMs: null,
  expiresAtMs: null,
  offlineValidUntilMs: null,
  decisions: {}
})

interface EntitlementState {
  snapshot: PublicEntitlementSnapshot
  hydrated: boolean
  setSnapshot: (snapshot: PublicEntitlementSnapshot) => void
}

export const useEntitlementStore = create<EntitlementState>((set) => ({
  snapshot: EMPTY_SNAPSHOT,
  hydrated: false,
  setSnapshot: (snapshot) => set({ snapshot, hydrated: true })
}))

export function getCapabilityDecisionFromStore(key: CapabilityKey): EntitlementDecision | null {
  return useEntitlementStore.getState().snapshot.decisions[key] ?? null
}

export function isCapabilityAllowedInStore(key: CapabilityKey): boolean {
  return isCapabilityDecisionAllowed(getCapabilityDecisionFromStore(key))
}

export function explainCapabilityInStore(key: CapabilityKey): CapabilityExplanation {
  const decision = getCapabilityDecisionFromStore(key) ?? {
    outcome: 'UNKNOWN' as const,
    reason: 'unknown_key' as const,
    key,
    limit: null,
    remaining: null,
    detail: 'Capability decision unavailable'
  }
  return explainCapabilityDecision(decision)
}

export function useCapabilityDecision(key: CapabilityKey): {
  allowed: boolean
  explanation: CapabilityExplanation
  lockMessage: string
  hydrated: boolean
} {
  const hydrated = useEntitlementStore((s) => s.hydrated)
  const decision = useEntitlementStore((s) => s.snapshot.decisions[key] ?? null)
  const explanation = explainCapabilityDecision(
    decision ?? {
      outcome: 'UNKNOWN',
      reason: 'unknown_key',
      key,
      limit: null,
      remaining: null,
      detail: 'Capability decision unavailable'
    }
  )
  return {
    allowed: explanation.available,
    explanation,
    lockMessage: formatCapabilityLockMessage(explanation),
    hydrated
  }
}

/** Hydrate entitlement snapshot from main and subscribe to changes. */
export function startEntitlementStoreSync(): () => void {
  let cancelled = false
  const api = window.api?.entitlements
  if (!api) return () => undefined

  void api.getSnapshot().then((res) => {
    if (cancelled || !res.success || !res.data) return
    useEntitlementStore.getState().setSnapshot(res.data)
  })

  const unsub = api.onChanged((snapshot) => {
    useEntitlementStore.getState().setSnapshot(snapshot)
  })
  return () => {
    cancelled = true
    unsub()
  }
}
