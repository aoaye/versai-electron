import type { NoteFactOccurrence, ServiceNoteDocument } from './types'

export interface NoteValidationResult {
  ok: boolean
  errors: string[]
}

const SCRIPTURE_KINDS = new Set(['DISPLAYED_SCRIPTURE', 'MENTIONED_SCRIPTURE'])
const SONG_KINDS = new Set(['DISPLAYED_SONG'])

export interface ValidateNoteDocumentOptions {
  document: ServiceNoteDocument
  allowlistedEvidenceIds: ReadonlySet<string> | readonly string[]
  facts?: readonly NoteFactOccurrence[]
}

/**
 * Reject missing/out-of-range citations, invented scripture/song lists,
 * and quote text that does not match fact.payload.quoteText.
 */
export function validateNoteDocument(options: ValidateNoteDocumentOptions): NoteValidationResult {
  const { document, facts = [] } = options
  const allow = new Set(
    Array.isArray(options.allowlistedEvidenceIds)
      ? options.allowlistedEvidenceIds
      : [...options.allowlistedEvidenceIds]
  )
  const factsById = new Map(facts.map((f) => [f.id, f]))
  const errors: string[] = []

  if (document.status !== 'DRAFT' && document.status !== 'ACCEPTED') {
    errors.push(`Invalid document status: ${String(document.status)}`)
  }

  for (const section of document.sections) {
    for (const block of section.blocks) {
      if (block.kind === 'claim') {
        if (block.claim.evidenceIds.length === 0) {
          errors.push(`Claim ${block.claim.id} missing evidence citation`)
        }
        for (const evidenceId of block.claim.evidenceIds) {
          if (!allow.has(evidenceId)) {
            errors.push(`Claim ${block.claim.id} cites unknown/stale evidence: ${evidenceId}`)
          }
        }
      }

      if (block.kind === 'factual_list') {
        if (block.factualList.factOccurrenceIds.length === 0) {
          errors.push(`Factual list ${block.factualList.id} is empty`)
          continue
        }
        for (const factId of block.factualList.factOccurrenceIds) {
          const fact = factsById.get(factId)
          if (!fact) {
            errors.push(
              `Factual list ${block.factualList.id} cites unknown fact occurrence: ${factId}`
            )
            continue
          }
          if (block.factualList.listKind === 'scripture' && !SCRIPTURE_KINDS.has(fact.kind)) {
            errors.push(
              `Factual list ${block.factualList.id} scripture entry is not a scripture fact: ${factId}`
            )
          }
          if (block.factualList.listKind === 'song' && !SONG_KINDS.has(fact.kind)) {
            errors.push(
              `Factual list ${block.factualList.id} song entry is not a song fact: ${factId}`
            )
          }
          if (!allow.has(factId)) {
            errors.push(`Factual list ${block.factualList.id} cites out-of-range fact: ${factId}`)
          }
        }
      }

      if (block.kind === 'exact_quote') {
        const fact = factsById.get(block.exactQuote.factOccurrenceId)
        if (!fact) {
          errors.push(
            `Quote ${block.exactQuote.id} cites unknown fact: ${block.exactQuote.factOccurrenceId}`
          )
        } else if (fact.kind !== 'EXACT_QUOTE') {
          errors.push(`Quote ${block.exactQuote.id} fact is not EXACT_QUOTE`)
        } else if (fact.payload.quoteText !== block.exactQuote.quoteText) {
          errors.push(`Quote ${block.exactQuote.id} text must match fact.payload.quoteText exactly`)
        }
        for (const evidenceId of block.exactQuote.evidenceIds) {
          if (!allow.has(evidenceId)) {
            errors.push(`Quote ${block.exactQuote.id} cites unknown evidence: ${evidenceId}`)
          }
        }
      }

      if (block.kind === 'uncertainty' && block.uncertainty.evidenceIds) {
        for (const evidenceId of block.uncertainty.evidenceIds) {
          if (!allow.has(evidenceId)) {
            errors.push(`Uncertainty ${block.uncertainty.id} cites unknown evidence: ${evidenceId}`)
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors }
}
