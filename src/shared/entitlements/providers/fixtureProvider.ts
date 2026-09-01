import { FIXTURE_PRODUCT_MAPPINGS } from '../../capabilities'
import type { EntitlementGrant } from '../../capabilities/types'
import { NDI_INTEGRATION_CAPABILITY } from '../../ndi/types'
import {
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  EntitlementProviderError,
  type EntitlementLifecycleState,
  type EntitlementProvider,
  type EntitlementProviderRequest,
  type EntitlementSnapshotEnvelope,
  type FixtureEntitlementScenario
} from '../types'
import { buildCoreFreeGrants } from './coreProvider'

function findFixtureGrants(productId: string): EntitlementGrant[] {
  const mapping = FIXTURE_PRODUCT_MAPPINGS.find((p) => p.productId === productId)
  return mapping ? [...mapping.grants] : buildCoreFreeGrants()
}

function withOrganizationCopies(grants: EntitlementGrant[]): EntitlementGrant[] {
  const extra: EntitlementGrant[] = []
  for (const g of grants) {
    if (g.scope === 'user') {
      extra.push({ ...g, scope: 'organization' })
    }
  }
  return grants.concat(extra)
}

function scenarioProduct(scenario: FixtureEntitlementScenario): {
  productId: string
  displayName: string
  lifecycle: EntitlementLifecycleState
  grants: EntitlementGrant[]
  expiresAtMs: number | null
} {
  switch (scenario) {
    case 'core':
      return {
        productId: 'product:core-free',
        displayName: 'Core',
        lifecycle: 'core',
        grants: buildCoreFreeGrants(),
        expiresAtMs: null
      }
    case 'production_pro':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (fixture)',
        lifecycle: 'active',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'trial':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro trial (fixture)',
        lifecycle: 'trial',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'payment_issue':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (payment issue)',
        lifecycle: 'payment_issue',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'grace':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (grace)',
        lifecycle: 'grace',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'expired':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (expired)',
        lifecycle: 'expired',
        grants: buildCoreFreeGrants(),
        expiresAtMs: 1
      }
    case 'revoked_device':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (revoked device)',
        lifecycle: 'revoked_device',
        grants: buildCoreFreeGrants(),
        expiresAtMs: null
      }
    case 'role_restricted':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (role restricted)',
        lifecycle: 'role_restricted',
        grants: buildCoreFreeGrants().concat([
          {
            key: NDI_INTEGRATION_CAPABILITY,
            scope: 'user',
            subjectId: null,
            value: false,
            expiresAt: null
          }
        ]),
        expiresAtMs: null
      }
    case 'quota_limited':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (quota limited)',
        lifecycle: 'quota_limited',
        grants: buildCoreFreeGrants().concat([
          {
            key: 'ai.remote.allowance',
            scope: 'user',
            subjectId: null,
            value: 0,
            expiresAt: null
          }
        ]),
        expiresAtMs: null
      }
    default: {
      const _exhaustive: never = scenario
      return _exhaustive
    }
  }
}

/**
 * Development/test fixture provider.
 * Must only be constructed when allowFixtureProviders is true.
 */
export class FixtureEntitlementProvider implements EntitlementProvider {
  readonly kind = 'fixture' as const
  private scenario: FixtureEntitlementScenario
  private readonly delayMs: number

  constructor(
    scenario: FixtureEntitlementScenario = 'production_pro',
    options?: { delayMs?: number }
  ) {
    this.scenario = scenario
    this.delayMs = options?.delayMs ?? 0
  }

  setScenario(scenario: FixtureEntitlementScenario): void {
    this.scenario = scenario
  }

  getScenario(): FixtureEntitlementScenario {
    return this.scenario
  }

  async fetch(request: EntitlementProviderRequest): Promise<EntitlementSnapshotEnvelope> {
    if (request.signal.aborted) {
      throw new EntitlementProviderError('cancelled', 'Fixture entitlement fetch cancelled')
    }
    if (this.delayMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => {
          request.signal.removeEventListener('abort', onAbort)
          resolve()
        }, this.delayMs)
        const onAbort = (): void => {
          clearTimeout(t)
          reject(new EntitlementProviderError('cancelled', 'Fixture entitlement fetch cancelled'))
        }
        if (request.signal.aborted) {
          onAbort()
          return
        }
        request.signal.addEventListener('abort', onAbort, { once: true })
      })
    }
    if (request.signal.aborted) {
      throw new EntitlementProviderError('cancelled', 'Fixture entitlement fetch cancelled')
    }
    const built = scenarioProduct(this.scenario)
    return {
      formatVersion: ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
      providerKind: 'fixture',
      issuer: 'versai:dev-fixture',
      subject: { ...request.context },
      catalogueRevision: `fixture:${this.scenario}@1`,
      grants: built.grants,
      issuedAtMs: request.nowMs,
      refreshAtMs: request.nowMs + 60_000,
      expiresAtMs: built.expiresAtMs,
      offlineValidUntilMs: request.nowMs + 86_400_000,
      product: {
        productId: built.productId,
        displayName: built.displayName,
        lifecycle: built.lifecycle
      },
      signature: {
        algorithm: 'fixture',
        keyId: 'fixture-key',
        signature: 'fixture-not-for-production'
      },
      accessToken: 'fixture-secret-token-do-not-leak'
    }
  }
}
