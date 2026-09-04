/**
 * Collection export manifests + deterministic MD/JSON builders (VRS-272).
 *
 * Exports are always local-only. The default is REFERENCE-ONLY: the manifest
 * carries evidence refs, service metadata, source hashes, and manual notes but
 * NEVER copies private transcript text. When the operator explicitly opts into
 * a SELF-CONTAINED export the manifest records the scope with
 * `scope: 'self_contained'` and resolved text may be present per item.
 *
 * Missing / deleted refs are surfaced as explicit `missing_ref` markers so
 * downstream tools never invent prose to hide gaps.
 */

import type { ArchiveEvidenceRef } from './types'
import { ARCHIVE_CONTRACT_VERSION } from './types'
import type { ArchiveSearchFilters } from './archiveSearch'
import {
  COLLECTION_SCHEMA_VERSION,
  type ArchiveCollection,
  type ArchiveCollectionItem
} from './collections'
import { SAVED_QUERY_SCHEMA_VERSION } from './savedQueries'

/** Pinned contract version for export manifest serialization / migration. */
export const EXPORT_MANIFEST_SCHEMA_VERSION = 1 as const

/** Explicit scope flag for an export. Recorded verbatim in the manifest. */
export type ExportScope = 'reference_only' | 'self_contained'

/** Per-item service context resolved at export time. Nullable for orphans. */
export interface ExportServiceMetadata {
  serviceRunId: string
  title: string | null
  startedAt: string | null
  endedAt: string | null
  lifecycleState: string | null
  deletionGeneration: number | null
  /**
   * Source hashes copied from the archive provenance. Empty when the archive
   * row is gone. Downstream tools can use these to detect stale exports.
   */
  sourceHashes: Record<string, string>
}

/** Resolved payload for a single collection item at export time. */
export interface ExportCollectionItem {
  itemId: string
  ordinal: number
  ref: ArchiveEvidenceRef
  manualNote: string | null
  addedAt: string
  citation: string
  /**
   * `null` when the referenced evidence cannot be resolved (deleted / purged)
   * or when the archive row is gone. `missingReason` explains why.
   */
  service: ExportServiceMetadata | null
  /** When present, the referenced evidence is missing or tombstoned. */
  missingReason?: 'evidence_deleted' | 'archive_missing' | 'service_missing'
  /**
   * Private text materialised at export time. Populated only when the manifest
   * scope is `self_contained` AND the source visibility mayExport is true AND
   * the underlying record still exists. `null` otherwise.
   */
  resolvedText?: string | null
}

/** Root manifest object. Serialised as-is into JSON exports. */
export interface CollectionExportManifest {
  schemaVersion: typeof EXPORT_MANIFEST_SCHEMA_VERSION
  /** Aligns with the source archive contract for cross-version validation. */
  archiveContractVersion: typeof ARCHIVE_CONTRACT_VERSION
  collectionSchemaVersion: typeof COLLECTION_SCHEMA_VERSION
  savedQuerySchemaVersion: typeof SAVED_QUERY_SCHEMA_VERSION
  scope: ExportScope
  exportedAt: string
  collection: {
    id: string
    name: string
    description: string | null
    createdAt: string
    updatedAt: string
    itemCount: number
  }
  /** Optional saved query context when this export originated from one. */
  savedQuery?: {
    id: string
    name: string
    text: string
    filters: ArchiveSearchFilters
  } | null
  items: ExportCollectionItem[]
  /** Number of items whose ref could not be resolved at export time. */
  missingRefCount: number
  /** Local-first invariants. Recorded verbatim so consumers can cheaply assert. */
  invariants: {
    localOnly: true
    requiresAccount: false
    requiresNetwork: false
    reportsAppLevelEncryption: false
  }
}

/* ------------------------------------------------------------------------- */
/* Manifest construction                                                      */
/* ------------------------------------------------------------------------- */

