/**
 * Fail-closed parse for managed catalogue documents and package manifests (VRS-238).
 * Unknown formatVersion / channel / package kind → reject.
 * Compatible additive unknown fields are preserved on the returned value.
 */

import {
  MANAGED_CHANNEL_KINDS,
  MANAGED_CONTENT_FORMAT_VERSION,
  type CatalogueEntry,
  type ImmutableArtifact,
  type ManagedCatalogueDocument,
  type ManagedChannelKind,
  type ManagedParseResult,
  type PackageCompatibility,
  type PackageDependency,
  type PackageEntitlementRequirement,
  type PackagePolicyStub,
  type PackageSignatureMetadata,
  type ProvenanceRecord,
  type SignedPackageManifest,
  type TerritoryConstraint
} from './types'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isChannelKind(value: unknown): value is ManagedChannelKind {
  return typeof value === 'string' && (MANAGED_CHANNEL_KINDS as readonly string[]).includes(value)
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  if (!value.every((v) => typeof v === 'string')) return null
  return value as string[]
}

function pickKnown<T extends Record<string, unknown>>(
  raw: Record<string, unknown>,
  knownKeys: readonly string[]
): { known: Partial<T>; extras: Record<string, unknown> } {
  const known: Record<string, unknown> = {}
  const extras: Record<string, unknown> = {}
  const knownSet = new Set(knownKeys)
  for (const [k, v] of Object.entries(raw)) {
    if (knownSet.has(k)) known[k] = v
    else extras[k] = v
  }
  return { known: known as Partial<T>, extras }
}

function parseArtifact(raw: unknown, path: string): ManagedParseResult<ImmutableArtifact> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const sha256 = asString(raw.sha256)
  const byteSize = asNumber(raw.byteSize)
  if (!sha256 || !/^[a-fA-F0-9]{64}$/.test(sha256)) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.sha256 must be a 64-char hex digest`
    }
  }
  if (byteSize === null || byteSize < 0 || !Number.isInteger(byteSize)) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.byteSize must be a non-negative integer`
    }
  }
  const mediaType = raw.mediaType === undefined ? undefined : asString(raw.mediaType)
  if (raw.mediaType !== undefined && mediaType === null) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.mediaType must be a string` }
  }
  const { extras } = pickKnown(raw, ['sha256', 'byteSize', 'mediaType'])
  return {
    ok: true,
    value: {
      sha256: sha256.toLowerCase(),
      byteSize,
      ...(mediaType != null ? { mediaType } : {}),
      ...extras
    },
    extras
  }
}

function parseDependency(raw: unknown, path: string): ManagedParseResult<PackageDependency> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const packageId = asString(raw.packageId)
  if (!packageId) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.packageId is required` }
  }
  const { extras } = pickKnown(raw, ['packageId', 'versionMin', 'versionMax', 'optional'])
  return {
    ok: true,
    value: {
      packageId,
      versionMin: raw.versionMin === undefined ? undefined : (asString(raw.versionMin) ?? null),
      versionMax: raw.versionMax === undefined ? undefined : (asString(raw.versionMax) ?? null),
      optional: raw.optional === undefined ? undefined : (asBoolean(raw.optional) ?? undefined),
      ...extras
    },
    extras
  }
}

