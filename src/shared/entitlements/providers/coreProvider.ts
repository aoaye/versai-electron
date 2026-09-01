import { buildCoreFreeDefinitions } from '../../capabilities'
import type { EntitlementGrant } from '../../capabilities/types'
import {
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  EntitlementProviderError,
  type EntitlementProvider,
  type EntitlementProviderRequest,
  type EntitlementSnapshotEnvelope
} from '../types'

export function buildCoreFreeGrants(): EntitlementGrant[] {
  return buildCoreFreeDefinitions().map((c) => ({
    key: c.key,
    scope: 'user' as const,
    subjectId: null,
    value: true,
    expiresAt: null
  }))
}

/** Account-free Core provider — local only, never performs network I/O. */
export class CoreEntitlementProvider implements EntitlementProvider {
  readonly kind = 'core' as const

  async fetch(request: EntitlementProviderRequest): Promise<EntitlementSnapshotEnvelope> {
    if (request.signal.aborted) {
      throw new EntitlementProviderError('cancelled', 'Core entitlement fetch cancelled')
    }
    return {
      formatVersion: ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
      providerKind: 'core',
      issuer: 'versai:local-core',
      subject: { ...request.context },
      catalogueRevision: 'core@1',
      grants: buildCoreFreeGrants(),
      issuedAtMs: request.nowMs,
      refreshAtMs: null,
      expiresAtMs: null,
      offlineValidUntilMs: null,
      product: {
        productId: 'product:core-free',
        displayName: 'Core',
        lifecycle: 'core',
        description: 'Local Core capabilities — no account required.',
        manageUrl: null,
        billingManagedBy: null
      },
      signature: {
        algorithm: null,
        keyId: null,
        signature: null
      },
      accessToken: null
    }
  }
}
