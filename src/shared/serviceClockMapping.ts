import { z } from 'zod'
import type { TimelineClockGapInterval } from './serviceUnderstanding/timeline/types'

/**
 * Integer service-relative microseconds.
 * Six hours = 2.16e10 µs fits in Number.MAX_SAFE_INTEGER (~9e15).
 */
export type ServiceTimeUs = number

/** Floor projection of service µs to whole milliseconds (events / UI). */
export type ServiceTimeMs = number

export type ClockSourceKind =
  | 'AUDIO_SAMPLES'
  | 'MEDIA_PTS'
  | 'TRANSCRIPT_MS'
  | 'LTC_FRAME'
  | 'MTC_FRAME'
  | 'WALL_CLOCK'

export type ClockConversionFailureReason = 'GAP' | 'AMBIGUOUS' | 'OUT_OF_RANGE'

export type ClockConversionResult =
  | { ok: true; serviceUs: ServiceTimeUs; uncertaintyUs: ServiceTimeUs }
  | { ok: false; reason: ClockConversionFailureReason }

export type SourceConversionResult =
  | { ok: true; source: number; uncertaintyUs: ServiceTimeUs }
  | { ok: false; reason: ClockConversionFailureReason }

/** Mapping segment schema version (payload contract, not DB migration). */
export const CLOCK_MAPPING_SEGMENT_VERSION = 1 as const

export interface ClockMappingSegment {
  id: string
  serviceRunId: string
  version: typeof CLOCK_MAPPING_SEGMENT_VERSION
  sourceKind: ClockSourceKind
  sourceId: string
  /** Human / wire unit label: samples | pts | ms | frames | wall_ms */
  sourceUnit: string
  sourceAnchor: number
  serviceUsAnchor: ServiceTimeUs
  /** Source units per second (e.g. 90000 for MPEG PTS). */
  rate: number | null
  sampleRate: number | null
  frameRate: number | null
  dropFrame: boolean | null
  offsetUs: ServiceTimeUs
  /** Dimensionless rate correction (e.g. 1e-6 = 1 ppm). */
  driftEstimate: number
  uncertaintyUs: ServiceTimeUs
  observationStartUs: ServiceTimeUs
  /** Null while the segment is open (active). */
  observationEndUs: ServiceTimeUs | null
  /** Mapping quality in [0, 1]. */
  quality: number
  discontinuityReason: string | null
  supersedesSegmentId: string | null
  createdAt: Date
  closedAt: Date | null
}

export type ClockMappingSegmentInput = Omit<
  ClockMappingSegment,
  'id' | 'createdAt' | 'closedAt' | 'observationEndUs'
> & {
  id?: string
  observationEndUs?: ServiceTimeUs | null
  createdAt?: Date
  closedAt?: Date | null
}

export interface ServiceClockSnapshot {
  active: boolean
  runId: string | null
  /** Wall time when the ACTIVE run started (display / archival only). */
  runStartedAtWallMs: number | null
  serviceUs: ServiceTimeUs | null
  serviceMs: ServiceTimeMs | null
}

export const CLOCK_SOURCE_KINDS = [
  'AUDIO_SAMPLES',
  'MEDIA_PTS',
  'TRANSCRIPT_MS',
  'LTC_FRAME',
  'MTC_FRAME',
  'WALL_CLOCK'
] as const satisfies readonly ClockSourceKind[]

export function assertServiceTimeUs(value: number): ServiceTimeUs {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid service time µs: ${value}`)
  }
  return value
}

export function serviceTimeMsFromUs(serviceUs: ServiceTimeUs): ServiceTimeMs {
  return Math.floor(assertServiceTimeUs(serviceUs) / 1000)
}

export function assertServiceTimeMs(value: number): ServiceTimeMs {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid service time ms: ${value}`)
  }
  return value
}

const clockSourceKindSchema = z.enum(CLOCK_SOURCE_KINDS)

export const clockMappingSegmentSchema = z.object({
  id: z.string().min(1),
  serviceRunId: z.string().min(1),
  version: z.literal(CLOCK_MAPPING_SEGMENT_VERSION),
  sourceKind: clockSourceKindSchema,
  sourceId: z.string().min(1),
  sourceUnit: z.string().min(1),
  sourceAnchor: z.number().finite(),
  serviceUsAnchor: z.number().int().nonnegative(),
  rate: z.number().finite().positive().nullable(),
  sampleRate: z.number().finite().positive().nullable(),
  frameRate: z.number().finite().positive().nullable(),
  dropFrame: z.boolean().nullable(),
  offsetUs: z.number().int(),
  driftEstimate: z.number().finite(),
  uncertaintyUs: z.number().int().nonnegative(),
  observationStartUs: z.number().int().nonnegative(),
  observationEndUs: z.number().int().nonnegative().nullable(),
  quality: z.number().min(0).max(1),
  discontinuityReason: z.string().nullable(),
  supersedesSegmentId: z.string().nullable(),
  createdAt: z.coerce.date(),
  closedAt: z.coerce.date().nullable()
})

