/**
 * Accessible record-kind vocabulary for Service Review (VRS-226).
 * Labels must never rely on colour alone — pair with text + aria-label.
 */

export const REVIEW_RECORD_KINDS = [
  'factual',
  'interpreted',
  'synthesized',
  'draft',
  'confirmed'
] as const

export type ReviewRecordKind = (typeof REVIEW_RECORD_KINDS)[number]

export const REVIEW_RECORD_KIND_LABEL: Record<ReviewRecordKind, string> = {
  factual: 'Factual',
  interpreted: 'Interpreted',
  synthesized: 'Synthesized',
  draft: 'Draft',
  confirmed: 'Confirmed'
}

export function reviewRecordKindAriaLabel(kind: ReviewRecordKind): string {
  return `Record kind: ${REVIEW_RECORD_KIND_LABEL[kind]}`
}

/** Optional short glyph for non-colour differentiation (screen readers use aria-label). */
export const REVIEW_RECORD_KIND_GLYPH: Record<ReviewRecordKind, string> = {
  factual: 'F',
  interpreted: 'I',
  synthesized: 'S',
  draft: 'D',
  confirmed: 'C'
}
