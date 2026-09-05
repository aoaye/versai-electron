import {
  assertCanRemoveOrRevoke,
  assertCanSupersede,
  assertCoreNotRemotelyReclassified,
  detectDependencyCycles,
  detectDependencyCyclesFromGraph,
  isRollbackEligible,
  applyPin,
  removePin,
  type InstalledPackageState
} from '../../../src/shared/managedContent'
import { baseManifest } from './fixtures'

function install(
  over: Partial<InstalledPackageState> & Pick<InstalledPackageState, 'releaseId'>
): InstalledPackageState {
  return {
    packageId: 'pkg.songbook.demo',
    channel: 'songbook',
    installed: true,
    active: true,
    pinned: false,
    rollbackEligible: true,
    lastUsable: false,
    health: 'healthy',
    ...over
  }
}

describe('managedContent dependencies & lifecycle (VRS-238)', () => {
  it('detects dependency cycles and accepts acyclic graphs', () => {
    expect(
      detectDependencyCyclesFromGraph([
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' }
      ])
    ).toBeNull()

    const cycle = detectDependencyCyclesFromGraph([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' }
    ])
    expect(cycle).not.toBeNull()
    expect(cycle?.[0]).toBe(cycle?.[cycle.length - 1])

    expect(
      detectDependencyCycles(
        [
          { packageId: 'b', dependsOnPackageId: 'c' },
          { packageId: 'c', dependsOnPackageId: 'b' }
        ],
        'a'
      )
    ).not.toBeNull()
  })

  it('protects the last usable package from revoke/withdraw/delete', () => {
    const only = [install({ releaseId: 'rel-1', lastUsable: true, active: true })]
    expect(
      assertCanRemoveOrRevoke({
        installs: only,
        packageId: 'pkg.songbook.demo',
        releaseId: 'rel-1',
        action: 'revoke'
      })
    ).toMatchObject({ ok: false, reason: 'last_usable_protected' })

    expect(
      assertCanRemoveOrRevoke({
        installs: only,
        packageId: 'pkg.songbook.demo',
        releaseId: 'rel-1',
        action: 'delete'
      })
    ).toMatchObject({ ok: false, reason: 'last_usable_protected' })

    const two = [
      install({ releaseId: 'rel-1', lastUsable: false }),
      install({ releaseId: 'rel-2', lastUsable: true, active: true })
    ]
    expect(
      assertCanRemoveOrRevoke({
        installs: two,
        packageId: 'pkg.songbook.demo',
        releaseId: 'rel-1',
        action: 'withdraw'
      }).ok
    ).toBe(true)
  })

  it('blocks automatic supersession while pinned; allows after unpin', () => {
    const pin = {
      packageId: 'pkg.songbook.demo',
      releaseId: 'rel-1',
      pinnedAtMs: 100
    }
    expect(
      assertCanSupersede({
        pin,
        supersession: {
          packageId: 'pkg.songbook.demo',
          previousReleaseId: 'rel-1',
          automatic: true
        }
      })
    ).toMatchObject({ ok: false, reason: 'pinned_blocks_supersession' })

    const pins = applyPin([], pin)
    expect(removePin(pins, 'pkg.songbook.demo')).toEqual([])
    expect(
      assertCanSupersede({
        pin: null,
        supersession: {
          packageId: 'pkg.songbook.demo',
          previousReleaseId: 'rel-1',
          automatic: true
        }
      }).ok
    ).toBe(true)
  })

  it('exposes rollback eligibility fields and clears them when revoked', () => {
    const state = install({ releaseId: 'rel-1', rollbackEligible: true })
    expect(isRollbackEligible({ install: state })).toBe(true)
    expect(
      isRollbackEligible({
        install: state,
        revocations: [
          {
            releaseId: 'rel-1',
            packageId: 'pkg.songbook.demo',
            revokedAtMs: 1
          }
        ]
      })
    ).toBe(false)
    expect(
      isRollbackEligible({
        install: { ...state, health: 'corrupt' }
      })
    ).toBe(false)
  })

  it('rejects remote Core Free / manual reclassification as paid software', () => {
    expect(
      assertCoreNotRemotelyReclassified({
        reclassifyCoreAsPaid: true
      })
    ).toMatchObject({ ok: false, reason: 'reclassify_core_as_paid' })

    expect(
      assertCoreNotRemotelyReclassified({
        entitlementRequirements: [{ capabilityKey: 'core.live.manual_navigation', required: true }]
      })
    ).toMatchObject({ ok: false, reason: 'core_free_entitlement_gate' })

    expect(
      assertCoreNotRemotelyReclassified({
        coreManual: true,
        entitlementRequirements: [{ capabilityKey: 'integration.ndi', required: true }]
      })
    ).toMatchObject({ ok: false, reason: 'core_manual_paid_gate' })

    // Licensed content may require its own (non-core) entitlement.
    expect(
      assertCoreNotRemotelyReclassified({
        manifest: {
          ...baseManifest({
            channel: 'songbook',
            entitlementRequirements: [{ capabilityKey: 'content.songbook.premium', required: true }]
          }),
          signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
        }
      }).ok
    ).toBe(true)
  })
})