export const clockMappingSegmentInputSchema = clockMappingSegmentSchema
  .omit({ id: true, createdAt: true, closedAt: true, observationEndUs: true })
  .extend({
    id: z.string().min(1).optional(),
    observationEndUs: z.number().int().nonnegative().nullable().optional(),
    createdAt: z.coerce.date().optional(),
    closedAt: z.coerce.date().nullable().optional()
  })

function sourceDeltaToUs(segment: ClockMappingSegment, sourceDelta: number): number | null {
  const drift = 1 + segment.driftEstimate
  switch (segment.sourceKind) {
    case 'AUDIO_SAMPLES': {
      if (segment.sampleRate == null || segment.sampleRate <= 0) return null
      return (sourceDelta / segment.sampleRate) * 1_000_000 * drift
    }
    case 'TRANSCRIPT_MS':
    case 'WALL_CLOCK':
      return sourceDelta * 1000 * drift
    case 'MEDIA_PTS': {
      if (segment.rate == null || segment.rate <= 0) return null
      return (sourceDelta / segment.rate) * 1_000_000 * drift
    }
    case 'LTC_FRAME':
    case 'MTC_FRAME': {
      if (segment.frameRate == null || segment.frameRate <= 0) return null
      return (sourceDelta / segment.frameRate) * 1_000_000 * drift
    }
    default:
      return null
  }
}

function usDeltaToSource(segment: ClockMappingSegment, usDelta: number): number | null {
  const drift = 1 + segment.driftEstimate
  if (drift === 0) return null
  const corrected = usDelta / drift
  switch (segment.sourceKind) {
    case 'AUDIO_SAMPLES': {
      if (segment.sampleRate == null || segment.sampleRate <= 0) return null
      return (corrected / 1_000_000) * segment.sampleRate
    }
    case 'TRANSCRIPT_MS':
    case 'WALL_CLOCK':
      return corrected / 1000
    case 'MEDIA_PTS': {
      if (segment.rate == null || segment.rate <= 0) return null
      return (corrected / 1_000_000) * segment.rate
    }
    case 'LTC_FRAME':
    case 'MTC_FRAME': {
      if (segment.frameRate == null || segment.frameRate <= 0) return null
      return (corrected / 1_000_000) * segment.frameRate
    }
    default:
      return null
  }
}

function coversServiceUs(segment: ClockMappingSegment, serviceUs: number): boolean {
  // Half-open [observationStartUs, observationEndUs) so discontinuity joins are unambiguous.
  if (serviceUs < segment.observationStartUs) return false
  if (segment.observationEndUs != null && serviceUs >= segment.observationEndUs) return false
  return true
}

function classifyMiss(
  segments: ClockMappingSegment[],
  sourcePosition: number
): ClockConversionFailureReason {
  if (segments.length === 0) return 'GAP'

  const ordered = [...segments].sort((a, b) => a.observationStartUs - b.observationStartUs)
  const earliest = ordered[0]
  if (sourcePosition < earliest.sourceAnchor) {
    return 'OUT_OF_RANGE'
  }

  const latest = ordered[ordered.length - 1]
  if (latest.observationEndUs != null) {
    const endDelta = usDeltaToSource(
      latest,
      latest.observationEndUs - latest.serviceUsAnchor - latest.offsetUs
    )
    if (endDelta != null && sourcePosition >= latest.sourceAnchor + endDelta) {
      return 'OUT_OF_RANGE'
    }
  }

  return 'GAP'
}

/**
 * Convert a source clock position to service µs using the given segments
 * for one source identity. Does not extrapolate outside observation intervals.
 */
export function serviceUsFromSource(
  segments: readonly ClockMappingSegment[],
  sourceKind: ClockSourceKind,
  sourceId: string,
  sourcePosition: number
): ClockConversionResult {
  const matched = segments.filter((s) => s.sourceKind === sourceKind && s.sourceId === sourceId)
  const candidates: Array<{ segment: ClockMappingSegment; serviceUs: number }> = []

  for (const segment of matched) {
    const deltaUs = sourceDeltaToUs(segment, sourcePosition - segment.sourceAnchor)
    if (deltaUs == null || !Number.isFinite(deltaUs)) continue
    const serviceUs = Math.round(segment.serviceUsAnchor + deltaUs + segment.offsetUs)
    if (!Number.isSafeInteger(serviceUs) || serviceUs < 0) continue
    if (coversServiceUs(segment, serviceUs)) {
      candidates.push({ segment, serviceUs })
    }
  }

  if (candidates.length === 1) {
    const { segment, serviceUs } = candidates[0]
    return { ok: true, serviceUs, uncertaintyUs: segment.uncertaintyUs }
  }
  if (candidates.length > 1) {
    return { ok: false, reason: 'AMBIGUOUS' }
  }

  return { ok: false, reason: classifyMiss(matched, sourcePosition) }
}