function parseCompatibility(raw: unknown, path: string): ManagedParseResult<PackageCompatibility> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: {}, extras: {} }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const knownKeys = [
    'appVersionMin',
    'appVersionMax',
    'schemaVersion',
    'os',
    'arch',
    'packageType',
    'dependencies',
    'minFreeDiskBytes'
  ] as const
  const { extras } = pickKnown(raw, knownKeys)

  let os: string[] | undefined
  if (raw.os !== undefined) {
    const parsed = asStringArray(raw.os)
    if (!parsed) {
      return { ok: false, reason: 'schema_mismatch', detail: `${path}.os must be string[]` }
    }
    os = parsed
  }
  let arch: string[] | undefined
  if (raw.arch !== undefined) {
    const parsed = asStringArray(raw.arch)
    if (!parsed) {
      return { ok: false, reason: 'schema_mismatch', detail: `${path}.arch must be string[]` }
    }
    arch = parsed
  }

  let dependencies: PackageDependency[] | undefined
  if (raw.dependencies !== undefined) {
    if (!Array.isArray(raw.dependencies)) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.dependencies must be an array`
      }
    }
    dependencies = []
    for (let i = 0; i < raw.dependencies.length; i++) {
      const dep = parseDependency(raw.dependencies[i], `${path}.dependencies[${i}]`)
      if (!dep.ok) return dep
      dependencies.push(dep.value)
    }
  }

  const minFreeDiskBytes =
    raw.minFreeDiskBytes === undefined ? undefined : asNumber(raw.minFreeDiskBytes)
  if (raw.minFreeDiskBytes !== undefined && minFreeDiskBytes === null) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.minFreeDiskBytes must be a number`
    }
  }

  return {
    ok: true,
    value: {
      appVersionMin:
        raw.appVersionMin === undefined ? undefined : (asString(raw.appVersionMin) ?? null),
      appVersionMax:
        raw.appVersionMax === undefined ? undefined : (asString(raw.appVersionMax) ?? null),
      schemaVersion:
        raw.schemaVersion === undefined ? undefined : (asNumber(raw.schemaVersion) ?? null),
      ...(os ? { os } : {}),
      ...(arch ? { arch } : {}),
      packageType: raw.packageType === undefined ? undefined : (asString(raw.packageType) ?? null),
      ...(dependencies ? { dependencies } : {}),
      ...(minFreeDiskBytes !== undefined ? { minFreeDiskBytes } : {}),
      ...extras
    },
    extras
  }
}

function parseEntitlementRequirement(
  raw: unknown,
  path: string
): ManagedParseResult<PackageEntitlementRequirement> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const capabilityKey = asString(raw.capabilityKey)
  if (!capabilityKey) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.capabilityKey is required` }
  }
  const { extras } = pickKnown(raw, ['capabilityKey', 'label', 'required'])
  return {
    ok: true,
    value: {
      capabilityKey,
      label: raw.label === undefined ? undefined : (asString(raw.label) ?? null),
      required: raw.required === undefined ? undefined : (asBoolean(raw.required) ?? undefined),
      ...extras
    },
    extras
  }
}

function parsePolicyStub(raw: unknown, path: string): ManagedParseResult<PackagePolicyStub> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const policyId = asString(raw.policyId)
  const kind = asString(raw.kind)
  const allowed = new Set(['install', 'update', 'retention', 'channel', 'other'])
  if (!policyId) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.policyId is required` }
  }
  if (!kind || !allowed.has(kind)) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.kind must be install|update|retention|channel|other`
    }
  }
  const { extras } = pickKnown(raw, ['policyId', 'kind', 'summary'])
  return {
    ok: true,
    value: {
      policyId,
      kind: kind as PackagePolicyStub['kind'],
      summary: raw.summary === undefined ? undefined : (asString(raw.summary) ?? null),
      ...extras
    },
    extras
  }
}

function parseTerritory(
  raw: unknown,
  path: string
): ManagedParseResult<TerritoryConstraint | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null, extras: {} }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const { extras } = pickKnown(raw, ['allowRegions', 'denyRegions'])
  let allowRegions: string[] | undefined
  let denyRegions: string[] | undefined
  if (raw.allowRegions !== undefined) {
    const parsed = asStringArray(raw.allowRegions)
    if (!parsed) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.allowRegions must be string[]`
      }
    }
    allowRegions = parsed
  }
  if (raw.denyRegions !== undefined) {
    const parsed = asStringArray(raw.denyRegions)
    if (!parsed) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.denyRegions must be string[]`
      }
    }
    denyRegions = parsed
  }
  return {
    ok: true,
    value: {
      ...(allowRegions ? { allowRegions } : {}),
      ...(denyRegions ? { denyRegions } : {}),
      ...extras
    },
    extras
  }
}

function parseProvenance(raw: unknown, path: string): ManagedParseResult<ProvenanceRecord | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null, extras: {} }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const { extras } = pickKnown(raw, ['publisherId', 'sourceUri', 'builtAtMs', 'buildId'])
  return {
    ok: true,
    value: {
      publisherId: raw.publisherId === undefined ? undefined : (asString(raw.publisherId) ?? null),
      sourceUri: raw.sourceUri === undefined ? undefined : (asString(raw.sourceUri) ?? null),
      builtAtMs: raw.builtAtMs === undefined ? undefined : (asNumber(raw.builtAtMs) ?? null),
      buildId: raw.buildId === undefined ? undefined : (asString(raw.buildId) ?? null),
      ...extras
    },
    extras
  }
}

function parseSignature(raw: unknown, path: string): ManagedParseResult<PackageSignatureMetadata> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  const algorithm = asString(raw.algorithm)
  const keyId = asString(raw.keyId)
  if (!algorithm) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.algorithm is required` }
  }
  if (!keyId) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path}.keyId is required` }
  }
  let signature: string | null = null
  if (raw.signature !== undefined && raw.signature !== null) {
    const s = asString(raw.signature)
    if (!s) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.signature must be a string or null`
      }
    }
    signature = s
  }
  const { extras } = pickKnown(raw, ['algorithm', 'keyId', 'signature'])
  return {
    ok: true,
    value: { algorithm, keyId, signature, ...extras },
    extras
  }
}

