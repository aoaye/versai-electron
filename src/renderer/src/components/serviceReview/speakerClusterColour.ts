import type { SpeakerCluster } from '../../../../shared/speakerDiarization'

/**
 * Colour palette for anonymous clusters. Colour alone is not sufficient —
 * every chip renders the cluster's index and label so screen readers and
 * colour-blind operators can still tell clusters apart (accessibility AC).
 */
const CLUSTER_COLOURS = [
  '#3b82f6', // blue-500
  '#f97316', // orange-500
  '#10b981', // emerald-500
  '#8b5cf6', // violet-500
  '#ef4444', // red-500
  '#eab308', // yellow-500
  '#06b6d4', // cyan-500
  '#ec4899' // pink-500
]

export function speakerClusterColour(index: number): string {
  return CLUSTER_COLOURS[index % CLUSTER_COLOURS.length]!
}

export function findClusterIndex(clusters: SpeakerCluster[], clusterId: string | null): number {
  if (!clusterId) return -1
  return clusters.findIndex((c) => c.id === clusterId)
}

/**
 * Formats anonymous persisted cluster keys (`speaker_1`, `cluster_worship_song`)
 * into friendly operator labels while leaving `'unknown'` and custom labels intact.
 */
export function formatSpeakerClusterLabel(label: string): string {
  if (label === 'cluster_worship_song') return 'Worship / Song'
  const numbered = /^speaker_(\d+)$/.exec(label)
  if (numbered) return `Speaker ${numbered[1]}`
  return label
}
