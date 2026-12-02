import React, { useMemo, useState } from 'react'
import type { SpeakerCluster, SpeakerTurn } from '../../../../shared/speakerDiarization'
import type {
  Person,
  ServiceParticipant,
  SpeakerAssignment
} from '../../../../shared/speakerIdentity'
import {
  resolveClusterAssignment,
  resolveTurnEffectiveAssignment
} from '../../../../shared/speakerIdentity/currentAssignments'
import { Button, Input } from '../ui'
import { formatSpeakerClusterLabel } from './speakerClusterColour'

export interface SpeakerAssignmentBarProps {
  cluster: SpeakerCluster | null
  turn: SpeakerTurn | null
  participants: ServiceParticipant[]
  persons: Person[]
  assignments: SpeakerAssignment[]
  busy: boolean
  onAssignParticipant?: (participantId: string) => void
  onCreateAnonymousParticipant?: (displayLabel: string) => Promise<ServiceParticipant | null>
  onOpenPersonPicker?: () => void
  onUndo?: () => void
  canUndo: boolean
}

/**
 * Assignment controls for the current selection. Renders the effective
 * assignment (person or anonymous participant) and lets the reviewer pick a
 * different one from the existing participant list, create a fresh anonymous
 * participant inline, or open the Person picker for a person link.
 */
export function SpeakerAssignmentBar({
  cluster,
  turn,
  participants,
  persons,
  assignments,
  busy,
  onAssignParticipant,
  onCreateAnonymousParticipant,
  onOpenPersonPicker,
  onUndo,
  canUndo
}: SpeakerAssignmentBarProps): React.ReactElement {
  const [anonymousLabel, setAnonymousLabel] = useState('')

  const personById = useMemo(() => new Map(persons.map((p) => [p.id, p])), [persons])

  const effective = useMemo(() => {
    if (turn) {
      return resolveTurnEffectiveAssignment(assignments, {
        id: turn.id,
        speakerClusterId: turn.speakerClusterId
      })
    }
    if (cluster) return resolveClusterAssignment(assignments, cluster.id)
    return null
  }, [turn, cluster, assignments])

  const activeParticipant = effective
    ? (participants.find((p) => p.id === effective.serviceParticipantId) ?? null)
    : null
  const activePerson = activeParticipant?.personId
    ? (personById.get(activeParticipant.personId) ?? null)
    : null

  const selectionLabel = turn
    ? `Turn ${turn.id.slice(0, 8)}`
    : cluster
      ? `Cluster ${formatSpeakerClusterLabel(cluster.label)}`
      : null

  if (!selectionLabel) {
    return (
      <section
        className="shrink-0 border-b border-border-subtle px-xs py-2xs text-[9px] text-text-muted"
        data-testid="speaker-assignment-bar-empty"
      >
        Select a turn or cluster to assign.
      </section>
    )
  }

  return (
    <section
      className="shrink-0 space-y-2xs border-b border-border-subtle px-xs py-2xs"
      aria-label="Speaker assignment controls"
      data-testid="speaker-assignment-bar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2xs">
        <div className="min-w-0 flex-1 text-[10px]">
          <p className="truncate font-semibold text-text-primary">{selectionLabel}</p>
          <p className="truncate text-[9px] text-text-muted">
            {activePerson
              ? `Assigned: ${activePerson.displayName}`
              : activeParticipant
                ? `Assigned: ${activeParticipant.displayLabel}`
                : 'Unassigned'}
          </p>
        </div>
        {onUndo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !canUndo}
            className="h-6 text-[9px]"
            aria-label="Undo the last speaker assignment edit"
            data-testid="speaker-undo"
            onClick={onUndo}
          >
            Undo
          </Button>
        ) : null}
      </div>

      {onAssignParticipant && participants.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2xs">
          <span className="text-[9px] uppercase tracking-wide text-text-muted">Assign to</span>
          <label className="sr-only" htmlFor="speaker-assign-participant-select">
            Assign to participant
          </label>
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-278: compact native select for participant assignment; shadcn Select is heavy for a small side-panel picker */}
          <select
            id="speaker-assign-participant-select"
            className="rounded-sm border border-border-subtle bg-background px-2xs py-[2px] text-[10px] text-text-primary"
            disabled={busy}
            value={effective?.serviceParticipantId ?? ''}
            onChange={(e) => {
              const value = e.target.value
              if (value) onAssignParticipant(value)
            }}
            data-testid="speaker-assign-participant-select"
          >
            <option value="">— select —</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayLabel}
                {p.personId ? ` (person)` : ''}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {onCreateAnonymousParticipant ? (
        <div className="flex flex-wrap items-center gap-2xs">
          <label
            className="text-[9px] uppercase tracking-wide text-text-muted"
            htmlFor="speaker-anonymous-label-input"
          >
            Anonymous label
          </label>
          <Input
            id="speaker-anonymous-label-input"
            type="text"
            className="min-w-0 flex-1 px-2xs py-[2px] text-[10px]"
            placeholder="Participant A"
            value={anonymousLabel}
            onChange={(e) => setAnonymousLabel(e.target.value)}
            disabled={busy}
            data-testid="speaker-anonymous-label-input"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || anonymousLabel.trim().length === 0}
            className="h-6 text-[9px]"
            aria-label="Create anonymous participant"
            onClick={async () => {
              const trimmed = anonymousLabel.trim()
              if (!trimmed) return
              const created = await onCreateAnonymousParticipant(trimmed)
              if (created) {
                setAnonymousLabel('')
                onAssignParticipant?.(created.id)
              }
            }}
            data-testid="speaker-create-anonymous"
          >
            Add
          </Button>
        </div>
      ) : null}

      {onOpenPersonPicker ? (
        <div className="flex flex-wrap items-center gap-2xs">
          <span className="text-[9px] uppercase tracking-wide text-text-muted">Person</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            className="h-6 text-[9px]"
            aria-label="Open person picker to link or create a person"
            onClick={onOpenPersonPicker}
            data-testid="speaker-open-person-picker"
          >
            Pick person…
          </Button>
        </div>
      ) : null}
    </section>
  )
}
