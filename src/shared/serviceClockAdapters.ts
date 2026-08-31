import {
  CLOCK_MAPPING_SEGMENT_VERSION,
  assertServiceTimeUs,
  type ClockMappingSegmentInput,
  type ServiceTimeUs
} from './serviceClockMapping'

function baseSegment(partial: {
  serviceRunId: string
  sourceKind: ClockMappingSegmentInput['sourceKind']
  sourceId: string
  sourceUnit: string
  sourceAnchor: number
  serviceUsAnchor: ServiceTimeUs
  rate?: number | null
  sampleRate?: number | null
  frameRate?: number | null
  dropFrame?: boolean | null
  offsetUs?: ServiceTimeUs
  driftEstimate?: number
  uncertaintyUs: ServiceTimeUs
  quality: number
  discontinuityReason?: string | null
  supersedesSegmentId?: string | null
}): ClockMappingSegmentInput {
  const serviceUsAnchor = assertServiceTimeUs(partial.serviceUsAnchor)
  return {
    serviceRunId: partial.serviceRunId,
    version: CLOCK_MAPPING_SEGMENT_VERSION,
    sourceKind: partial.sourceKind,
    sourceId: partial.sourceId,
    sourceUnit: partial.sourceUnit,
    sourceAnchor: partial.sourceAnchor,
    serviceUsAnchor,
    rate: partial.rate ?? null,
    sampleRate: partial.sampleRate ?? null,
    frameRate: partial.frameRate ?? null,
    dropFrame: partial.dropFrame ?? null,
    offsetUs: partial.offsetUs ?? 0,
    driftEstimate: partial.driftEstimate ?? 0,
    uncertaintyUs: assertServiceTimeUs(partial.uncertaintyUs),
    observationStartUs: serviceUsAnchor,
    quality: partial.quality,
    discontinuityReason: partial.discontinuityReason ?? null,
    supersedesSegmentId: partial.supersedesSegmentId ?? null
  }
}

/** Wall-clock ms (Date.now / performance wall) → service µs mapping. */
export function wallClockAdapter(input: {
  serviceRunId: string
  sourceId?: string
  wallMsAnchor: number
  serviceUsAnchor: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
}): ClockMappingSegmentInput {
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'WALL_CLOCK',
    sourceId: input.sourceId ?? 'wall',
    sourceUnit: 'wall_ms',
    sourceAnchor: input.wallMsAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    uncertaintyUs: input.uncertaintyUs ?? 1000,
    quality: input.quality ?? 1
  })
}

/** Audio sample index at a given sample rate → service µs. */
export function audioSampleAdapter(input: {
  serviceRunId: string
  sourceId: string
  sampleAnchor: number
  sampleRate: number
  serviceUsAnchor: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
  driftEstimate?: number
}): ClockMappingSegmentInput {
  if (!(input.sampleRate > 0)) {
    throw new Error('audioSampleAdapter requires a positive sampleRate')
  }
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'AUDIO_SAMPLES',
    sourceId: input.sourceId,
    sourceUnit: 'samples',
    sourceAnchor: input.sampleAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    sampleRate: input.sampleRate,
    uncertaintyUs: input.uncertaintyUs ?? Math.ceil(1_000_000 / input.sampleRate),
    quality: input.quality ?? 1,
    driftEstimate: input.driftEstimate
  })
}

/** Media PTS (ticks at `rate` ticks/sec, e.g. 90000) → service µs. */
export function mediaPtsAdapter(input: {
  serviceRunId: string
  sourceId: string
  ptsAnchor: number
  /** PTS ticks per second (default 90000). */
  rate?: number
  serviceUsAnchor: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
}): ClockMappingSegmentInput {
  const rate = input.rate ?? 90_000
  if (!(rate > 0)) {
    throw new Error('mediaPtsAdapter requires a positive rate')
  }
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'MEDIA_PTS',
    sourceId: input.sourceId,
    sourceUnit: 'pts',
    sourceAnchor: input.ptsAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    rate,
    uncertaintyUs: input.uncertaintyUs ?? Math.ceil(1_000_000 / rate),
    quality: input.quality ?? 1
  })
}

/**
 * SMPTE LTC frame index → service µs. `frameRate` is the nominal integer rate
 * (24/25/30) — 23.976/29.97 both project to their nominal via `driftEstimate`
 * when needed, but this adapter is intentionally straight for the ticket.
 */
export function ltcFrameAdapter(input: {
  serviceRunId: string
  sourceId: string
  frameAnchor: number
  frameRate: number
  dropFrame?: boolean
  serviceUsAnchor: ServiceTimeUs
  offsetUs?: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
  discontinuityReason?: string | null
  supersedesSegmentId?: string | null
  driftEstimate?: number
}): ClockMappingSegmentInput {
  if (!(input.frameRate > 0)) {
    throw new Error('ltcFrameAdapter requires a positive frameRate')
  }
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'LTC_FRAME',
    sourceId: input.sourceId,
    sourceUnit: 'frames',
    sourceAnchor: input.frameAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    frameRate: input.frameRate,
    dropFrame: input.dropFrame ?? false,
    offsetUs: input.offsetUs,
    uncertaintyUs: input.uncertaintyUs ?? Math.ceil(1_000_000 / input.frameRate),
    quality: input.quality ?? 1,
    discontinuityReason: input.discontinuityReason,
    supersedesSegmentId: input.supersedesSegmentId,
    driftEstimate: input.driftEstimate
  })
}

/** MIDI Time Code frame index → service µs. */
export function mtcFrameAdapter(input: {
  serviceRunId: string
  sourceId: string
  frameAnchor: number
  frameRate: number
  dropFrame?: boolean
  serviceUsAnchor: ServiceTimeUs
  offsetUs?: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
  discontinuityReason?: string | null
  supersedesSegmentId?: string | null
  driftEstimate?: number
}): ClockMappingSegmentInput {
  if (!(input.frameRate > 0)) {
    throw new Error('mtcFrameAdapter requires a positive frameRate')
  }
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'MTC_FRAME',
    sourceId: input.sourceId,
    sourceUnit: 'frames',
    sourceAnchor: input.frameAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    frameRate: input.frameRate,
    dropFrame: input.dropFrame ?? false,
    offsetUs: input.offsetUs,
    uncertaintyUs: input.uncertaintyUs ?? Math.ceil(1_000_000 / input.frameRate),
    quality: input.quality ?? 1,
    discontinuityReason: input.discontinuityReason,
    supersedesSegmentId: input.supersedesSegmentId,
    driftEstimate: input.driftEstimate
  })
}

/** Transcript-relative milliseconds → service µs. */
export function transcriptMsAdapter(input: {
  serviceRunId: string
  sourceId?: string
  transcriptMsAnchor: number
  serviceUsAnchor: ServiceTimeUs
  uncertaintyUs?: ServiceTimeUs
  quality?: number
}): ClockMappingSegmentInput {
  return baseSegment({
    serviceRunId: input.serviceRunId,
    sourceKind: 'TRANSCRIPT_MS',
    sourceId: input.sourceId ?? 'transcript',
    sourceUnit: 'ms',
    sourceAnchor: input.transcriptMsAnchor,
    serviceUsAnchor: input.serviceUsAnchor,
    uncertaintyUs: input.uncertaintyUs ?? 1000,
    quality: input.quality ?? 1
  })
}