export interface BuildCollectionExportManifestInput {
  collection: ArchiveCollection
  items: readonly ArchiveCollectionItem[]
  /**
   * Per-item resolved metadata + optional text. Keyed by `item.id` so the
   * caller controls resolution / privacy (main process owns that gate).
   */
  resolutions: ReadonlyMap<
    string,
    {
      service: ExportServiceMetadata | null
      missingReason?: ExportCollectionItem['missingReason']
      resolvedText?: string | null
    }
  >
  scope: ExportScope
  exportedAt: string
  savedQuery?: CollectionExportManifest['savedQuery']
}

/**
 * Deterministic manifest builder. Item order matches the store's sortOrder
 * (already sorted by the repository). Missing refs are surfaced explicitly.
 */
export function buildCollectionExportManifest(
  input: BuildCollectionExportManifestInput
): CollectionExportManifest {
  const items: ExportCollectionItem[] = input.items.map((item, index) => {
    const resolution = input.resolutions.get(item.id) ?? { service: null }
    const missingReason = resolution.missingReason
    const item_: ExportCollectionItem = {
      itemId: item.id,
      ordinal: index,
      ref: item.ref,
      manualNote: item.manualNote,
      addedAt: item.addedAt,
      citation: buildEvidenceCitation(item.ref, resolution.service),
      service: resolution.service,
      ...(missingReason ? { missingReason } : {})
    }
    if (input.scope === 'self_contained') {
      item_.resolvedText = missingReason ? null : (resolution.resolvedText ?? null)
    }
    return item_
  })
  const missingRefCount = items.filter((item) => item.missingReason != null).length
  return {
    schemaVersion: EXPORT_MANIFEST_SCHEMA_VERSION,
    archiveContractVersion: ARCHIVE_CONTRACT_VERSION,
    collectionSchemaVersion: COLLECTION_SCHEMA_VERSION,
    savedQuerySchemaVersion: SAVED_QUERY_SCHEMA_VERSION,
    scope: input.scope,
    exportedAt: input.exportedAt,
    collection: {
      id: input.collection.id,
      name: input.collection.name,
      description: input.collection.description,
      createdAt: input.collection.createdAt,
      updatedAt: input.collection.updatedAt,
      itemCount: input.items.length
    },
    savedQuery: input.savedQuery ?? null,
    items,
    missingRefCount,
    invariants: {
      localOnly: true,
      requiresAccount: false,
      requiresNetwork: false,
      reportsAppLevelEncryption: false
    }
  }
}

/**
 * Stable citation string for an evidence ref. Uses id + version + service
 * context when available. Callers may render it verbatim in the MD export.
 */
export function buildEvidenceCitation(
  ref: ArchiveEvidenceRef,
  service: ExportServiceMetadata | null
): string {
  const parts = [`${ref.kind}:${ref.id}`]
  if (typeof ref.version === 'number') parts.push(`v${ref.version}`)
  if (ref.analysisRunId) parts.push(`analysis=${ref.analysisRunId}`)
  if (service?.serviceRunId) parts.push(`run=${service.serviceRunId}`)
  if (service?.title) parts.push(`"${service.title}"`)
  return parts.join(' · ')
}

/* ------------------------------------------------------------------------- */
/* JSON / Markdown builders                                                   */
/* ------------------------------------------------------------------------- */

