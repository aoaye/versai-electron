/**
 * Deterministic archive chunker (VRS-269).
 * Stable ids from structural identity; content/model hashes for incremental skip.
 */

import { createHash } from 'node:crypto'
import { normalizeVerseText, toSearchText } from '../textNormalization'
import {
  ARCHIVE_CHUNK_PROFILE_VERSION,
  type ArchiveChunk,
  type ArchiveSourceDocument,
  type ArchiveSourceKey
} from './ingestTypes'
import {
  ARCHIVE_RETRIEVAL_SELECTED_PROFILE,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY
} from './archiveRetrievalProfile'

/** Soft max characters per chunk — keeps FTS rows bounded without splitting mid-token. */
export const ARCHIVE_CHUNK_MAX_CHARS = 1_200

export function hashArchiveText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function archiveModelHash(
  modelId: string = ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin
): string {
  return hashArchiveText(
    `${modelId}:${ARCHIVE_CHUNK_PROFILE_VERSION}:${ARCHIVE_RETRIEVAL_SELECTED_PROFILE.version}`
  )
}

export function stableArchiveChunkId(input: {
  sourceKey: ArchiveSourceKey
  serviceRunId: string
  sourceRecordId: string
  ordinal: number
}): string {
  return `archive:${input.sourceKey}:${input.serviceRunId}:${input.sourceRecordId}:${input.ordinal}`
}

function splitIntoChunks(text: string, maxChars: number): string[] {
  const normalized = normalizeVerseText(text)
  if (!normalized) return []
  if (normalized.length <= maxChars) return [normalized]

  const parts: string[] = []
  const paragraphs = normalized.split(/\n+/).flatMap((p) => p.split(/(?<=[.!?])\s+/))
  let buffer = ''
  for (const part of paragraphs) {
    const piece = part.trim()
    if (!piece) continue
    if (!buffer) {
      buffer = piece
      continue
    }
    if (buffer.length + 1 + piece.length <= maxChars) {
      buffer = `${buffer} ${piece}`
      continue
    }
    parts.push(buffer)
    buffer = piece
  }
  if (buffer) parts.push(buffer)

  // Hard-split any remaining oversize piece on word boundaries.
  const out: string[] = []
  for (const part of parts) {
    if (part.length <= maxChars) {
      out.push(part)
      continue
    }
    const words = part.split(/\s+/)
    let current = ''
    for (const word of words) {
      if (!current) {
        current = word
        continue
      }
      if (current.length + 1 + word.length <= maxChars) {
        current = `${current} ${word}`
      } else {
        out.push(current)
        current = word
      }
    }
    if (current) out.push(current)
  }
  return out
}

export function chunkArchiveDocument(
  serviceRunId: string,
  doc: ArchiveSourceDocument,
  options?: { modelId?: string; maxChars?: number }
): ArchiveChunk[] {
  const maxChars = options?.maxChars ?? ARCHIVE_CHUNK_MAX_CHARS
  const modelHash = archiveModelHash(options?.modelId)
  const pieces = splitIntoChunks(doc.text, maxChars)
  return pieces.map((text, ordinal) => {
    const contentHash = hashArchiveText(text)
    return {
      id: stableArchiveChunkId({
        sourceKey: doc.sourceKey,
        serviceRunId,
        sourceRecordId: doc.sourceRecordId,
        ordinal
      }),
      sourceKey: doc.sourceKey,
      sourceRecordId: doc.sourceRecordId,
      ordinal,
      text,
      searchText: toSearchText(text),
      contentHash,
      modelHash,
      metadata: {
        sourceHash: doc.sourceHash,
        ...(doc.metadata ?? {})
      }
    }
  })
}

export function chunkArchiveDocuments(
  serviceRunId: string,
  docs: readonly ArchiveSourceDocument[],
  options?: { modelId?: string; maxChars?: number }
): ArchiveChunk[] {
  return docs.flatMap((doc) => chunkArchiveDocument(serviceRunId, doc, options))
}
