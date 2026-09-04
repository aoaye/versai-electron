/**
 * Load Epic 38 archived-service documents for a single ArchiveSourceKey.
 * Used by archive ingest when IPC enqueue does not pass explicit documents.
 */

import * as transcriptRepository from '../../db/repositories/transcriptRepository'
import * as topicDetectionRepository from '../../db/repositories/topicDetectionRepository'
import * as serviceFactsRepository from '../../db/repositories/serviceFactsRepository'
import * as serviceNotesRepository from '../../db/repositories/serviceNotesRepository'
import * as planActualAlignmentRepository from '../../db/repositories/planActualAlignmentRepository'
import * as serviceTimelineRepository from '../../db/repositories/serviceTimelineRepository'
import { type ArchiveSourceDocument, type ArchiveSourceKey } from '../../shared/serviceArchive'
import { hashArchiveText } from '../../shared/serviceArchive/chunker'
import {
  SERMON_TOPIC_TAXONOMY,
  TOPIC_UNCLASSIFIED,
  type TopicTaxonomyId
} from '../../shared/serviceUnderstanding/topic/types'

function topicLabel(taxonomyId: TopicTaxonomyId): string {
  if (taxonomyId === TOPIC_UNCLASSIFIED) return 'Unclassified'
  const entry = SERMON_TOPIC_TAXONOMY.find((t) => t.id === taxonomyId)
  return entry?.label ?? taxonomyId
}

function doc(
  sourceKey: ArchiveSourceKey,
  sourceRecordId: string,
  text: string,
  metadata?: Record<string, unknown>
): ArchiveSourceDocument {
  const trimmed = text.trim()
  return {
    sourceKey,
    sourceRecordId,
    text: trimmed,
    sourceHash: hashArchiveText(trimmed),
    metadata
  }
}

export async function loadArchiveDocumentsForSource(
  serviceRunId: string,
  sourceKey: ArchiveSourceKey
): Promise<ArchiveSourceDocument[]> {
  switch (sourceKey) {
    case 'transcript': {
      const session = await transcriptRepository.getSessionForRun(serviceRunId)
      if (!session) return []
      const segments = await transcriptRepository.listSegments(session.id)
      return segments
        .filter((s) => s.text.trim().length > 0)
        .map((s) =>
          doc('transcript', s.id, s.text, {
            startServiceUs: s.startServiceUs,
            endServiceUs: s.endServiceUs,
            sequence: s.sequence
          })
        )
    }
    case 'topics': {
      const current = await topicDetectionRepository.getCurrentTopicDetection(serviceRunId)
      if (!current) return []
      return current.occurrences.map((o) => {
        const label = topicLabel(o.taxonomyId)
        const notes = o.evidence.notes?.trim() ?? ''
        const text = [label, notes].filter(Boolean).join('\n')
        return doc('topics', o.id, text, {
          taxonomyId: o.taxonomyId,
          // Mirror singular + array keys so ArchiveSearch filters match ingest output.
          topicIds: [o.taxonomyId],
          confidence: o.confidence,
          startServiceUs: o.startServiceUs,
          endServiceUs: o.endServiceUs
        })
      })
    }
    case 'facts': {
      const current = await serviceFactsRepository.getCurrentFactExtraction(serviceRunId)
      if (!current) return []
      return current.occurrences
        .filter((f) => f.status !== 'DISMISSED')
        .map((f) => {
          const parts = [f.payload.label, f.payload.quoteText ?? '', f.payload.notes ?? ''].filter(
            (p) => p.trim().length > 0
          )
          const canonicalIds = (f.payload.canonicalIds ?? []).filter(
            (id): id is string => typeof id === 'string' && id.length > 0
          )
          const resourceId = f.payload.resourceId ?? null
          const isSong = f.kind === 'DISPLAYED_SONG'
          const isScripture = f.kind === 'DISPLAYED_SCRIPTURE' || f.kind === 'MENTIONED_SCRIPTURE'
          return doc('facts', f.id, parts.join('\n'), {
            kind: f.kind,
            status: f.status,
            confidence: f.confidence,
            resourceId,
            canonicalIds,
            // Search-facing keys (VRS-270) — keep singular fields for Epic 38 fidelity.
            scriptureCanonicalIds: isScripture
              ? canonicalIds.length > 0
                ? canonicalIds
                : resourceId
                  ? [resourceId]
                  : []
              : [],
            songResourceIds: isSong && resourceId ? [resourceId] : []
          })
        })
    }
    case 'notes': {
      const version = await serviceNotesRepository.getCurrentNotes(serviceRunId)
      if (!version) return []
      let markdown: string
      try {
        markdown = await serviceNotesRepository.exportMarkdown(serviceRunId)
      } catch {
        return []
      }
      if (!markdown.trim()) return []
      return [
        doc('notes', version.id, markdown, {
          version: version.version
        })
      ]
    }
    case 'plans': {
      const snapshot = await planActualAlignmentRepository.getPlanSnapshot(serviceRunId)
      if (!snapshot) return []
      const text = snapshot.items
        .map((item) => item.title.trim())
        .filter((t) => t.length > 0)
        .join('\n')
      if (!text.trim()) return []
      return [doc('plans', snapshot.id, text, { itemCount: snapshot.items.length })]
    }
    case 'timelines': {
      const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
      if (!timeline) return []
      return timeline.segments.map((s) => {
        const label = s.phase ?? s.kind
        const text = [label, `confidence=${s.confidence ?? 'n/a'}`].join('\n')
        return doc('timelines', s.id, text, {
          kind: s.kind,
          phase: s.phase,
          startServiceUs: s.startServiceUs,
          endServiceUs: s.endServiceUs
        })
      })
    }
    default: {
      const _exhaustive: never = sourceKey
      void _exhaustive
      return []
    }
  }
}
