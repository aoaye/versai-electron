import React from 'react'
import { Button } from '../ui'

export interface SpeakerBulkAcceptBarProps {
  selectedCount: number
  busy: boolean
  onAccept: () => void
  onClear: () => void
}

/**
 * Bulk accept controls surface at the top of the suggestion list. Every
 * suggestion in the bulk still passes through `acceptSuggestion` on the
 * server so the append-only assignment invariant holds.
 */
export function SpeakerBulkAcceptBar({
  selectedCount,
  busy,
  onAccept,
  onClear
}: SpeakerBulkAcceptBarProps): React.ReactElement | null {
  if (selectedCount === 0) return null
  return (
    <div
      className="flex items-center justify-between gap-2xs rounded-sm border border-action-primary/40 bg-action-primary/10 px-xs py-2xs text-[10px] text-text-primary"
      data-testid="speaker-bulk-accept-bar"
      role="status"
      aria-live="polite"
    >
      <span>
        {selectedCount} suggestion{selectedCount === 1 ? '' : 's'} selected
      </span>
      <div className="flex gap-2xs">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          className="h-5 px-2xs text-[9px]"
          onClick={onClear}
          aria-label="Clear bulk selection"
          data-testid="speaker-bulk-clear"
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={busy}
          className="h-5 px-2xs text-[9px]"
          onClick={onAccept}
          aria-label={`Accept ${selectedCount} suggestions`}
          data-testid="speaker-bulk-accept"
        >
          Accept selected
        </Button>
      </div>
    </div>
  )
}
