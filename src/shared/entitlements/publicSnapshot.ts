import {
  buildCapabilityCatalogue,
  evaluateCapability,
  mergeCatalogueWithCoreBaseline,
  type CapabilityCatalogue,
  type EntitlementDecision,
  type EntitlementGrant
} from '../capabilities'
import type {
  EntitlementSnapshotEnvelope,
  EntitlementSubjectContext,
  PublicEntitlementSnapshot,
  EntitlementProviderErrorCode,
  EntitlementProviderKind,
  EntitlementProductDisplay
} from './types'

function evalScopeForContext(ctx: EntitlementSubjectContext): {
  scope: 'user' | 'organization' | 'device'
  subjectId: string | null
} {
  if (ctx.organizationId) {
    return { scope: 'organization', subjectId: ctx.organizationId }
  }
  if (ctx.deviceId && !ctx.accountId) {
    return { scope: 'device', subjectId: ctx.deviceId }
  }
  return { scope: 'user', subjectId: ctx.accountId }
}

/** Build capability decisions for every catalogue key (immutable record). */
export function buildDecisionsFromGrants(input: {
  catalogue: CapabilityCatalogue
  grants: readonly EntitlementGrant[]
  context: EntitlementSubjectContext
  clientVersion: string
  nowMs: number
}): Readonly<Record<string, EntitlementDecision>> {
  const { scope, subjectId } = evalScopeForContext(input.context)
  const out: Record<string, EntitlementDecision> = {}
  for (const def of input.catalogue.capabilities) {
    out[def.key] = evaluateCapability({
      catalogue: input.catalogue,
      grants: input.grants,
      key: def.key,
      context: {
        scope,
        subjectId,
        clientVersion: input.clientVersion,
        nowMs: input.nowMs
      }
    })
  }
  return Object.freeze(out)
}

export function toPublicEntitlementSnapshot(input: {
  resolveGeneration: number
  envelope: EntitlementSnapshotEnvelope
  catalogue?: CapabilityCatalogue
  clientVersion: string
  nowMs: number
  status?: PublicEntitlementSnapshot['status']
  errorCode?: EntitlementProviderErrorCode | null
  errorDetail?: string | null
}): PublicEntitlementSnapshot {
  const catalogue = mergeCatalogueWithCoreBaseline(input.catalogue ?? buildCapabilityCatalogue())
  const decisions = buildDecisionsFromGrants({
    catalogue,
    grants: input.envelope.grants,
    context: input.envelope.subject,
    clientVersion: input.clientVersion,
    nowMs: input.nowMs
  })

  return Object.freeze({
    resolveGeneration: input.resolveGeneration,
    providerKind: input.envelope.providerKind,
    context: Object.freeze({ ...input.envelope.subject }),
    catalogueRevision: input.envelope.catalogueRevision,
    product: Object.freeze({ ...input.envelope.product }),
    status: input.status ?? 'ready',
    errorCode: input.errorCode ?? null,
    errorDetail: input.errorDetail ?? null,
    issuedAtMs: input.envelope.issuedAtMs,
    refreshAtMs: input.envelope.refreshAtMs,
    expiresAtMs: input.envelope.expiresAtMs,
    offlineValidUntilMs: input.envelope.offlineValidUntilMs,
    decisions,
    usageObservations: Object.freeze([])
  })
}

export function buildResolvingCoreSnapshot(input: {
  resolveGeneration: number
  context: EntitlementSubjectContext
  providerKind: EntitlementProviderKind
  product?: EntitlementProductDisplay
  clientVersion: string
  nowMs: number
  grants: readonly EntitlementGrant[]
}): PublicEntitlementSnapshot {
  const catalogue = mergeCatalogueWithCoreBaseline(buildCapabilityCatalogue())
  const product =
    input.product ??
    ({
      productId: 'product:core-free',
      displayName: 'Core',
      lifecycle: 'core'
    } as const)

  return Object.freeze({
    resolveGeneration: input.resolveGeneration,
    providerKind: input.providerKind,
    context: Object.freeze({ ...input.context }),
    catalogueRevision: `core@${catalogue.formatVersion}`,
    product: Object.freeze({ ...product }),
    status: 'resolving' as const,
    errorCode: null,
    errorDetail: null,
    issuedAtMs: input.nowMs,
    refreshAtMs: null,
    expiresAtMs: null,
    offlineValidUntilMs: null,
    decisions: buildDecisionsFromGrants({
      catalogue,
      grants: input.grants,
      context: input.context,
      clientVersion: input.clientVersion,
      nowMs: input.nowMs
    }),
    usageObservations: Object.freeze([])
  })
}

/** Assert a value is safe for IPC (no token/signature fields). */
export function assertPublicSnapshotSafe(snapshot: PublicEntitlementSnapshot): void {
  const json = JSON.stringify(snapshot)
  if (/accessToken|"signature"\s*:/i.test(json)) {
    throw new Error('Public entitlement snapshot leaked secret fields')
  }
}