const MANIFEST_KNOWN_KEYS = [
  'formatVersion',
  'packageId',
  'releaseId',
  'channel',
  'version',
  'artifacts',
  'compatibility',
  'signature',
  'releaseNotes',
  'supersedesReleaseId',
  'rollbackEligible',
  'entitlementRequirements',
  'policyStubs',
  'territory',
  'provenance',
  'coreManual',
  'reclassifyCoreAsPaid',
  // Accept packageKind as alias validation only — not stored as a distinct concept from channel.
  'packageKind'
] as const

/**
 * Parse a signed package manifest. Fail closed on unknown formatVersion / channel / packageKind.
 * Additive unknown fields are preserved on the returned value.
 */
export function parsePackageManifest(raw: unknown): ManagedParseResult<SignedPackageManifest> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'not_object', detail: 'Manifest root must be an object' }
  }

  const formatVersion = asNumber(raw.formatVersion)
  if (formatVersion === null) {
    return { ok: false, reason: 'schema_mismatch', detail: 'formatVersion is required' }
  }
  if (formatVersion > MANAGED_CONTENT_FORMAT_VERSION || formatVersion < 1) {
    return {
      ok: false,
      reason: 'unsupported_format_version',
      detail: `Unsupported formatVersion ${formatVersion}`
    }
  }

  if (raw.packageKind !== undefined) {
    if (!isChannelKind(raw.packageKind)) {
      return {
        ok: false,
        reason: 'unsupported_package_kind',
        detail: `Unsupported packageKind ${String(raw.packageKind)}`
      }
    }
  }

  if (!isChannelKind(raw.channel)) {
    return {
      ok: false,
      reason: 'unsupported_channel',
      detail: `Unsupported channel ${String(raw.channel)}`
    }
  }

  const packageId = asString(raw.packageId)
  const releaseId = asString(raw.releaseId)
  const version = asString(raw.version)
  if (!packageId || !releaseId || !version) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: 'packageId, releaseId, and version are required'
    }
  }

  if (!Array.isArray(raw.artifacts)) {
    return { ok: false, reason: 'schema_mismatch', detail: 'artifacts must be an array' }
  }
  const artifacts: ImmutableArtifact[] = []
  for (let i = 0; i < raw.artifacts.length; i++) {
    const art = parseArtifact(raw.artifacts[i], `artifacts[${i}]`)
    if (!art.ok) return art
    artifacts.push(art.value)
  }

  const compatibility = parseCompatibility(raw.compatibility, 'compatibility')
  if (!compatibility.ok) return compatibility

  const signature = parseSignature(raw.signature, 'signature')
  if (!signature.ok) return signature

  let entitlementRequirements: PackageEntitlementRequirement[] | undefined
  if (raw.entitlementRequirements !== undefined) {
    if (!Array.isArray(raw.entitlementRequirements)) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: 'entitlementRequirements must be an array'
      }
    }
    entitlementRequirements = []
    for (let i = 0; i < raw.entitlementRequirements.length; i++) {
      const req = parseEntitlementRequirement(
        raw.entitlementRequirements[i],
        `entitlementRequirements[${i}]`
      )
      if (!req.ok) return req
      entitlementRequirements.push(req.value)
    }
  }

  let policyStubs: PackagePolicyStub[] | undefined
  if (raw.policyStubs !== undefined) {
    if (!Array.isArray(raw.policyStubs)) {
      return { ok: false, reason: 'schema_mismatch', detail: 'policyStubs must be an array' }
    }
    policyStubs = []
    for (let i = 0; i < raw.policyStubs.length; i++) {
      const stub = parsePolicyStub(raw.policyStubs[i], `policyStubs[${i}]`)
      if (!stub.ok) return stub
      policyStubs.push(stub.value)
    }
  }

  const territory = parseTerritory(raw.territory, 'territory')
  if (!territory.ok) return territory
  const provenance = parseProvenance(raw.provenance, 'provenance')
  if (!provenance.ok) return provenance

  const { extras } = pickKnown(raw, MANIFEST_KNOWN_KEYS)
  // packageKind is validated against channel kinds but not stored (channel is authoritative).

  const value: SignedPackageManifest = {
    formatVersion,
    packageId,
    releaseId,
    channel: raw.channel,
    version,
    artifacts,
    compatibility: compatibility.value,
    signature: signature.value,
    releaseNotes: raw.releaseNotes === undefined ? undefined : (asString(raw.releaseNotes) ?? null),
    supersedesReleaseId:
      raw.supersedesReleaseId === undefined
        ? undefined
        : (asString(raw.supersedesReleaseId) ?? null),
    rollbackEligible:
      raw.rollbackEligible === undefined
        ? undefined
        : (asBoolean(raw.rollbackEligible) ?? undefined),
    ...(entitlementRequirements ? { entitlementRequirements } : {}),
    ...(policyStubs ? { policyStubs } : {}),
    ...(territory.value ? { territory: territory.value } : {}),
    ...(provenance.value ? { provenance: provenance.value } : {}),
    coreManual: raw.coreManual === undefined ? undefined : (asBoolean(raw.coreManual) ?? undefined),
    reclassifyCoreAsPaid:
      raw.reclassifyCoreAsPaid === undefined
        ? undefined
        : (asBoolean(raw.reclassifyCoreAsPaid) ?? undefined),
    ...extras
  }

  return { ok: true, value, extras }
}

