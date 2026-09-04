import React from 'react'
import type {
  Person,
  ServiceParticipant,
  SpeakerSuggestion,
  SuggestionRejectReason
} from '../../../../shared/speakerIdentity'
import { Button } from '../ui'

export interface SpeakerSuggestionRowProps {
  suggestion: SpeakerSuggestion
  person: Person | null
  /** Participant already representing the suggested person, if any (chosen by store). */
  candidateParticipant: ServiceParticipant | null
  busy: boolean
  onAccept?: () => void
  onReject?: (reason: SuggestionRejectReason) => void
  selected?: boolean
  onToggleSelect?: (suggestionId: string, selected: boolean) => void
}

/**
 * One suggestion row. Visual distinction:
 *   - PENDING: primary-tinted border, accept + reject actions enabled
 *   - STALE:   muted border, reject-only (accept forbidden by repo)
 *   - ACCEPTED/REJECTED: informational, no actions
 * The row is intentionally not styled the same as an accepted assignment —
 * the design brief prohibits confusing suggestions with confirmed identity.
 */
export function SpeakerSuggestionRow({
  suggestion,
  person,
  candidateParticipant,
  busy,
  onAccept,
  onReject,
  selected = false,
  onToggleSelect
}: SpeakerSuggestionRowProps): React.ReactElement {
  const isPending = suggestion.status === 'PENDING'
  const isStale = suggestion.status === 'STALE'
  const canAccept = isPending && !!candidateParticipant && !!onAccept
  const canReject = isPending || isStale

  const statusBadgeClass = isPending
    ? 'border-action-primary/40 bg-action-primary/10 text-action-primary'
    : isStale
      ? 'border-action-warning/40 bg-action-warning/10 text-action-warning'
      : suggestion.status === 'ACCEPTED'
        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
        : 'border-border-subtle text-text-muted'

  return (
    <div
      className={[
        'flex flex-wrap items-center gap-2xs rounded-sm border border-dashed px-xs py-2xs text-[10px]',
        isPending
          ? 'border-action-primary/40 bg-action-primary/[0.03]'
          : isStale
            ? 'border-action-warning/40 bg-action-warning/[0.03]'
            : 'border-border-subtle'
      ].join(' ')}
      data-testid={`speaker-suggestion-${suggestion.id}`}
      role="group"
      aria-label={`Suggestion for cluster ${suggestion.speakerClusterId.slice(0, 8)}, status ${suggestion.status}`}
    >
      {onToggleSelect && isPending ? (
        // eslint-disable-next-line no-restricted-syntax -- vrs-278: native checkbox for compact bulk selection
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => onToggleSelect(suggestion.id, e.target.checked)}
          disabled={busy || !candidateParticipant}
          aria-label={`Select suggestion ${suggestion.id} for bulk accept`}
          data-testid={`speaker-suggestion-bulk-check-${suggestion.id}`}
          className="h-3 w-3"
        />
      ) : null}
      <span
        className={`shrink-0 rounded-sm border px-[3px] py-[1px] text-[8px] uppercase tracking-wide ${statusBadgeClass}`}
      >
        {suggestion.status}
      </span>
      <span className="min-w-0 flex-1 truncate text-text-primary">
        <span className="font-medium">Suggested:</span>{' '}
        {person ? person.displayName : 'Unknown person'}{' '}
        <span className="text-text-muted">
          · origin {suggestion.origin}
          {suggestion.confidence != null ? ` · ${(suggestion.confidence * 100).toFixed(0)}%` : ''}
        </span>
      </span>
      {canAccept ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          className="h-5 px-2xs text-[9px]"
          aria-label={`Accept suggestion for ${person?.displayName ?? 'unknown person'}`}
          onClick={onAccept}
          data-testid={`speaker-suggestion-accept-${suggestion.id}`}
        >
          Accept
        </Button>
      ) : isPending && !candidateParticipant ? (
        <span
          className="text-[9px] text-text-muted"
          data-testid={`speaker-suggestion-blocked-${suggestion.id}`}
        >
          Needs a linked participant first
        </span>
      ) : null}
      {canReject && onReject ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          className="h-5 px-2xs text-[9px]"
          aria-label={`Reject suggestion for ${person?.displayName ?? 'unknown person'}`}
          onClick={() => onReject('wrong_person')}
          data-testid={`speaker-suggestion-reject-${suggestion.id}`}
        >
          Reject
        </Button>
      ) : null}
    </div>
  )
}
