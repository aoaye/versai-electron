import {
  serviceUsFromSource,
  sourceFromServiceUs,
  type ClockMappingSegment
} from '../serviceClockMapping'
import { componentsFromAbsoluteFrame } from '../timeCode/smpte'
import type { TimeCodeFrameRate } from '../timeCode/types'

interface ReviewClockOptions {
  startedAt: string | null
  trimStartMs?: number | null
  trimEndMs?: number | null
  recordingOriginUs?: number | null
  recordingSampleRate?: number | null
  clockMappingSegments?: readonly ClockMappingSegment[]
}

interface AbsoluteTime {
  absolute: string
  source: 'LTC' | 'MTC' | 'Wall UTC' | 'Unavailable'
  frame: number | null
  frameRate: TimeCodeFrameRate | null
  dropFrame: boolean
}

export interface ReviewClock {
  resolve(serviceUs: number): AbsoluteTime & { relativeMs: number; inWindow: boolean }
  /** Both playback conversions are in original file coordinates, independent of trim. */
  toServiceUs(seconds: number): number
  toSeconds(serviceUs: number): number
}

export function formatReviewFrame(frame: number, rate: TimeCodeFrameRate, drop: boolean): string {
  const { hours, minutes, seconds, frames } = componentsFromAbsoluteFrame(frame, rate, drop)
  return [hours, minutes, seconds, frames].map((n) => String(n).padStart(2, '0')).join(':')
}

const unavailable: AbsoluteTime = {
  source: 'Unavailable',
  absolute: '—',
  frame: null,
  frameRate: null,
  dropFrame: false
}

// Never choose a winning source by DB order when observations overlap.
function uniqueProjection(
  segments: ClockMappingSegment[],
  serviceUs: number
): { segment: ClockMappingSegment; position: number } | null {
  let match: ClockMappingSegment | undefined
  for (const segment of segments) {
    if (serviceUs < segment.observationStartUs) continue
    if (segment.observationEndUs != null && serviceUs >= segment.observationEndUs) continue
    if (match) return null
    match = segment
  }
  if (!match || match.driftEstimate <= -1) return null
  const projected = sourceFromServiceUs([match], match.sourceKind, match.sourceId, serviceUs)
  return projected.ok && Number.isFinite(projected.source)
    ? { segment: match, position: projected.source }
    : null
}

export function createReviewClock(options: ReviewClockOptions): ReviewClock {
  const segments = options.clockMappingSegments ?? []
  const hardware = segments.filter(
    (s) => s.sourceKind === 'LTC_FRAME' || s.sourceKind === 'MTC_FRAME'
  )
  const wall = segments.filter((s) => s.sourceKind === 'WALL_CLOCK')
  const audio = segments.filter((s) => s.sourceKind === 'AUDIO_SAMPLES')
  const sampleRate = options.recordingSampleRate ?? 0
  const origin = options.recordingOriginUs ?? 0
  const start = (options.trimStartMs ?? 0) * 1000
  const end = (options.trimEndMs ?? Infinity) * 1000
  const startedMs = Date.parse(options.startedAt ?? '')
  const audioId = audio[0]?.sourceId
  const mappedAudio =
    audioId &&
    Number.isFinite(sampleRate) &&
    sampleRate > 0 &&
    audio.every((s) => s.sourceId === audioId && s.driftEstimate > -1)

  function absoluteTime(serviceUs: number): AbsoluteTime {
    const mapped = uniqueProjection(hardware, serviceUs)
    if (mapped) {
      const { frameRate, sourceKind } = mapped.segment
      const dropFrame = mapped.segment.dropFrame === true
      const frame = Math.round(mapped.position)
      if (
        (frameRate === 23.976 ||
          frameRate === 24 ||
          frameRate === 25 ||
          frameRate === 29.97 ||
          frameRate === 30) &&
        (!dropFrame || frameRate === 29.97) &&
        Number.isSafeInteger(frame)
      ) {
        return {
          source: sourceKind === 'LTC_FRAME' ? 'LTC' : 'MTC',
          frame,
          frameRate,
          dropFrame,
          absolute: formatReviewFrame(frame, frameRate, dropFrame)
        }
      }
    }

    // UTC at 30 NDF is a display convention, not a claim of hardware or NTP lock.
    const wallMs = uniqueProjection(wall, serviceUs)?.position ?? startedMs + serviceUs / 1000
    if (!Number.isFinite(wallMs)) return unavailable
    const frame = Math.floor(((wallMs % 86_400_000) * 30) / 1000)
    return {
      source: 'Wall UTC',
      frame,
      frameRate: 30,
      dropFrame: false,
      absolute: formatReviewFrame(frame, 30, false)
    }
  }

  return {
    resolve(serviceUs) {
      const valid = Number.isSafeInteger(serviceUs) && serviceUs >= 0
      return {
        relativeMs: valid ? Math.max(0, Math.floor((serviceUs - start) / 1000)) : 0,
        inWindow: valid && serviceUs >= start && serviceUs < end,
        ...(valid ? absoluteTime(serviceUs) : unavailable)
      }
    },
    toServiceUs(seconds) {
      const position = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
      if (mappedAudio) {
        const result = serviceUsFromSource(audio, 'AUDIO_SAMPLES', audioId, position * sampleRate)
        if (result.ok) return result.serviceUs
      }
      return Math.max(0, Math.round(origin + position * 1_000_000))
    },
    toSeconds(serviceUs) {
      if (!Number.isSafeInteger(serviceUs)) return 0
      if (mappedAudio && serviceUs >= 0) {
        const result = sourceFromServiceUs(audio, 'AUDIO_SAMPLES', audioId, serviceUs)
        if (result.ok) return Math.max(0, result.source / sampleRate)
      }
      return Math.max(0, (serviceUs - origin) / 1_000_000)
    }
  }
}
