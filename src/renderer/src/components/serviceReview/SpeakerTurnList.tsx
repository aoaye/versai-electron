import { GROUP_LABEL, GROUP_COLOUR } from './speakerDisplay'
import React, { useMemo } from 'react'
import type { RowComponentProps } from 'react-window'
import { VirtualList } from '../ui/VirtualList'
import { Button } from '../ui'
import type { SpeakerCluster, SpeakerTurn } from '../../../../shared/speakerDiarization'
import type { ServiceParticipant, SpeakerAssignment } from '../../../../shared/speakerIdentity'
import { resolveTurnEffectiveAssignment } from '../../../../shared/speakerIdentity/currentAssignments'
import {
  findClusterIndex,
  formatSpeakerClusterLabel,
  speakerClusterColour
} from './speakerClusterColour'
import { formatServiceUs as formatUs } from '../../../../shared/timeFormat'

interface RowProps {
  items: SpeakerTurn[]
  clusters: SpeakerCluster[]
  assignments: SpeakerAssignment[]
  participants: ServiceParticipant[]
  selectedTurnId: string | null
  onSelectTurn: (turn: SpeakerTurn) => void
}

function TurnRow({
  index,
  style,
  items,
  clusters,
  assignments,
  participants,
  selectedTurnId,
  onSelectTurn
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const turn = items[index]
  if (!turn) return null
  const clusterIdx = findClusterIndex(clusters, turn.speakerClusterId)
  const colour = turn.overlap
    ? GROUP_COLOUR
    : clusterIdx >= 0
      ? speakerClusterColour(clusterIdx)
      : 'transparent'
  const cluster = clusterIdx >= 0 ? clusters[clusterIdx] : null

  const effective = resolveTurnEffectiveAssignment(assignments, {
    id: turn.id,
    speakerClusterId: turn.speakerClusterId
  })
  const participant = effective
    ? (participants.find((p) => p.id === effective.serviceParticipantId) ?? null)
    : null

  const label = turn.overlap
    ? GROUP_LABEL
    : (participant?.displayLabel ??
      (cluster ? formatSpeakerClusterLabel(cluster.label) : 'unknown'))
  const selected = selectedTurnId === turn.id
  const isReviewerEdit = turn.source === 'reviewer'
  const confidenceUnknown = turn.confidence == null

  return (
    <div style={style} className="px-2xs">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid={`speaker-turn-row-${turn.id}`}
        aria-pressed={selected}
        aria-label={`Turn ${formatUs(turn.startServiceUs)} to ${formatUs(turn.endServiceUs)}, ${label}${turn.overlap ? ', overlapping' : ''}${confidenceUnknown ? ', confidence unknown' : ''}${turn.stale ? ', stale' : ''}`}
        onClick={() => onSelectTurn(turn)}
        className={[
          'flex h-[calc(100%-2px)] w-full items-center gap-2xs rounded-sm border px-2xs text-left',
          selected
            ? 'border-action-primary bg-action-primary/10'
            : 'border-transparent hover:border-border-subtle hover:bg-background-elevated',
          turn.stale ? 'opacity-60' : ''
        ].join(' ')}
      >
        <span
          aria-hidden
          className="inline-block h-4 w-1 shrink-0 rounded-sm"
          style={{ backgroundColor: colour }}
        />
        <span className="w-10 shrink-0 tabular-nums text-[9px] text-text-muted">
          {formatUs(turn.startServiceUs)}
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-text-primary">
          {label}
          {turn.transcriptSegmentIds.length > 0 ? (
            <span className="ml-2xs text-text-muted">· {turn.transcriptSegmentIds.length} seg</span>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-[3px] text-[8px] uppercase tracking-wide">
          {turn.overlap ? (
            <span
              className="rounded-sm border border-action-warning/40 bg-action-warning/10 px-[3px] py-[1px] text-action-warning"
              data-testid={`speaker-turn-badge-overlap-${turn.id}`}
            >
              overlap
            </span>
          ) : null}
          {confidenceUnknown ? (
            <span
              className="rounded-sm border border-border-subtle px-[3px] py-[1px] text-text-muted"
              data-testid={`speaker-turn-badge-confidence-${turn.id}`}
            >
              ?
            </span>
          ) : null}
          {turn.stale ? (
            <span
              className="rounded-sm border border-action-danger/40 bg-action-danger/10 px-[3px] py-[1px] text-action-danger"
              data-testid={`speaker-turn-badge-stale-${turn.id}`}
            >
              stale
            </span>
          ) : null}
          {isReviewerEdit ? (
            <span
              className="rounded-sm border border-action-primary/40 bg-action-primary/10 px-[3px] py-[1px] text-action-primary"
              data-testid={`speaker-turn-badge-reviewer-${turn.id}`}
            >
              rev
            </span>
          ) : null}
        </span>
      </Button>
    </div>
  )
}

export interface SpeakerTurnListProps {
  turns: SpeakerTurn[]
  clusters: SpeakerCluster[]
  assignments: SpeakerAssignment[]
  participants: ServiceParticipant[]
  selectedTurnId: string | null
  onSelectTurn: (turn: SpeakerTurn) => void
  /** When true, stale turns are hidden. Default false so history is inspectable. */
  hideStale?: boolean
}

export function SpeakerTurnList({
  turns,
  clusters,
  assignments,
  participants,
  selectedTurnId,
  onSelectTurn,
  hideStale = false
}: SpeakerTurnListProps): React.ReactElement {
  const items = useMemo(
    () => (hideStale ? turns.filter((t) => !t.stale) : turns),
    [turns, hideStale]
  )

  return (
    <section
      className="flex min-h-[100px] flex-1 flex-col overflow-hidden border-b border-border-subtle"
      aria-label="Speaker turns"
      data-testid="speaker-turn-list"
    >
      <header className="shrink-0 border-b border-border-subtle px-xs py-2xs">
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">Turns</h3>
        <p className="text-[9px] text-text-muted">
          {items.length} {items.length === 1 ? 'turn' : 'turns'}
          {turns.length !== items.length ? ` · ${turns.length - items.length} hidden` : ''}
        </p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <p className="p-xs text-[10px] text-text-muted">No speaker turns.</p>
        ) : (
          <VirtualList
            rowCount={items.length}
            rowHeight={30}
            rowProps={{
              items,
              clusters,
              assignments,
              participants,
              selectedTurnId,
              onSelectTurn
            }}
            rowComponent={TurnRow}
            className="h-full w-full"
            defaultHeight={220}
          />
        )}
      </div>
    </section>
  )
}
