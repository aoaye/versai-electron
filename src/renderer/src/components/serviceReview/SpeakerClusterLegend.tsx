import React from 'react'
import type { SpeakerCluster } from '../../../../shared/speakerDiarization'
import type { ServiceParticipant, SpeakerAssignment } from '../../../../shared/speakerIdentity'
import { resolveClusterAssignment } from '../../../../shared/speakerIdentity/currentAssignments'
import { Button } from '../ui'
import { formatSpeakerClusterLabel, speakerClusterColour } from './speakerClusterColour'

export interface SpeakerClusterLegendProps {
  clusters: SpeakerCluster[]
  assignments: SpeakerAssignment[]
  participants: ServiceParticipant[]
  selectedClusterId: string | null
  onSelectCluster?: (clusterId: string) => void
}

export function SpeakerClusterLegend({
  clusters,
  assignments,
  participants,
  selectedClusterId,
  onSelectCluster
}: SpeakerClusterLegendProps): React.ReactElement {
  const participantById = new Map(participants.map((p) => [p.id, p]))

  if (clusters.length === 0) {
    return (
      <div
        className="border-b border-border-subtle px-xs py-2xs text-[9px] text-text-muted"
        data-testid="speaker-cluster-legend-empty"
      >
        No anonymous clusters — diarization has not run for this service.
      </div>
    )
  }

  return (
    <div
      className="flex shrink-0 flex-wrap items-center gap-2xs border-b border-border-subtle px-xs py-2xs"
      role="list"
      aria-label="Anonymous speaker clusters"
      data-testid="speaker-cluster-legend"
    >
      {clusters.map((cluster, index) => {
        const assignment = resolveClusterAssignment(assignments, cluster.id)
        const participant = assignment
          ? (participantById.get(assignment.serviceParticipantId) ?? null)
          : null
        const displayClusterLabel = formatSpeakerClusterLabel(cluster.label)
        const humanLabel = participant?.displayLabel ?? displayClusterLabel
        const selected = selectedClusterId === cluster.id
        const colour = speakerClusterColour(index)
        return (
          <Button
            key={cluster.id}
            type="button"
            variant="ghost"
            size="sm"
            role="listitem"
            aria-pressed={selected}
            aria-label={`Cluster ${index + 1}: ${displayClusterLabel}${participant ? ` assigned to ${participant.displayLabel}` : ' unassigned'} (${cluster.sourceTurnCount} turns)`}
            className={[
              'h-6 gap-2xs rounded-sm border px-2xs text-[9px]',
              selected ? 'border-action-primary bg-action-primary/10' : 'border-border-subtle'
            ].join(' ')}
            onClick={() => onSelectCluster?.(cluster.id)}
            data-testid={`speaker-cluster-chip-${cluster.id}`}
          >
            <span
              aria-hidden
              className="inline-block h-2 w-2 rounded-sm"
              style={{ backgroundColor: colour }}
            />
            <span className="tabular-nums text-text-muted">#{index + 1}</span>
            <span className="font-medium text-text-primary">{humanLabel}</span>
            <span className="text-text-muted">· {cluster.sourceTurnCount}</span>
          </Button>
        )
      })}
    </div>
  )
}
