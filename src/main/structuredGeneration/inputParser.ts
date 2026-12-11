import { z } from 'zod'
import {
  ANOMALY_CODES,
  type AnomalyClassificationInput
} from '../../shared/structuredGeneration/tasks/anomalyClassification'
import { buildSourceDocument } from '../../shared/structuredGeneration/sourceSpans'
import type { SourceAtom } from '../../shared/structuredGeneration/sourceSpans'
import { StructuredGenerationError } from '../../shared/structuredGeneration/errors'
import type { StructuredTaskId } from '../../shared/structuredGeneration/types'
import type { TaxonomySuggestionInput } from '../../shared/structuredGeneration/tasks/taxonomySuggestion'
import type { TopicConsolidationInput } from '../../shared/structuredGeneration/tasks/topicConsolidation'
import type { FactExtractionInput } from '../../shared/structuredGeneration/tasks/factExtraction'
import type { NoteChunkDraftInput } from '../../shared/structuredGeneration/tasks/noteChunkDraft'
import type { NoteSermonConsolidateInput } from '../../shared/structuredGeneration/tasks/noteSermonConsolidate'
import type { NoteServiceOrganizeInput } from '../../shared/structuredGeneration/tasks/noteServiceOrganize'
import type { LyricFormattingInput } from '../../shared/structuredGeneration/tasks/lyricFormatting'
import {
  SERMON_TOPIC_TAXONOMY_IDS,
  TOPIC_UNCLASSIFIED
} from '../../shared/serviceUnderstanding/topic/types'

export const anomalyCandidatesSchema = z.array(
  z.object({
    code: z.enum(ANOMALY_CODES),
    sourceSpanIds: z.array(z.string().min(1)),
    hint: z.string()
  })
)

function parseAtoms(raw: unknown): SourceAtom[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new StructuredGenerationError('INVALID_INPUT', 'input.document.atoms is required')
  }
  const atoms: SourceAtom[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      throw new StructuredGenerationError('INVALID_INPUT', 'Invalid source atom')
    }
    const id = (entry as Record<string, unknown>).id
    const text = (entry as Record<string, unknown>).text
    if (typeof id !== 'string' || typeof text !== 'string') {
      throw new StructuredGenerationError('INVALID_INPUT', 'Source atoms require id and text')
    }
    atoms.push({ id, text })
  }
  return atoms
}

