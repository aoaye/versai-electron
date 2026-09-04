/**
 * Collection export service (VRS-272).
 *
 * Builds Markdown + JSON exports of a collection using deterministic shared
 * builders. Reference-only by default. Self-contained mode requires the caller
 * to opt in explicitly AND for the source archive's `mayExport` visibility to
 * be true — otherwise private text is omitted and the item is marked as
 * unresolved. The service never uploads anywhere.
 */

import { eq } from 'drizzle-orm'
import { getDb } from '../../db/db'
import { archiveChunks, archivedServices, transcriptSegments, serviceRuns } from '../../db/schema'
import {
  listArchiveCollectionItems,
  getArchiveCollection,
  getSavedArchiveQuery
} from '../../db/repositories/archiveCollectionsRepository'
import {
  buildCollectionExportManifest,
  parseArchivedServiceForwardCompat,
  renderCollectionExportJson,
  renderCollectionExportMarkdown,
  type ArchiveCollection,
  type ArchiveCollectionItem,
  type ArchivedService,
  type CollectionExportManifest,
  type ExportCollectionItem,
  type ExportScope,
  type ExportServiceMetadata,
  type SavedArchiveQuery
} from '../../shared/serviceArchive'

export interface ExportCollectionInput {
  collectionId: string
  format: 'markdown' | 'json'
  scope: ExportScope
  /** Optional saved query to attach as context. */
  savedQueryId?: string | null
}

export interface ExportCollectionResult {
  collection: ArchiveCollection
  manifest: CollectionExportManifest
  filename: string
  mimeType: string
  contents: string
  missingRefCount: number
  /** Number of items where self-contained text was blocked by mayExport gates. */
  privateTextRedacted: number
}

export class CollectionExportError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'CollectionExportError'
    this.code = code
  }
}

interface RefResolution {
  service: ExportServiceMetadata | null
  missingReason?: ExportCollectionItem['missingReason']
  resolvedText?: string | null
  /** Whether text WAS available but redacted by mayExport gate. */
  redacted?: boolean
}

/**
 * Resolve service metadata for each item by inspecting archived_services rows.
 * A ref belongs to an archived service when either
 *   (a) archive.evidenceRefs includes a ref with matching kind + id, or
 *   (b) archive_chunks includes a chunk whose sourceRecordId matches ref.id
 *       (fallback for chunks that were projected without embedded refs).
 * When both fail the item is marked `evidence_deleted` unless the archive row
 * itself is gone (then `archive_missing`).
 */
function resolveItems(
  items: readonly ArchiveCollectionItem[],
  scope: ExportScope
): Map<string, RefResolution> {
  const db = getDb()
  const out = new Map<string, RefResolution>()
  if (items.length === 0) return out

  const archiveRows = db.select().from(archivedServices).all()
  const archives: ArchivedService[] = []
  for (const row of archiveRows) {
    try {
      archives.push(parseArchivedServiceForwardCompat(JSON.parse(row.payloadJson)))
    } catch {
      /* skip corrupt rows — never invent metadata */
    }
  }
  const runsById = new Map(
    db
      .select()
      .from(serviceRuns)
      .all()
      .map((row) => [row.id, row])
  )

  for (const item of items) {
    const owner = archives.find((archive) =>
      archive.evidenceRefs.some((ref) => ref.kind === item.ref.kind && ref.id === item.ref.id)
    )
    if (owner) {
      const run = runsById.get(owner.serviceRunId) ?? null
      const meta = metadataFor(owner, run)
      const resolution: RefResolution = { service: meta }
      if (scope === 'self_contained') {
        if (!owner.visibility.mayExport) {
          resolution.resolvedText = null
          resolution.redacted = true
        } else {
          resolution.resolvedText = resolveEvidenceText(item.ref.kind, item.ref.id)
        }
      }
      out.set(item.id, resolution)
      continue
    }

    // Fallback: locate service via archive_chunks source_record_id (chunk-only
    // projection). Chunk presence means the evidence is still indexed — do not
    // mark `evidence_deleted`.
    const chunkHit = findArchiveViaChunk(archives, item.ref.id)
    if (chunkHit) {
      const meta = metadataFor(
        chunkHit.archive,
        runsById.get(chunkHit.archive.serviceRunId) ?? null
      )
      const resolution: RefResolution = { service: meta }
      if (scope === 'self_contained') {
        if (!chunkHit.archive.visibility.mayExport) {
          resolution.resolvedText = null
          resolution.redacted = true
        } else {
          resolution.resolvedText =
            resolveEvidenceText(item.ref.kind, item.ref.id) ?? chunkHit.chunkText ?? null
        }
      }
      out.set(item.id, resolution)
      continue
    }

    out.set(item.id, {
      service: null,
      missingReason: 'archive_missing',
      ...(scope === 'self_contained' ? { resolvedText: null } : {})
    })
  }
  return out
}

