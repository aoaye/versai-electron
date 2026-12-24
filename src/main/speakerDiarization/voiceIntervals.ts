import { cosineSimilarity, type ClusterCentroidEntry } from './clusterCentroidStore'
import type { SherpaDiarizationSegment } from './sherpaSpeakerDiarizationRunner'

export interface VoiceInterval {
  startServiceUs: number
  endServiceUs: number
  // Null means simultaneous voices, never an identity.
  speaker: number | null
}

/** Count distinct active voices, including nested spans and repeated detections. */
export function voiceIntervals(
  spans: readonly (Omit<VoiceInterval, 'speaker'> & { speaker: number })[]
): VoiceInterval[] {
  const events = spans
    .flatMap(({ startServiceUs, endServiceUs, speaker }) => [
      { at: startServiceUs, speaker, delta: 1 },
      { at: endServiceUs, speaker, delta: -1 }
    ])
    .sort((a, b) => a.at - b.at)
  const active = new Map<number, number>()
  const intervals: VoiceInterval[] = []
  let previous = 0
  for (const { at, speaker, delta } of events) {
    if (at > previous && active.size) {
      const voice = active.size === 1 ? active.keys().next().value! : null
      const last = intervals.at(-1)
      if (last && last.speaker === voice && last.endServiceUs === previous) last.endServiceUs = at
      else intervals.push({ startServiceUs: previous, endServiceUs: at, speaker: voice })
    }
    const count = (active.get(speaker) ?? 0) + delta
    if (count) active.set(speaker, count)
    else active.delete(speaker)
    previous = at
  }
  return intervals
}

export function clipVoices(
  intervals: VoiceInterval[],
  start: number,
  end: number
): VoiceInterval[] {
  let lo = 0,
    hi = intervals.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (intervals[mid]!.endServiceUs <= start) lo = mid + 1
    else hi = mid
  }
  const result: VoiceInterval[] = []
  for (let i = lo; i < intervals.length; i++) {
    const span = intervals[i]!
    if (span.startServiceUs >= end) break
    result.push({
      ...span,
      startServiceUs: Math.max(start, span.startServiceUs),
      endServiceUs: Math.min(end, span.endServiceUs)
    })
  }
  return result
}

export function soloSamples(
  intervals: VoiceInterval[],
  origin: number
): SherpaDiarizationSegment[] {
  return intervals.flatMap((span) =>
    span.speaker === null
      ? []
      : [
          {
            speaker: span.speaker,
            start: (span.startServiceUs - origin) / 1e6,
            end: (span.endServiceUs - origin) / 1e6
          }
        ]
  )
}

// Only compare short fragments to established voices. Never infer identity
// from duration alone. Cap the extra model work on long recordings.
export function reconcileFragments(
  samples: SherpaDiarizationSegment[],
  extract: (
    spans: SherpaDiarizationSegment[],
    labels: Map<number, string>
  ) => ClusterCentroidEntry[]
): Map<number, number> {
  const totals = new Map<number, number>()
  for (const span of samples)
    totals.set(span.speaker, (totals.get(span.speaker) ?? 0) + span.end - span.start)
  const anchors = [...totals].filter(([, seconds]) => seconds >= 10)
  const fragments = [...totals].filter(([, seconds]) => seconds <= 7)
  const merges = new Map<number, number>()
  if (!anchors.length || !fragments.length || anchors.length + fragments.length > 64) return merges
  const labels = new Map([...anchors, ...fragments].map(([id]) => [id, String(id)]))
  const selected: SherpaDiarizationSegment[] = []
  const counts = new Map<number, number>()
  for (const span of [...samples].sort((a, b) => b.end - b.start - (a.end - a.start))) {
    const count = counts.get(span.speaker) ?? 0
    if (!labels.has(span.speaker) || count >= 2 || span.end - span.start < 0.5) continue
    selected.push({ ...span, end: Math.min(span.end, span.start + 8) })
    counts.set(span.speaker, count + 1)
  }
  const vectors = new Map(extract(selected, labels).map((c) => [Number(c.clusterLabel), c.vector]))
  if (anchors.some(([id]) => !vectors.has(id))) return merges
  for (const [id] of fragments) {
    const v = vectors.get(id)
    if (!v) continue
    const ranked = anchors
      .map(([target]) => ({ target, score: cosineSimilarity(v, vectors.get(target)!) }))
      .sort((a, b) => b.score - a.score)
    const best = ranked[0]!
    if (best.score >= 0.8 && best.score - (ranked[1]?.score ?? 0) >= 0.12)
      merges.set(id, best.target)
  }
  return merges
}