/** Deterministic JSON export — stable key order via `JSON.stringify`. */
export function renderCollectionExportJson(manifest: CollectionExportManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

/**
 * Deterministic Markdown export. Structure is:
 *   # Title
 *   metadata block (scope, exported at, invariants)
 *   ## Saved query (when present)
 *   ## Items (each with citation, manual note, resolved text when self-contained)
 */
export function renderCollectionExportMarkdown(manifest: CollectionExportManifest): string {
  const lines: string[] = []
  lines.push(`# ${manifest.collection.name}`, '')
  if (manifest.collection.description) {
    lines.push(manifest.collection.description, '')
  }
  lines.push(
    `- Exported at: ${manifest.exportedAt}`,
    `- Scope: **${manifest.scope === 'self_contained' ? 'Self-contained' : 'Reference-only'}**`,
    `- Items: ${manifest.collection.itemCount}${
      manifest.missingRefCount > 0 ? ` · Missing refs: ${manifest.missingRefCount}` : ''
    }`,
    `- Schema versions: manifest v${manifest.schemaVersion} · collection v${manifest.collectionSchemaVersion} · saved-query v${manifest.savedQuerySchemaVersion} · archive contract v${manifest.archiveContractVersion}`,
    '- Local-only export — never uploaded automatically.',
    ''
  )

  if (manifest.savedQuery) {
    lines.push(
      '## Saved query',
      '',
      `- Name: ${manifest.savedQuery.name}`,
      `- Text: ${manifest.savedQuery.text ? '`' + manifest.savedQuery.text + '`' : '_(empty)_'}`
    )
    const filterSummary = summariseFilters(manifest.savedQuery.filters)
    if (filterSummary) lines.push(`- Filters: ${filterSummary}`)
    lines.push('')
  }

  lines.push('## Items', '')
  if (manifest.items.length === 0) {
    lines.push('_No items in this collection._', '')
  }
  for (const item of manifest.items) {
    lines.push(`### ${item.ordinal + 1}. ${labelForKind(item.ref.kind)} — ${item.ref.id}`, '')
    lines.push(`- Citation: ${item.citation}`)
    if (item.service?.title) {
      lines.push(
        `- Service: ${item.service.title}${item.service.startedAt ? ` (${item.service.startedAt})` : ''}`
      )
    } else if (item.service?.serviceRunId) {
      lines.push(`- Service: run ${item.service.serviceRunId}`)
    }
    lines.push(`- Added: ${item.addedAt}`)
    if (item.missingReason) {
      lines.push(`- ⚠ Missing: ${formatMissingReason(item.missingReason)}`)
    }
    if (item.manualNote) {
      lines.push('', `**Manual note:** ${item.manualNote}`, '')
    }
    if (manifest.scope === 'self_contained') {
      if (item.resolvedText != null && item.resolvedText.length > 0) {
        lines.push(
          '',
          '**Source text:**',
          '',
          '> ' + item.resolvedText.split(/\r?\n/).join('\n> '),
          ''
        )
      } else {
        lines.push('', '_Source text unavailable at export time._', '')
      }
    } else {
      lines.push('')
    }
  }
  return lines.join('\n').trim() + '\n'
}

function formatMissingReason(reason: NonNullable<ExportCollectionItem['missingReason']>): string {
  switch (reason) {
    case 'evidence_deleted':
      return 'referenced evidence was deleted or purged.'
    case 'archive_missing':
      return 'the archived service is no longer present.'
    case 'service_missing':
      return 'the underlying service run row is gone.'
    default:
      return reason
  }
}

function labelForKind(kind: ArchiveEvidenceRef['kind']): string {
  switch (kind) {
    case 'transcript_segment':
      return 'Transcript segment'
    case 'service_event':
      return 'Service event'
    case 'analysis_run':
      return 'Analysis run'
    case 'timeline_version':
      return 'Timeline version'
    case 'topic_detection_version':
      return 'Topic detection version'
    case 'fact_version':
      return 'Fact version'
    case 'note_version':
      return 'Note version'
    case 'plan_snapshot':
      return 'Plan snapshot'
    case 'plan_actual_alignment_version':
      return 'Plan-actual alignment version'
    default:
      return kind
  }
}

function summariseFilters(filters: ArchiveSearchFilters): string | null {
  const parts: string[] = []
  if (filters.serviceRunIds?.length) parts.push(`runs=${filters.serviceRunIds.join(',')}`)
  if (filters.sourceKeys?.length) parts.push(`sources=${filters.sourceKeys.join(',')}`)
  if (filters.dateFrom) parts.push(`from=${filters.dateFrom}`)
  if (filters.dateTo) parts.push(`to=${filters.dateTo}`)
  if (filters.scriptureCanonicalIds?.length)
    parts.push(`scripture=${filters.scriptureCanonicalIds.join(',')}`)
  if (filters.songResourceIds?.length) parts.push(`songs=${filters.songResourceIds.join(',')}`)
  if (filters.topicIds?.length) parts.push(`topics=${filters.topicIds.join(',')}`)
  if (filters.participantIds?.length) parts.push(`participants=${filters.participantIds.join(',')}`)
  return parts.length > 0 ? parts.join(' · ') : null
}