/**
 * Convert service µs to a source clock position. Same coverage rules as
 * {@link serviceUsFromSource}.
 */
export function sourceFromServiceUs(
  segments: readonly ClockMappingSegment[],
  sourceKind: ClockSourceKind,
  sourceId: string,
  serviceUs: ServiceTimeUs
): SourceConversionResult {
  assertServiceTimeUs(serviceUs)
  const matched = segments.filter(
    (s) => s.sourceKind === sourceKind && s.sourceId === sourceId && coversServiceUs(s, serviceUs)
  )

  if (matched.length > 1) {
    return { ok: false, reason: 'AMBIGUOUS' }
  }
  if (matched.length === 0) {
    const all = segments.filter((s) => s.sourceKind === sourceKind && s.sourceId === sourceId)
    if (all.length === 0) return { ok: false, reason: 'GAP' }
    const minStart = Math.min(...all.map((s) => s.observationStartUs))
    const ends = all.map((s) => s.observationEndUs).filter((e): e is number => e != null)
    const maxEnd = ends.length > 0 ? Math.max(...ends) : null
    const hasOpen = all.some((s) => s.observationEndUs == null)
    if (serviceUs < minStart) return { ok: false, reason: 'OUT_OF_RANGE' }
    if (!hasOpen && maxEnd != null && serviceUs >= maxEnd) {
      return { ok: false, reason: 'OUT_OF_RANGE' }
    }
    return { ok: false, reason: 'GAP' }
  }

  const segment = matched[0]
  const usDelta = serviceUs - segment.serviceUsAnchor - segment.offsetUs
  const sourceDelta = usDeltaToSource(segment, usDelta)
  if (sourceDelta == null || !Number.isFinite(sourceDelta)) {
    return { ok: false, reason: 'OUT_OF_RANGE' }
  }
  return {
    ok: true,
    source: segment.sourceAnchor + sourceDelta,
    uncertaintyUs: segment.uncertaintyUs
  }
}

export interface CloseAndOpenSegmentParams {
  closedAtServiceUs: ServiceTimeUs
  closedAt?: Date
  next: {
    sourceAnchor: number
    serviceUsAnchor: ServiceTimeUs
    discontinuityReason: string
    offsetUs?: ServiceTimeUs
    driftEstimate?: number
    uncertaintyUs?: ServiceTimeUs
    quality?: number
    rate?: number | null
    sampleRate?: number | null
    frameRate?: number | null
    dropFrame?: boolean | null
    sourceUnit?: string
  }
}

/**
 * Pure helper: close an open segment at `closedAtServiceUs` and describe the
 * successor segment (caller assigns id / persists). Historical anchors unchanged.
 */
export function closeAndOpenSegment(
  current: ClockMappingSegment,
  params: CloseAndOpenSegmentParams
): { closed: ClockMappingSegment; opened: ClockMappingSegmentInput } {
  if (current.observationEndUs != null) {
    throw new Error('Segment is already closed')
  }
  const endUs = assertServiceTimeUs(params.closedAtServiceUs)
  if (endUs < current.observationStartUs) {
    throw new Error('Cannot close segment before its observation start')
  }
  const closedAt = params.closedAt ?? new Date()
  const closed: ClockMappingSegment = {
    ...current,
    observationEndUs: endUs,
    closedAt
  }
  const opened: ClockMappingSegmentInput = {
    serviceRunId: current.serviceRunId,
    version: CLOCK_MAPPING_SEGMENT_VERSION,
    sourceKind: current.sourceKind,
    sourceId: current.sourceId,
    sourceUnit: params.next.sourceUnit ?? current.sourceUnit,
    sourceAnchor: params.next.sourceAnchor,
    serviceUsAnchor: assertServiceTimeUs(params.next.serviceUsAnchor),
    rate: params.next.rate !== undefined ? params.next.rate : current.rate,
    sampleRate: params.next.sampleRate !== undefined ? params.next.sampleRate : current.sampleRate,
    frameRate: params.next.frameRate !== undefined ? params.next.frameRate : current.frameRate,
    dropFrame: params.next.dropFrame !== undefined ? params.next.dropFrame : current.dropFrame,
    offsetUs: params.next.offsetUs ?? 0,
    driftEstimate: params.next.driftEstimate ?? 0,
    uncertaintyUs: params.next.uncertaintyUs ?? current.uncertaintyUs,
    observationStartUs: assertServiceTimeUs(params.next.serviceUsAnchor),
    quality: params.next.quality ?? current.quality,
    discontinuityReason: params.next.discontinuityReason,
    supersedesSegmentId: current.id
  }
  return { closed, opened }
}

