import type { ServiceEvent } from '../../shared/serviceEvents'
import type { ServiceTimelineSegment } from '../../shared/serviceUnderstanding/timeline'

export interface WorshipTimeSpan {
  readonly startServiceUs: number
  readonly endServiceUs: number
}

export const WORSHIP_CLUSTER_LABEL = 'cluster_worship_song' as const
export const WORSHIP_GUARD_NOTE = 'worship_song_guarded' as const

const INACTIVE_LYRIC_MODES = new Set(['idle', 'stopped', 'off', 'disabled'])

function mergeSpans(raw: readonly WorshipTimeSpan[]): WorshipTimeSpan[] {
  const valid = raw
    .filter(
      (s) =>
        Number.isFinite(s.startServiceUs) &&
        Number.isFinite(s.endServiceUs) &&
        s.endServiceUs > s.startServiceUs
    )
    .sort((a, b) => a.startServiceUs - b.startServiceUs)
  if (valid.length === 0) return []

  const merged: WorshipTimeSpan[] = [valid[0]!]
  for (let i = 1; i < valid.length; i += 1) {
    const cur = valid[i]!
    const prev = merged[merged.length - 1]!
    if (cur.startServiceUs <= prev.endServiceUs) {
      merged[merged.length - 1] = {
        startServiceUs: prev.startServiceUs,
        endServiceUs: Math.max(prev.endServiceUs, cur.endServiceUs)
      }
    } else {
      merged.push(cur)
    }
  }
  return merged
}

/**
 * Extracts merged active song / choir spans (in service-relative microseconds)
 * from recorded service events and projected timeline song resources so
 * multi-singer worship harmonies are excluded from voiceprint clustering.
 */
export function extractActiveSongSpans(
  events: readonly ServiceEvent[],
  timelineSegments: readonly ServiceTimelineSegment[] = []
): WorshipTimeSpan[] {
  const spans: WorshipTimeSpan[] = []

  for (const seg of timelineSegments) {
    for (const res of seg.linkedResources) {
      if (res.kind !== 'song') continue
      const endUs = res.endServiceUs
      if (endUs != null && endUs > res.startServiceUs) {
        spans.push({ startServiceUs: res.startServiceUs, endServiceUs: endUs })
      }
    }
  }

  const ordered = [...events].sort((a, b) => a.startMs - b.startMs || a.sequence - b.sequence)
  let openSongStartUs: number | null = null
  let openLyricStartUs: number | null = null
  let lastClockUs = 0

  for (const event of ordered) {
    const startUs = Math.max(0, Math.round(event.startMs * 1000))
    const endUs =
      event.endMs != null && event.endMs > event.startMs ? Math.round(event.endMs * 1000) : null
    lastClockUs = Math.max(lastClockUs, endUs ?? startUs)

    if (event.eventType === 'SONG_STARTED') {
      if (endUs != null) {
        spans.push({ startServiceUs: startUs, endServiceUs: endUs })
      } else if (openSongStartUs === null) {
        openSongStartUs = startUs
      }
      continue
    }

    if (event.eventType === 'SONG_ENDED') {
      const closeUs = endUs ?? startUs
      if (openSongStartUs !== null) {
        if (closeUs > openSongStartUs) {
          spans.push({ startServiceUs: openSongStartUs, endServiceUs: closeUs })
        }
        openSongStartUs = null
      }
      if (openLyricStartUs !== null) {
        if (closeUs > openLyricStartUs) {
          spans.push({ startServiceUs: openLyricStartUs, endServiceUs: closeUs })
        }
        openLyricStartUs = null
      }
      continue
    }

    if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
      const payload = event.payload as { itemType?: unknown }
      if (payload?.itemType === 'song') {
        if (openSongStartUs === null) openSongStartUs = startUs
      } else {
        if (openSongStartUs !== null) {
          if (startUs > openSongStartUs) {
            spans.push({ startServiceUs: openSongStartUs, endServiceUs: startUs })
          }
          openSongStartUs = null
        }
        if (openLyricStartUs !== null) {
          if (startUs > openLyricStartUs) {
            spans.push({ startServiceUs: openLyricStartUs, endServiceUs: startUs })
          }
          openLyricStartUs = null
        }
      }
      continue
    }

    if (event.eventType === 'LYRIC_TRACKER_STATE_CHANGED') {
      const payload = event.payload as { mode?: unknown }
      const mode = typeof payload?.mode === 'string' ? payload.mode.toLowerCase() : 'idle'
      if (!INACTIVE_LYRIC_MODES.has(mode)) {
        if (openLyricStartUs === null) openLyricStartUs = startUs
      } else if (openLyricStartUs !== null) {
        if (startUs > openLyricStartUs) {
          spans.push({ startServiceUs: openLyricStartUs, endServiceUs: startUs })
        }
        openLyricStartUs = null
      }
      continue
    }

    if (event.eventType === 'SERVICE_ENDED') {
      if (openSongStartUs !== null && startUs > openSongStartUs) {
        spans.push({ startServiceUs: openSongStartUs, endServiceUs: startUs })
      }
      if (openLyricStartUs !== null && startUs > openLyricStartUs) {
        spans.push({ startServiceUs: openLyricStartUs, endServiceUs: startUs })
      }
      openSongStartUs = null
      openLyricStartUs = null
    }
  }

  if (openSongStartUs !== null && lastClockUs > openSongStartUs) {
    spans.push({ startServiceUs: openSongStartUs, endServiceUs: lastClockUs })
  }
  if (openLyricStartUs !== null && lastClockUs > openLyricStartUs) {
    spans.push({ startServiceUs: openLyricStartUs, endServiceUs: lastClockUs })
  }

  return mergeSpans(spans)
}

/**
 * Zeros out PCM samples overlapping active song spans so choir harmonies never
 * produce spurious speaker clusters. Clones by default; pass `inPlace = true`
 * when the caller owns the buffer exclusively.
 */
export function maskWorshipAudio(
  samples: Float32Array,
  sampleRate: number,
  originUs: number,
  spans: readonly WorshipTimeSpan[],
  inPlace = false
): Float32Array {
  const masked = inPlace ? samples : samples.slice()
  if (masked.length === 0 || sampleRate <= 0 || spans.length === 0) {
    return masked
  }

  for (const span of spans) {
    const startIdx = Math.max(
      0,
      Math.floor(((span.startServiceUs - originUs) / 1_000_000) * sampleRate)
    )
    const endIdx = Math.min(
      masked.length,
      Math.ceil(((span.endServiceUs - originUs) / 1_000_000) * sampleRate)
    )
    if (endIdx > startIdx) {
      masked.fill(0, startIdx, endIdx)
    }
  }
  return masked
}

/**
 * Returns true when a turn or segment overlaps active worship spans by at
 * least `minOverlapRatio` of its duration.
 */
export function isSpanGuardedAsWorship(
  startServiceUs: number | null,
  endServiceUs: number | null,
  spans: readonly WorshipTimeSpan[],
  minOverlapRatio = 0.5
): boolean {
  if (
    startServiceUs == null ||
    endServiceUs == null ||
    endServiceUs <= startServiceUs ||
    spans.length === 0
  ) {
    return false
  }
  const merged = mergeSpans(spans)
  const duration = endServiceUs - startServiceUs
  let overlap = 0
  for (const span of merged) {
    const start = Math.max(startServiceUs, span.startServiceUs)
    const end = Math.min(endServiceUs, span.endServiceUs)
    if (end > start) overlap += end - start
  }
  return overlap / duration >= minOverlapRatio
}
