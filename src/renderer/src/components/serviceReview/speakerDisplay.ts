import type { VersaiSpeakerReviewBundle } from '../../../../shared/ipc/versaiApi'
import type { SpeakerCluster, SpeakerTurn } from '../../../../shared/speakerDiarization'
import { resolveCurrentAssignments } from '../../../../shared/speakerIdentity/currentAssignments'
import { formatSpeakerClusterLabel, speakerClusterColour } from './speakerClusterColour'

export const GROUP_LABEL = 'Multiple speakers'
export const GROUP_COLOUR = '#94a3b8'

// Older runs stored the winning cluster even for simultaneous voices.
export function isIndividualVoice(cluster: SpeakerCluster): boolean {
  return cluster.label !== 'cluster_worship_song' && cluster.label !== 'unknown'
}

export function individualClusters(
  clusters: SpeakerCluster[],
  turns: SpeakerTurn[]
): SpeakerCluster[] {
  const groups = new Set<string>()
  const solo = new Set<string>()
  for (const turn of turns) {
    if (!turn.stale && turn.speakerClusterId) {
      const ids = turn.overlap ? groups : solo
      ids.add(turn.speakerClusterId)
    }
  }
  // Keep individual palette indices stable in views that omit non-person entries.
  return clusters
    .filter((c) => !groups.has(c.id) || solo.has(c.id))
    .sort((a, b) => Number(isIndividualVoice(b)) - Number(isIndividualVoice(a)))
}

interface DisplayTurn {
  turn: SpeakerTurn
  label: string
  color: string
  named: boolean
}

export interface SpeakerDisplay {
  clusters: SpeakerCluster[]
  names: Map<string, string>
  labels: Map<string, string>
  identities: Map<string, { assignmentId: string; personId: string | null }>
  turns: DisplayTurn[]
  bySegment: Map<string, DisplayTurn[]>
  hasGroup: boolean
}

export function buildSpeakerDisplay(
  bundle:
    | Pick<VersaiSpeakerReviewBundle, 'clusters' | 'turns' | 'participants' | 'assignments'>
    | null
    | undefined
): SpeakerDisplay {
  const ordered = (bundle?.turns ?? [])
    .filter((t) => !t.stale)
    .sort(
      (a, b) =>
        (a.startServiceUs ?? Infinity) - (b.startServiceUs ?? Infinity) ||
        Number(b.source === 'reviewer') - Number(a.source === 'reviewer')
    )
  // Regeneration can retain a reviewed interval alongside fresh model output.
  // Suppress only covered turns. Adjacent speakers on the same line still count.
  const reviewedUntil = new Map<string, number>()
  const active = ordered.filter((turn) => {
    if (turn.source === 'reviewer') {
      for (const id of turn.transcriptSegmentIds) {
        reviewedUntil.set(id, Math.max(reviewedUntil.get(id) ?? 0, turn.endServiceUs ?? Infinity))
      }
      return true
    }
    const end = turn.endServiceUs ?? Infinity
    return (
      !turn.transcriptSegmentIds.length ||
      turn.transcriptSegmentIds.some((id) => (reviewedUntil.get(id) ?? -Infinity) < end)
    )
  })
  // A manual split can leave a historical cluster with no current turns.
  // Keep the history in storage, never offer that cluster as a review target.
  const occupied = new Set(active.map((t) => t.speakerClusterId))
  const clusters = individualClusters(bundle?.clusters ?? [], active).filter((c) =>
    occupied.has(c.id)
  )
  const indices = new Map(clusters.map((c, i) => [c.id, i]))
  const participants = new Map(bundle?.participants?.map((p) => [p.id, p]))
  const identities: SpeakerDisplay['identities'] = new Map()
  const names = new Map<string, string>()
  const overrides = new Map<string, string>()
  for (const a of resolveCurrentAssignments(bundle?.assignments ?? [])) {
    const participant = participants.get(a.serviceParticipantId)
    const name = participant?.displayLabel
    if (!name) continue
    if (a.scope === 'TURN' && a.speakerTurnId) overrides.set(a.speakerTurnId, name)
    if (a.scope === 'CLUSTER' && a.speakerClusterId) {
      names.set(a.speakerClusterId, name)
      identities.set(a.speakerClusterId, {
        assignmentId: a.id,
        personId: participant.personId ?? null
      })
    }
  }

  // The editable service name stays raw. A stable voice number distinguishes
  // otherwise identical actions and adjacent transcript attributions.
  const labels = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const cluster of clusters) {
    const value = names.get(cluster.id) ?? formatSpeakerClusterLabel(cluster.label)
    labels.set(cluster.id, value)
    const key = value.trim().toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const cluster of clusters) {
    const value = labels.get(cluster.id)!
    if ((counts.get(value.trim().toLowerCase()) ?? 0) > 1 && names.has(cluster.id)) {
      labels.set(cluster.id, value + ' · ' + formatSpeakerClusterLabel(cluster.label))
    }
  }

  const bySegment = new Map<string, DisplayTurn[]>()
  const turns = active.map((turn) => {
    const id = turn.speakerClusterId
    const index = id ? indices.get(id) : undefined
    const name = overrides.get(turn.id) ?? (id && names.has(id) ? labels.get(id) : undefined)
    const display = {
      turn,
      label: turn.overlap
        ? GROUP_LABEL
        : (name ??
          formatSpeakerClusterLabel(index == null ? 'Unknown speaker' : clusters[index]!.label)),
      color: turn.overlap || index == null ? GROUP_COLOUR : speakerClusterColour(index),
      named: !turn.overlap && !!name
    }
    for (const segment of turn.transcriptSegmentIds) {
      const list = bySegment.get(segment)
      if (list) list.push(display)
      else bySegment.set(segment, [display])
    }
    return display
  })
  return {
    clusters,
    names,
    labels,
    identities,
    turns,
    bySegment,
    hasGroup: active.some((t) => t.overlap)
  }
}

// A text segment has no word-level speaker alignment. Keep it intact and list
// successive voices in time order, without repeating adjacent identical labels.
export function segmentSpeakerLabel(display: SpeakerDisplay, id: string): string | null {
  const parts = display.bySegment.get(id)
  if (!parts?.length) return null
  const first = parts[0]!
  if (
    parts.every((p) => !p.named && p.turn.speakerClusterId === first.turn.speakerClusterId) &&
    display.clusters[0]?.label !== 'cluster_worship_song' &&
    !display.hasGroup &&
    display.clusters.length <= 1
  )
    return null
  return parts
    .filter((p, i) => p.label !== parts[i - 1]?.label)
    .map((p) => p.label)
    .join(' → ')
}
