import { buildSourceDocument } from '../../shared/structuredGeneration/sourceSpans'
import type { SourceAtom } from '../../shared/structuredGeneration/sourceSpans'
import { StructuredGenerationError } from '../../shared/structuredGeneration/errors'
import type { StructuredTaskId } from '../../shared/structuredGeneration/types'
import type { TaxonomySuggestionInput } from '../../shared/structuredGeneration/tasks/taxonomySuggestion'
import type { LyricFormattingInput } from '../../shared/structuredGeneration/tasks/lyricFormatting'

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
  | LyricFormattingInput
  | TaxonomySuggestionInput
  | { document: ReturnType<typeof buildSourceDocument> } {
  if (!raw || typeof raw !== 'object') {
    throw new StructuredGenerationError('INVALID_INPUT', 'Task input must be an object')
  }
  const input = raw as Record<string, unknown>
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
