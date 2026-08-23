import React from 'react'
import type { SecondaryVerseStatus } from '../../../../shared/scriptureAlignment'

const STATUS_LABEL: Record<Exclude<SecondaryVerseStatus, 'aligned'>, string> = {
  omitted: 'Secondary omitted',
  missing: 'Secondary unavailable',
  merged: 'Merged secondary verse',
  split: 'Split secondary verse'
}

export interface AlignmentStatusChipProps {
  status: SecondaryVerseStatus
}

/** Operator-only hint when secondary alignment is not one-to-one. */
export function AlignmentStatusChip({
  status
}: AlignmentStatusChipProps): React.ReactElement | null {
  if (status === 'aligned') return null
  return (
    <span
      data-testid="alignment-status-chip"
      data-status={status}
      className="inline-flex items-center rounded-full border border-border-subtle bg-background-elevated px-2xs py-[1px] text-[9px] font-medium uppercase tracking-wide text-text-secondary"
    >
      {STATUS_LABEL[status]}
    </span>
  )
}