const CATALOGUE_KNOWN_KEYS = [
  'formatVersion',
  'catalogueId',
  'revision',
  'publishedAtMs',
  'entries',
  'manifests'
] as const

const ENTRY_KNOWN_KEYS = [
  'entryId',
  'channel',
  'title',
  'summary',
  'releaseIds',
  'entitlementRequirements',
  'policyStubs',
  'territory'
] as const

function parseCatalogueEntry(raw: unknown, path: string): ManagedParseResult<CatalogueEntry> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'schema_mismatch', detail: `${path} must be an object` }
  }
  if (!isChannelKind(raw.channel)) {
    return {
      ok: false,
      reason: 'unsupported_channel',
      detail: `${path}: unsupported channel ${String(raw.channel)}`
    }
  }
  const entryId = asString(raw.entryId)
  const title = asString(raw.title)
  if (!entryId || !title) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.entryId and title are required`
    }
  }
  if (!Array.isArray(raw.releaseIds) || !raw.releaseIds.every((v) => typeof v === 'string')) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: `${path}.releaseIds must be string[]`
    }
  }

  let entitlementRequirements: PackageEntitlementRequirement[] | undefined
  if (raw.entitlementRequirements !== undefined) {
    if (!Array.isArray(raw.entitlementRequirements)) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.entitlementRequirements must be an array`
      }
    }
    entitlementRequirements = []
    for (let i = 0; i < raw.entitlementRequirements.length; i++) {
      const req = parseEntitlementRequirement(
        raw.entitlementRequirements[i],
        `${path}.entitlementRequirements[${i}]`
      )
      if (!req.ok) return req
      entitlementRequirements.push(req.value)
    }
  }

  let policyStubs: PackagePolicyStub[] | undefined
  if (raw.policyStubs !== undefined) {
    if (!Array.isArray(raw.policyStubs)) {
      return {
        ok: false,
        reason: 'schema_mismatch',
        detail: `${path}.policyStubs must be an array`
      }
    }
    policyStubs = []
    for (let i = 0; i < raw.policyStubs.length; i++) {
      const stub = parsePolicyStub(raw.policyStubs[i], `${path}.policyStubs[${i}]`)
      if (!stub.ok) return stub
      policyStubs.push(stub.value)
    }
  }

  const territory = parseTerritory(raw.territory, `${path}.territory`)
  if (!territory.ok) return territory

  const { extras } = pickKnown(raw, ENTRY_KNOWN_KEYS)
  return {
    ok: true,
    value: {
      entryId,
      channel: raw.channel,
      title,
      summary: raw.summary === undefined ? undefined : (asString(raw.summary) ?? null),
      releaseIds: raw.releaseIds as string[],
      ...(entitlementRequirements ? { entitlementRequirements } : {}),
      ...(policyStubs ? { policyStubs } : {}),
      ...(territory.value ? { territory: territory.value } : {}),
      ...extras
    },
    extras
  }
}

