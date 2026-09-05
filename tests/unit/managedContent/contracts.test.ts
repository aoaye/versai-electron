import {
  MANAGED_CONTENT_FORMAT_VERSION,
  parseManagedCatalogueDocument,
  parsePackageManifest,
  validatePackageCompatibility,
  type CatalogueEntry,
  type InstalledPackageState,
  type PackageEntitlementRequirement,
  type PackagePolicyStub,
  type SignedPackageManifest
} from '../../../src/shared/managedContent'
import { baseManifest } from './fixtures'

describe('managedContent contracts (VRS-238)', () => {
  it('distinguishes catalogue entry, release, artifact, installation, policy, and entitlement', () => {
    const entitlement: PackageEntitlementRequirement = {
      capabilityKey: 'content.songbook.premium',
      required: true
    }
    const policy: PackagePolicyStub = {
      policyId: 'retain-30d',
      kind: 'retention',
      summary: 'Keep last 30 days of releases'
    }
    // Types are distinct: policy has policyId/kind; entitlement has capabilityKey.
    expect('policyId' in policy).toBe(true)
    expect('capabilityKey' in entitlement).toBe(true)
    expect('capabilityKey' in (policy as object)).toBe(false)
    expect('policyId' in (entitlement as object)).toBe(false)

    const entry: CatalogueEntry = {
      entryId: 'entry-songbook-demo',
      channel: 'songbook',
      title: 'Demo Songbook',
      releaseIds: ['rel-1'],
      entitlementRequirements: [entitlement],
      policyStubs: [policy]
    }
    const release: SignedPackageManifest = {
      ...baseManifest(),
      signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
    } as SignedPackageManifest
    const artifact = release.artifacts[0]
    const install: InstalledPackageState = {
      packageId: release.packageId,
      releaseId: release.releaseId,
      channel: release.channel,
      installed: true,
      active: true,
      pinned: false,
      rollbackEligible: true,
      lastUsable: true,
      health: 'healthy'
    }

    expect(entry.entryId).not.toBe(release.releaseId)
    expect(entry.releaseIds).toContain(release.releaseId)
    expect(artifact?.sha256).toHaveLength(64)
    expect(install.installed).toBe(true)
    expect(install.releaseId).toBe(release.releaseId)
    // Installation is not a catalogue entry or release metadata blob.
    expect('entryId' in install).toBe(false)
    expect('artifacts' in install).toBe(false)
  })

  it('validates compatibility covering app/schema/os/arch/packageType/deps/disk', () => {
    const compat = {
      appVersionMin: '1.0.0',
      appVersionMax: '2.0.0',
      schemaVersion: 1,
      os: ['linux'],
      arch: ['x64'],
      packageType: 'songbook_bundle',
      dependencies: [{ packageId: 'pkg.core.runtime', versionMin: '1.0.0' }],
      minFreeDiskBytes: 4096
    }
    expect(validatePackageCompatibility(compat).ok).toBe(true)

    const parsed = parsePackageManifest({
      ...baseManifest({ compatibility: compat }),
      signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.compatibility.appVersionMin).toBe('1.0.0')
    expect(parsed.value.compatibility.schemaVersion).toBe(1)
    expect(parsed.value.compatibility.os).toEqual(['linux'])
    expect(parsed.value.compatibility.arch).toEqual(['x64'])
    expect(parsed.value.compatibility.packageType).toBe('songbook_bundle')
    expect(parsed.value.compatibility.dependencies?.[0]?.packageId).toBe('pkg.core.runtime')
    expect(parsed.value.compatibility.minFreeDiskBytes).toBe(4096)
  })

  it('fails closed on unknown formatVersion / channel / packageKind', () => {
    expect(
      parsePackageManifest({
        ...baseManifest(),
        formatVersion: MANAGED_CONTENT_FORMAT_VERSION + 99,
        signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
      })
    ).toMatchObject({ ok: false, reason: 'unsupported_format_version' })

    expect(
      parsePackageManifest({
        ...baseManifest(),
        channel: 'mystery_channel',
        signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
      })
    ).toMatchObject({ ok: false, reason: 'unsupported_channel' })

    expect(
      parsePackageManifest({
        ...baseManifest(),
        packageKind: 'not_a_real_kind',
        signature: { algorithm: 'ed25519', keyId: 'k', signature: null }
      })
    ).toMatchObject({ ok: false, reason: 'unsupported_package_kind' })

    expect(
      parseManagedCatalogueDocument({
        formatVersion: 999,
        catalogueId: 'c1',
        revision: 'r1',
        publishedAtMs: 1,
        entries: []
      })
    ).toMatchObject({ ok: false, reason: 'unsupported_format_version' })
  })

  it('round-trips compatible additive unknown fields', () => {
    const raw = {
      ...baseManifest(),
      signature: { algorithm: 'ed25519', keyId: 'k', signature: null },
      publisherExtra: { regionHint: 'NA' },
      experimentalFlag: true
    }
    const parsed = parsePackageManifest(raw)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.publisherExtra).toEqual({ regionHint: 'NA' })
    expect(parsed.value.experimentalFlag).toBe(true)
    expect(parsed.extras.publisherExtra).toEqual({ regionHint: 'NA' })

    const cat = parseManagedCatalogueDocument({
      formatVersion: 1,
      catalogueId: 'cat-1',
      revision: 'rev-1',
      publishedAtMs: 1000,
      entries: [
        {
          entryId: 'e1',
          channel: 'bible_translation',
          title: 'Demo Bible',
          releaseIds: ['rel-b1'],
          localeHint: 'en'
        }
      ],
      mirrorHint: 'cdn-east'
    })
    expect(cat.ok).toBe(true)
    if (!cat.ok) return
    expect(cat.value.mirrorHint).toBe('cdn-east')
    expect(cat.value.entries[0]?.localeHint).toBe('en')
  })
})
