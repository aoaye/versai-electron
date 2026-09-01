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

const FIXTURE_MANAGE_URL = 'https://account.versai.app/manage'

function scenarioProduct(scenario: FixtureEntitlementScenario): {
  productId: string
  displayName: string
  lifecycle: EntitlementLifecycleState
  description: string
  manageUrl: string | null
  billingManagedBy: 'self' | 'organization' | null
  grants: EntitlementGrant[]
  expiresAtMs: number | null
} {
  switch (scenario) {
    case 'core':
      return {
        productId: 'product:core-free',
        displayName: 'Core',
        lifecycle: 'core',
        description: 'Local Core capabilities — fixture unsigned-in baseline.',
        manageUrl: null,
        billingManagedBy: null,
        grants: buildCoreFreeGrants(),
        expiresAtMs: null
      }
    case 'production_pro':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (fixture)',
        lifecycle: 'active',
        description: 'Fixture Production Pro with professional outputs enabled.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'trial':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro trial (fixture)',
        lifecycle: 'trial',
        description: 'Fixture trial — decisions match Production Pro until trial ends.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'payment_issue':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (payment issue)',
        lifecycle: 'payment_issue',
        description:
          'Fixture payment issue — update billing via the manage link when self-managed.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'grace':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (grace)',
        lifecycle: 'grace',
        description: 'Fixture offline/payment grace — capabilities still allowed until grace ends.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: withOrganizationCopies(findFixtureGrants('product:production-pro-fixture')),
        expiresAtMs: null
      }
    case 'expired':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (expired)',
        lifecycle: 'expired',
        description: 'Fixture expired product — Core grants only.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: buildCoreFreeGrants(),
        expiresAtMs: 1
      }
    case 'revoked_device':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (revoked device)',
        lifecycle: 'revoked_device',
        description: 'Fixture revoked device — this workstation cannot use paid capabilities.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
        grants: buildCoreFreeGrants(),
        expiresAtMs: null
      }
    case 'role_restricted':
      return {
        productId: 'product:production-pro-fixture',
        displayName: 'Production Pro (role restricted)',
        lifecycle: 'role_restricted',
        description:
          'Fixture organization role restriction — ask an administrator to change access.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'organization',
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
        description: 'Fixture quota exhausted for remote AI — local Core remains available.',
        manageUrl: FIXTURE_MANAGE_URL,
        billingManagedBy: 'self',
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
        lifecycle: built.lifecycle,
        description: built.description,
        manageUrl: built.manageUrl,
        billingManagedBy: built.billingManagedBy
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
