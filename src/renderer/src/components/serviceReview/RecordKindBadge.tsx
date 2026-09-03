import React from 'react'
import {
  REVIEW_RECORD_KIND_GLYPH,
  REVIEW_RECORD_KIND_LABEL,
  reviewRecordKindAriaLabel,
  type ReviewRecordKind
} from '../../../../shared/serviceUnderstanding/review/recordKinds'

export interface RecordKindBadgeProps {
  kind: ReviewRecordKind
  className?: string
}

/** Accessible non-colour-only record kind indicator (text + aria-label + glyph). */
export function RecordKindBadge({ kind, className }: RecordKindBadgeProps): React.ReactElement {
  const label = REVIEW_RECORD_KIND_LABEL[kind]
  return (
    <span
      data-testid="record-kind-badge"
      data-kind={kind}
      aria-label={reviewRecordKindAriaLabel(kind)}
      title={label}
      className={[
        'inline-flex items-center gap-[3px] rounded-sm border border-border-subtle',
        'bg-background-elevated px-2xs py-[1px] text-[9px] font-semibold uppercase tracking-wide',
        'text-text-secondary',
        className ?? ''
      ].join(' ')}
    >
      <span aria-hidden className="font-extrabold tabular-nums text-text-muted">
        {REVIEW_RECORD_KIND_GLYPH[kind]}
      </span>
      <span>{label}</span>
    </span>
  )
}
