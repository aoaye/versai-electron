import type { SourceDocument } from '../sourceSpans'
import { buildSourceDocument } from '../sourceSpans'
import type { StructuredTask, ValidationResult } from '../types'
import { validateDisplayPolishDiff } from '../../transcription/transcriptPolishDiffGuard'

export const TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION = '1.0.0'
export const TRANSCRIPT_DISPLAY_POLISH_SCHEMA_VERSION = 1 as const

export interface TranscriptDisplayPolishInput {
  document: SourceDocument
}

export interface TranscriptDisplayPolishProposal {
  schemaVersion: typeof TRANSCRIPT_DISPLAY_POLISH_SCHEMA_VERSION
  sourceHash: string
  taskVersion: string
  polishedText: string
}

export function createTranscriptDisplayPolishInput(rawText: string): TranscriptDisplayPolishInput {
  return {
    document: buildSourceDocument([{ id: 'u-1', text: rawText }])
  }
}

export function validateTranscriptDisplayPolishProposal(
  input: TranscriptDisplayPolishInput,
  raw: unknown
): ValidationResult<TranscriptDisplayPolishProposal> {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: ['Output is not an object'] }
  }
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== TRANSCRIPT_DISPLAY_POLISH_SCHEMA_VERSION) {
    errors.push('schemaVersion mismatch')
  }
  if (o.sourceHash !== input.document.hash) {
    errors.push('sourceHash mismatch')
  }
  if (o.taskVersion !== TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION) {
    errors.push('taskVersion mismatch')
  }
  if (typeof o.polishedText !== 'string' || !o.polishedText.trim()) {
    return { ok: false, errors: [...errors, 'polishedText required'] }
  }

  const rawText = input.document.atoms.map((a) => a.text).join(' ')
  const diffCheck = validateDisplayPolishDiff(rawText, o.polishedText)
  if (!diffCheck.ok) {
    errors.push(...diffCheck.errors)
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }
  return {
    ok: true,
    value: {
      schemaVersion: TRANSCRIPT_DISPLAY_POLISH_SCHEMA_VERSION,
      sourceHash: input.document.hash,
      taskVersion: TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION,
      polishedText: o.polishedText.trim()
    },
    errors: []
  }
}

export const transcriptDisplayPolishTask: StructuredTask<
  TranscriptDisplayPolishInput,
  TranscriptDisplayPolishProposal
> = {
  id: 'transcript-display-polish',
  version: TRANSCRIPT_DISPLAY_POLISH_TASK_VERSION,
  limits: { maxInputTokens: 512, maxOutputTokens: 256, timeoutMs: 4_000 },
  buildPrompt: (input) => {
    const rawText = input.document.atoms.map((a) => a.text).join(' ')
    return {
      system:
        'Polish live worship transcript display text only. Return JSON with schemaVersion=1, taskVersion="1.0.0", sourceHash matching the input, and polishedText. Copy the transcript in its original word order. Prefer capitalization and punctuation. Preserve every spoken word unless correcting a clear homophone or removing a leftover parenthetical fragment. Never alter numbers, scripture references, Bible book names, or sentence meaning.',
      user: `Source hash: ${input.document.hash}\nTranscript:\n${rawText}`
    }
  },
  validate: validateTranscriptDisplayPolishProposal
}