export function parseStructuredTaskInput(
  taskId: StructuredTaskId,
  raw: unknown
):
  | import('../../shared/structuredGeneration/tasks/lyricCopyedit').CopyeditInput
  | LyricFormattingInput
  | AnomalyClassificationInput
  | TaxonomySuggestionInput
  | TopicConsolidationInput
  | FactExtractionInput
  | NoteChunkDraftInput
  | NoteSermonConsolidateInput
  | NoteServiceOrganizeInput
  | { document: ReturnType<typeof buildSourceDocument> } {
  if (!raw || typeof raw !== 'object') {
    throw new StructuredGenerationError('INVALID_INPUT', 'Task input must be an object')
  }
  const input = raw as Record<string, unknown>

  if (taskId === 'note-chunk-draft') {
    const packs = input.packs
    if (!Array.isArray(packs)) {
      throw new StructuredGenerationError('INVALID_INPUT', 'note-chunk-draft requires packs: array')
    }
    const sourceHash = input.sourceHash
    if (typeof sourceHash !== 'string' || !sourceHash) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'note-chunk-draft requires sourceHash: string'
      )
    }
    return {
      packs: packs as NoteChunkDraftInput['packs'],
      sourceHash
    }
  }

  if (taskId === 'note-sermon-consolidate') {
    const sourceHash = input.sourceHash
    if (typeof sourceHash !== 'string' || !sourceHash) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'note-sermon-consolidate requires sourceHash: string'
      )
    }
    return {
      chunkSectionIds: Array.isArray(input.chunkSectionIds)
        ? (input.chunkSectionIds as string[])
        : [],
      allowlistedEvidenceIds: Array.isArray(input.allowlistedEvidenceIds)
        ? (input.allowlistedEvidenceIds as string[])
        : [],
      knownFactOccurrenceIds: Array.isArray(input.knownFactOccurrenceIds)
        ? (input.knownFactOccurrenceIds as string[])
        : [],
      sourceHash
    }
  }

  if (taskId === 'note-service-organize') {
    const sourceHash = input.sourceHash
    if (typeof sourceHash !== 'string' || !sourceHash) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'note-service-organize requires sourceHash: string'
      )
    }
    return {
      sermonSectionId:
        typeof input.sermonSectionId === 'string' || input.sermonSectionId === null
          ? (input.sermonSectionId as string | null)
          : null,
      chunkSectionIds: Array.isArray(input.chunkSectionIds)
        ? (input.chunkSectionIds as string[])
        : [],
      allowlistedEvidenceIds: Array.isArray(input.allowlistedEvidenceIds)
        ? (input.allowlistedEvidenceIds as string[])
        : [],
      knownFactOccurrenceIds: Array.isArray(input.knownFactOccurrenceIds)
        ? (input.knownFactOccurrenceIds as string[])
        : [],
      sourceHash
    }
  }

  if (taskId === 'fact-extraction') {
    const windows = input.windows
    if (!Array.isArray(windows)) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'fact-extraction requires windows: array'
      )
    }
    const sourceHash = input.sourceHash
    if (typeof sourceHash !== 'string' || !sourceHash) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'fact-extraction requires sourceHash: string'
      )
    }
    return {
      windows: windows as FactExtractionInput['windows'],
      sourceHash
    }
  }

  if (taskId === 'topic-consolidation') {
    const candidates = input.candidates
    if (!Array.isArray(candidates)) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'topic-consolidation requires candidates: array'
      )
    }
    const sourceHash = input.sourceHash
    if (typeof sourceHash !== 'string' || !sourceHash) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'topic-consolidation requires sourceHash: string'
      )
    }
    const allowed = Array.isArray(input.allowedTaxonomyIds)
      ? (input.allowedTaxonomyIds as string[])
      : [...SERMON_TOPIC_TAXONOMY_IDS, TOPIC_UNCLASSIFIED]
    return {
      candidates: candidates as TopicConsolidationInput['candidates'],
      allowedTaxonomyIds: allowed as TopicConsolidationInput['allowedTaxonomyIds'],
      sourceHash
    }
  }

  const documentRaw = input.document
  if (!documentRaw || typeof documentRaw !== 'object') {
    throw new StructuredGenerationError('INVALID_INPUT', 'input.document is required')
  }
  const docRecord = documentRaw as Record<string, unknown>
  const atoms = parseAtoms(docRecord.atoms)
  const document =
    typeof docRecord.hash === 'string'
      ? { atoms, hash: docRecord.hash }
      : buildSourceDocument(atoms)

  if (taskId === 'anomaly-classification' && input.ambiguousCandidates !== undefined) {
    const candidates = anomalyCandidatesSchema.safeParse(input.ambiguousCandidates)
    if (!candidates.success) {
      throw new StructuredGenerationError('INVALID_INPUT', 'Invalid anomaly candidates')
    }
    return { document, ambiguousCandidates: candidates.data }
  }

  if (taskId === 'taxonomy-suggestion') {
    const allowed = input.allowedTaxonomyIds
    if (!Array.isArray(allowed) || allowed.some((entry) => typeof entry !== 'string')) {
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'taxonomy-suggestion requires allowedTaxonomyIds: string[]'
      )
    }
    return { document, allowedTaxonomyIds: allowed }
  }

  if (taskId === 'lyric-copyedit') {
    const glossary = typeof input.glossary === 'string' ? input.glossary : ''
    if (
      document.atoms.length > 12 ||
      document.atoms.reduce((n, a) => n + a.text.length, 0) > 2400 ||
      glossary.length > 700
    )
      throw new StructuredGenerationError(
        'INVALID_INPUT',
        'Review chunk exceeds the lyric editor limit'
      )
    return { document, glossary }
  }
  return { document }
}

export function readSchemaVersion(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null
  const value = (raw as Record<string, unknown>).schemaVersion
  return typeof value === 'number' ? value : null
}

export function readSourceHash(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null
  const value = (raw as Record<string, unknown>).sourceHash
  return typeof value === 'string' ? value : null
}