/**
 * Derive timeline clock gap / discontinuity intervals from persisted
 * `clock_mapping_segments`. When `AUDIO_SAMPLES` segments exist, derive gaps
 * from them so auxiliary LTC/MTC dropouts do not punch false gaps into
 * continuous audio.
 */
export function clockGapIntervalsFromMappings(
  segments: readonly ClockMappingSegment[]
): TimelineClockGapInterval[] {
  if (segments.length < 2) return []

  const audioSegments = segments.filter((s) => s.sourceKind === 'AUDIO_SAMPLES')
  const relevant = audioSegments.length > 0 ? audioSegments : segments

  const bySource = new Map<string, ClockMappingSegment[]>()
  for (const seg of relevant) {
    const key = `${seg.sourceKind}:${seg.sourceId}`
    const list = bySource.get(key)
    if (list) list.push(seg)
    else bySource.set(key, [seg])
  }

  const gaps: TimelineClockGapInterval[] = []
  for (const group of bySource.values()) {
    const sorted = [...group].sort((a, b) => a.observationStartUs - b.observationStartUs)
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1]!
      const next = sorted[i]!
      if (prev.observationEndUs != null && next.observationStartUs > prev.observationEndUs) {
        gaps.push({
          startServiceUs: prev.observationEndUs,
          endServiceUs: next.observationStartUs,
          kind: next.discontinuityReason ? 'CLOCK_DISCONTINUITY' : 'GAP',
          ...(next.discontinuityReason ? { reason: next.discontinuityReason } : {})
        })
      }
    }
  }

  return gaps.sort((a, b) => a.startServiceUs - b.startServiceUs || a.endServiceUs - b.endServiceUs)
}

/** A previous recording may still have an open clock segment after an interrupted stop. */
export function mappingsForRecording(
  segments: readonly ClockMappingSegment[],
  recording: { recordingId: string; clockMappingSegmentIds: readonly string[] }
): ClockMappingSegment[] {
  const ids = new Set(recording.clockMappingSegmentIds)
  return segments.filter(
    (s) =>
      s.sourceKind !== 'AUDIO_SAMPLES' ||
      s.sourceId === 'recording:' + recording.recordingId ||
      (!s.sourceId.startsWith('recording:') && ids.has(s.id))
  )
}

/**
 * Convert a service-clock timestamp (µs) into recording-relative playback
 * seconds. Prefers `AUDIO_SAMPLES` clock mapping segments (honoring offset and
 * drift via `sourceFromServiceUs`), falling back to `serviceTimeOriginUs`
 * subtraction. Always clamps to `>= 0`.
 */
export function resolveAudioSeekSeconds(params: {
  targetServiceUs: number | null | undefined
  serviceTimeOriginUs?: number | null
  sampleRate?: number | null
  clockMappingSegments?: readonly ClockMappingSegment[]
}): number | null {
  const { targetServiceUs, serviceTimeOriginUs, sampleRate, clockMappingSegments } = params
  if (targetServiceUs == null || !Number.isFinite(targetServiceUs)) return null

  const normalizedTargetUs = Math.max(0, Math.round(targetServiceUs))

  if (
    Number.isSafeInteger(normalizedTargetUs) &&
    clockMappingSegments &&
    clockMappingSegments.length > 0 &&
    sampleRate &&
    Number.isFinite(sampleRate) &&
    sampleRate > 0
  ) {
    const audioSourceIds = new Set(
      clockMappingSegments.filter((s) => s.sourceKind === 'AUDIO_SAMPLES').map((s) => s.sourceId)
    )
    for (const sourceId of audioSourceIds) {
      const converted = sourceFromServiceUs(
        clockMappingSegments,
        'AUDIO_SAMPLES',
        sourceId,
        normalizedTargetUs
      )
      if (converted.ok) {
        return Math.max(0, converted.source / sampleRate)
      }
    }
  }

  const origin =
    serviceTimeOriginUs != null && Number.isFinite(serviceTimeOriginUs) ? serviceTimeOriginUs : 0
  return Math.max(0, (targetServiceUs - origin) / 1_000_000)
}
