import {
  invalidateAudioTopologyForRemap,
  isTopologyStale,
  mergeOperatorChannelEdits,
  parseAudioTopologyJson,
  serializeAudioTopology,
  type AudioTopology
} from '../../shared/audioTopology'
import type { MediaMetadata } from '../../media/ffmpegService'

export interface TopologyPersistFields {
  audioTopologyJson: string | null
  contentFingerprint: string | null
  audioProbeError: string | null
}

/**
 * Decide topology JSON + fingerprint to store after a probe.
 * When the content fingerprint changes, replace topology and mark remap needed.
 */
export function topologyFieldsFromProbe(
  metadata: MediaMetadata,
  previousTopologyJson: string | null | undefined,
  previousFingerprint: string | null | undefined
): TopologyPersistFields {
  const fingerprint = metadata.contentFingerprint
  const previous = parseAudioTopologyJson(previousTopologyJson ?? null)
  const stale = isTopologyStale(previousFingerprint, fingerprint)
  const probeError = metadata.audioProbeError ?? null

  if (!metadata.audioTopology) {
    return {
      audioTopologyJson: null,
      contentFingerprint: fingerprint,
      audioProbeError: probeError
    }
  }

  let topology: AudioTopology = metadata.audioTopology
  if (stale && previous) {
    topology = invalidateAudioTopologyForRemap(topology)
  } else if (!stale && previous) {
    topology = mergeOperatorChannelEdits(topology, previous)
  }

  return {
    audioTopologyJson: serializeAudioTopology(topology),
    contentFingerprint: fingerprint,
    audioProbeError: probeError
  }
}
