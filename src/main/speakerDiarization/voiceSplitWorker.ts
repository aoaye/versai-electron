import path from 'node:path'
import { computeNormalizedCentroid, cosineSimilarity } from './clusterCentroidStore'
import {
  createSpeakerEmbeddingReader,
  loadDiarizationAudio
} from './sherpaSpeakerDiarizationRunner'
import type { VoiceSplitWorkerInput } from './utilityProtocol'

// Conservative preview gates, not probabilities. Each turn must independently
// match its peers, even without its own contribution to their centroid.
const MAX_CENTER_SIMILARITY = 0.55
const MIN_PEER_SIMILARITY = 0.45
const MIN_MARGIN = 0.15

function partition(vectors: Float32Array[]): number[][] {
  // Seed spherical k-means with the most dissimilar pair. Stable input order
  // breaks ties and bounds the search to at most 128 turns.
  let lowest = Infinity
  let left = vectors[0]!
  let right = vectors[1]!
  for (const [i, a] of vectors.entries()) {
    for (let j = i + 1; j < vectors.length; j++) {
      const b = vectors[j]!
      const similarity = cosineSimilarity(a, b)
      if (similarity < lowest) {
        lowest = similarity
        left = a
        right = b
      }
    }
  }

  const centroid = (indices: number[]): Float32Array | null =>
    computeNormalizedCentroid(indices.map((i) => vectors[i]!))
  let previous: number[] = []
  for (let step = 0; step < 32; step++) {
    const first: number[] = []
    const second: number[] = []
    for (const [i, vector] of vectors.entries()) {
      const group =
        cosineSimilarity(vector, left) >= cosineSimilarity(vector, right) ? first : second
      group.push(i)
    }
    if (!first.length || !second.length) return []
    if (previous.length === first.length && first.every((v, i) => previous[i] === v)) {
      if (
        Math.min(first.length, second.length) < 2 ||
        cosineSimilarity(left, right) > MAX_CENTER_SIMILARITY
      )
        return []
      for (const group of [first, second]) {
        const other = group === first ? right : left
        for (const i of group) {
          const peers = centroid(group.filter((j) => j !== i))
          if (!peers) return []
          const own = cosineSimilarity(vectors[i]!, peers)
          if (own < MIN_PEER_SIMILARITY || own - cosineSimilarity(vectors[i]!, other) < MIN_MARGIN)
            return []
        }
      }
      return first[0] === 0 ? [first, second] : [second, first]
    }
    const a = centroid(first)
    const b = centroid(second)
    if (!a || !b) return []
    left = a
    right = b
    previous = first
  }
  return []
}

/** Utility entry only. Nothing derived from the voice leaves except turn membership. */
export async function splitVoiceTurns(input: VoiceSplitWorkerInput): Promise<string[][]> {
  const { turns, modelPaths, recordingsDir, fileName } = input
  if (
    turns.length < 4 ||
    turns.length > 128 ||
    new Set(turns.map((t) => t.id)).size !== turns.length
  )
    return []
  const audio = await loadDiarizationAudio(path.join(recordingsDir, fileName))
  if (!audio) throw new Error('Recording unavailable')
  const { samples, sampleRate } = audio
  const read = createSpeakerEmbeddingReader(modelPaths.embeddingModel)
  const vectors: Float32Array[] = []
  for (const turn of turns) {
    const start = Math.round(turn.startSeconds * sampleRate)
    const end = Math.round(turn.endSeconds * sampleRate)
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end > samples.length ||
      end - start < 1.5 * sampleRate
    )
      return []
    const segment = samples.subarray(start, end)
    if (!segment.some((value) => Math.abs(value) > 0.001)) return []
    const raw = read(segment, sampleRate)
    if (!raw || (vectors.length && raw.length !== vectors[0]!.length)) return []
    const unit = computeNormalizedCentroid([raw])
    if (!unit) return []
    vectors.push(unit)
  }
  return partition(vectors).map((group) => group.map((i) => turns[i]!.id))
}