/**
 * Parse a managed catalogue document. Fail closed on unknown formatVersion / channel.
 * Additive unknown fields are preserved on the returned value.
 */
export function parseManagedCatalogueDocument(
  raw: unknown
): ManagedParseResult<ManagedCatalogueDocument> {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'not_object', detail: 'Catalogue root must be an object' }
  }

  const formatVersion = asNumber(raw.formatVersion)
  if (formatVersion === null) {
    return { ok: false, reason: 'schema_mismatch', detail: 'formatVersion is required' }
  }
  if (formatVersion > MANAGED_CONTENT_FORMAT_VERSION || formatVersion < 1) {
    return {
      ok: false,
      reason: 'unsupported_format_version',
      detail: `Unsupported formatVersion ${formatVersion}`
    }
  }

  const catalogueId = asString(raw.catalogueId)
  const revision = asString(raw.revision)
  const publishedAtMs = asNumber(raw.publishedAtMs)
  if (!catalogueId || !revision || publishedAtMs === null) {
    return {
      ok: false,
      reason: 'schema_mismatch',
      detail: 'catalogueId, revision, and publishedAtMs are required'
    }
  }

  if (!Array.isArray(raw.entries)) {
    return { ok: false, reason: 'schema_mismatch', detail: 'entries must be an array' }
  }
  const entries: CatalogueEntry[] = []
  for (let i = 0; i < raw.entries.length; i++) {
    const entry = parseCatalogueEntry(raw.entries[i], `entries[${i}]`)
    if (!entry.ok) return entry
    entries.push(entry.value)
  }

  let manifests: Record<string, SignedPackageManifest> | undefined
  if (raw.manifests !== undefined) {
    if (!isPlainObject(raw.manifests)) {
      return { ok: false, reason: 'schema_mismatch', detail: 'manifests must be an object' }
    }
    manifests = {}
    for (const [releaseId, manifestRaw] of Object.entries(raw.manifests)) {
      const parsed = parsePackageManifest(manifestRaw)
      if (!parsed.ok) {
        return {
          ok: false,
          reason: parsed.reason,
          detail: `manifests.${releaseId}: ${parsed.detail}`
        }
      }
      manifests[releaseId] = parsed.value
    }
  }

  const { extras } = pickKnown(raw, CATALOGUE_KNOWN_KEYS)
  return {
    ok: true,
    value: {
      formatVersion,
      catalogueId,
      revision,
      publishedAtMs,
      entries,
      ...(manifests ? { manifests } : {}),
      ...extras
    },
    extras
  }
}

/** Validate compatibility shape after parse (or for hand-built objects). */
export function validatePackageCompatibility(
  compatibility: PackageCompatibility
): { ok: true } | { ok: false; detail: string } {
  if (
    compatibility.minFreeDiskBytes != null &&
    (compatibility.minFreeDiskBytes < 0 || !Number.isFinite(compatibility.minFreeDiskBytes))
  ) {
    return { ok: false, detail: 'minFreeDiskBytes must be a non-negative finite number' }
  }
  if (compatibility.os && !compatibility.os.every((v) => typeof v === 'string')) {
    return { ok: false, detail: 'os must be string[]' }
  }
  if (compatibility.arch && !compatibility.arch.every((v) => typeof v === 'string')) {
    return { ok: false, detail: 'arch must be string[]' }
  }
  if (compatibility.dependencies) {
    for (const dep of compatibility.dependencies) {
      if (!dep.packageId || typeof dep.packageId !== 'string') {
        return { ok: false, detail: 'dependency.packageId is required' }
      }
    }
  }
  return { ok: true }
}