function findArchiveViaChunk(
  archives: readonly ArchivedService[],
  refId: string
): { archive: ArchivedService; chunkText: string | null } | null {
  const db = getDb()
  const chunk = db
    .select({
      serviceRunId: archiveChunks.serviceRunId,
      text: archiveChunks.text
    })
    .from(archiveChunks)
    .where(eq(archiveChunks.sourceRecordId, refId))
    .get()
  if (!chunk) return null
  const archive = archives.find((entry) => entry.serviceRunId === chunk.serviceRunId)
  return archive ? { archive, chunkText: chunk.text ?? null } : null
}

function metadataFor(
  archive: ArchivedService,
  run: typeof serviceRuns.$inferSelect | null
): ExportServiceMetadata {
  return {
    serviceRunId: archive.serviceRunId,
    title: run?.title ?? null,
    startedAt: run?.startedAt ? new Date(run.startedAt).toISOString() : null,
    endedAt: run?.endedAt ? new Date(run.endedAt).toISOString() : null,
    lifecycleState: archive.lifecycleState,
    deletionGeneration: archive.deletionGeneration,
    sourceHashes: archive.provenance?.sourceHashes ?? {}
  }
}

/**
 * Best-effort text resolver for self-contained exports. Only implemented for
 * ref kinds whose factual text lives in a single row (transcript segments
 * today). Other kinds fall back to `null` — the export marks them explicitly
 * rather than inventing prose.
 */
function resolveEvidenceText(kind: string, id: string): string | null {
  const db = getDb()
  if (kind === 'transcript_segment') {
    const row = db
      .select({ text: transcriptSegments.text })
      .from(transcriptSegments)
      .where(eq(transcriptSegments.id, id))
      .get()
    return row?.text ?? null
  }
  return null
}

function slugify(name: string): string {
  const trimmed = name.trim().toLowerCase()
  const slug = trimmed.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug.length > 0 ? slug.slice(0, 64) : 'collection'
}

export function exportArchiveCollection(input: ExportCollectionInput): ExportCollectionResult {
  const collection = getArchiveCollection(input.collectionId)
  if (!collection) {
    throw new CollectionExportError('not_found', 'Collection not found.')
  }
  const items = listArchiveCollectionItems(collection.id)
  const resolutions = resolveItems(items, input.scope)
  const savedQuery: SavedArchiveQuery | null = input.savedQueryId
    ? getSavedArchiveQuery(input.savedQueryId)
    : null

  const manifest = buildCollectionExportManifest({
    collection,
    items,
    resolutions,
    scope: input.scope,
    exportedAt: new Date().toISOString(),
    savedQuery: savedQuery
      ? {
          id: savedQuery.id,
          name: savedQuery.name,
          text: savedQuery.text,
          filters: savedQuery.filters
        }
      : null
  })

  const contents =
    input.format === 'markdown'
      ? renderCollectionExportMarkdown(manifest)
      : renderCollectionExportJson(manifest)
  const extension = input.format === 'markdown' ? 'md' : 'json'
  const mimeType = input.format === 'markdown' ? 'text/markdown' : 'application/json'
  const scopeTag = input.scope === 'self_contained' ? 'self-contained' : 'reference-only'
  const filename = `archive-collection-${slugify(collection.name)}-${scopeTag}.${extension}`

  let privateTextRedacted = 0
  for (const resolution of resolutions.values()) {
    if (resolution.redacted) privateTextRedacted += 1
  }

  return {
    collection,
    manifest,
    filename,
    mimeType,
    contents,
    missingRefCount: manifest.missingRefCount,
    privateTextRedacted
  }
}
