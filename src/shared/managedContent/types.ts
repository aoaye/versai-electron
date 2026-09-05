/**
 * Managed content catalogue / package contracts (VRS-238).
 * Distinguishes catalogue entry ≠ release ≠ artifact ≠ installation ≠ policy ≠ entitlement.
 */

import type { CapabilityKey } from '../capabilities/types'

/** Wire format version for catalogue documents and package manifests. */
export const MANAGED_CONTENT_FORMAT_VERSION = 1 as const

export const MANAGED_CHANNEL_KINDS = [
  'app_release',
  'songbook',
  'bible_translation',
  'template_pack',
  'ai_model'
] as const

export type ManagedChannelKind = (typeof MANAGED_CHANNEL_KINDS)[number]

export const PACKAGE_TRUST_LEVELS = [
  'trusted_signed',
  'signed_unknown_key',
  'unsigned',
  'tampered',
  'revoked',
  'withdrawn'
] as const

export type PackageTrustLevel = (typeof PACKAGE_TRUST_LEVELS)[number]

export const PACKAGE_INSTALL_HEALTHS = [
  'healthy',
  'degraded',
  'corrupt',
  'missing_artifact',
  'unknown'
] as const

export type PackageInstallHealth = (typeof PACKAGE_INSTALL_HEALTHS)[number]

/** Content-addressed immutable blob. */
export interface ImmutableArtifact {
  /** SHA-256 hex digest of the bytes (content address). */
  sha256: string
  byteSize: number
  mediaType?: string
  /** Additive unknown fields preserved on round-trip. */
  [key: string]: unknown
}

export interface PackageDependency {
  /** Package / entry id this release depends on. */
  packageId: string
  /** Inclusive semver lower bound when set. */
  versionMin?: string | null
  /** Inclusive semver upper bound when set. */
  versionMax?: string | null
  optional?: boolean
  [key: string]: unknown
}

export interface PackageCompatibility {
  appVersionMin?: string | null
  appVersionMax?: string | null
  schemaVersion?: number | null
  os?: readonly string[]
  arch?: readonly string[]
  packageType?: string | null
  dependencies?: readonly PackageDependency[]
  minFreeDiskBytes?: number | null
  [key: string]: unknown
}

/**
 * Entitlement linkage only — not a second evaluator.
 * Downstream tickets evaluate via the existing capabilities / entitlements stack.
 */
export interface PackageEntitlementRequirement {
  capabilityKey: CapabilityKey
  /** Optional human label; never used for branching. */
  label?: string | null
  required?: boolean
  [key: string]: unknown
}

/**
 * Policy stub — distinct from {@link PackageEntitlementRequirement}.
 * Full policy evaluation is out of scope for VRS-238 (→ VRS-242).
 */
export interface PackagePolicyStub {
  policyId: string
  kind: 'install' | 'update' | 'retention' | 'channel' | 'other'
  summary?: string | null
  [key: string]: unknown
}

export interface TerritoryConstraint {
  /** ISO-like region codes; empty = unrestricted. */
  allowRegions?: readonly string[]
  denyRegions?: readonly string[]
  [key: string]: unknown
}

export interface ProvenanceRecord {
  publisherId?: string | null
  sourceUri?: string | null
  builtAtMs?: number | null
  buildId?: string | null
  [key: string]: unknown
}

export interface PackageSignatureMetadata {
  algorithm: 'ed25519' | string
  keyId: string
  /** Base64 signature bytes; null = unsigned / not yet signed. */
  signature: string | null
  [key: string]: unknown
}

/**
 * Signed package manifest for a single release.
 * Artifacts are content-addressed; signature covers the canonical payload excluding signature bytes.
 */
export interface SignedPackageManifest {
  formatVersion: number
  packageId: string
  releaseId: string
  channel: ManagedChannelKind
  version: string
  artifacts: readonly ImmutableArtifact[]
  compatibility: PackageCompatibility
  signature: PackageSignatureMetadata
  releaseNotes?: string | null
  supersedesReleaseId?: string | null
  rollbackEligible?: boolean
  entitlementRequirements?: readonly PackageEntitlementRequirement[]
  policyStubs?: readonly PackagePolicyStub[]
  territory?: TerritoryConstraint | null
  provenance?: ProvenanceRecord | null
  /** When true, package is treated as Core / manual baseline content. */
  coreManual?: boolean
  /**
   * Remote claim that this package reclassifies Core Free as a paid software feature.
   * Always rejected by {@link assertCoreNotRemotelyReclassified}.
   */
  reclassifyCoreAsPaid?: boolean
  /** Additive unknown fields preserved on round-trip. */
  [key: string]: unknown
}

/** Catalogue listing entry — points at releases; is not itself an installation. */
export interface CatalogueEntry {
  entryId: string
  channel: ManagedChannelKind
  title: string
  summary?: string | null
  /** Latest / advertised release ids (not installed state). */
  releaseIds: readonly string[]
  entitlementRequirements?: readonly PackageEntitlementRequirement[]
  policyStubs?: readonly PackagePolicyStub[]
  territory?: TerritoryConstraint | null
  [key: string]: unknown
}

export interface ManagedCatalogueDocument {
  formatVersion: number
  catalogueId: string
  revision: string
  publishedAtMs: number
  entries: readonly CatalogueEntry[]
  /** Optional embedded manifests keyed by releaseId. */
  manifests?: Readonly<Record<string, SignedPackageManifest>>
  [key: string]: unknown
}

export interface RevocationRecord {
  releaseId: string
  packageId: string
  revokedAtMs: number
  reason?: string | null
  [key: string]: unknown
}

export interface WithdrawalRecord {
  releaseId: string
  packageId: string
  withdrawnAtMs: number
  reason?: string | null
  [key: string]: unknown
}

export interface SupersessionRecord {
  previousReleaseId: string
  nextReleaseId: string
  packageId: string
  supersededAtMs: number
  automatic?: boolean
  [key: string]: unknown
}

export interface PinRecord {
  packageId: string
  releaseId: string
  pinnedAtMs: number
  reason?: string | null
  [key: string]: unknown
}

/**
 * Local installation state — distinct from catalogue entry and release metadata.
 */
export interface InstalledPackageState {
  packageId: string
  releaseId: string
  channel: ManagedChannelKind
  installed: boolean
  active: boolean
  pinned: boolean
  rollbackEligible: boolean
  /** True when this install is the last known-good usable copy for the package. */
  lastUsable: boolean
  health: PackageInstallHealth
  installedAtMs?: number | null
  trustLevel?: PackageTrustLevel | null
  [key: string]: unknown
}

export type ManagedParseFailReason =
  | 'not_object'
  | 'unsupported_format_version'
  | 'unsupported_channel'
  | 'unsupported_package_kind'
  | 'schema_mismatch'
  | 'corrupt'

export interface ManagedParseOk<T> {
  ok: true
  value: T
  /** Unknown additive keys preserved from the input root. */
  extras: Record<string, unknown>
}

export interface ManagedParseFail {
  ok: false
  reason: ManagedParseFailReason
  detail: string
}

export type ManagedParseResult<T> = ManagedParseOk<T> | ManagedParseFail
