import { assertServiceClockMs, type ServiceEvent } from '../../serviceEvents'
import { assertServiceTimeUs } from '../../serviceClockMapping'
import { mergeServiceTimelinePolicy, type ServiceTimelinePolicy } from './policy'
import { resolveServicePhaseTipSequence } from './tipResolution'
import {
  TIMELINE_CONFIG_VERSION,
  type ServiceTimelineSegment,
  type TimelineClockGapInterval,
  type TimelineLinkedResource,
  type TimelineLinkedResourceKind,
  type TimelineSourceEvent
} from './types'

/** Instant display events without endMs span this many µs for overlap attachment. */
const POINT_DISPLAY_DURATION_US = 1

/**
 * Convert service-event `startMs` to canonical service µs.
 *
 * Documented conversion: `serviceUs = floor(startMs * 1000)`.
 * VRS-174 exposes `serviceTimeMsFromUs` but not the inverse; this matches
 * `phaseRecognitionHost` and keeps the multiply explicit at the timeline edge.
 */
export function serviceUsFromEventStartMs(startMs: number): number {
  return assertServiceTimeUs(Math.floor(assertServiceClockMs(startMs) * 1000))
}

export function normalizeTimelineSourceEvent(
  event: ServiceEvent | TimelineSourceEvent
): TimelineSourceEvent {
  if ('startServiceUs' in event && typeof event.startServiceUs === 'number') {
    return {
      ...event,
      startServiceUs: assertServiceTimeUs(event.startServiceUs),
      endServiceUs: event.endServiceUs == null ? null : assertServiceTimeUs(event.endServiceUs),
      endMs: event.endMs ?? null,
      supersedesEventId: event.supersedesEventId ?? null
    }
  }
  const startServiceUs = serviceUsFromEventStartMs(event.startMs)
  const endServiceUs = event.endMs == null ? null : serviceUsFromEventStartMs(event.endMs)
  return {
    id: event.id,
    sequence: event.sequence,
    eventType: event.eventType,
    dataLevel: event.dataLevel,
    source: event.source,
    startServiceUs,
    endServiceUs,
    startMs: event.startMs,
    endMs: event.endMs,
    confidence: event.confidence,
    payload: event.payload,
    supersedesEventId: event.supersedesEventId ?? null,
    parentEventId: event.parentEventId ?? null
  }
}

export interface BuildServiceTimelineSegmentsInput {
  /** Ordered ServiceEvent[] or replay-normalized TimelineSourceEvent[]. */
  events: readonly (ServiceEvent | TimelineSourceEvent)[]
  /** Explicit run end in service µs. When omitted, inferred from events. */
  endServiceUs?: number | null
  /** When true, close the last open segment at last known time (interrupted run). */
  interrupted?: boolean
  /** Explicit clock gap / discontinuity intervals (never fill-forward across these). */
  clockGapIntervals?: readonly TimelineClockGapInterval[]
  policy?: Partial<ServiceTimelinePolicy>
}

interface DraftInterval {
  kind: ServiceTimelineSegment['kind']
  phase: ServiceTimelineSegment['phase']
  startServiceUs: number
  endServiceUs: number | null
  confidence: number | null
  evidenceEventIds: string[]
  analysisRunId: string | null
  configVersion: string
}

function overlaps(
  aStart: number,
  aEnd: number | null,
  bStart: number,
  bEnd: number | null
): boolean {
  const aRight = aEnd ?? Number.POSITIVE_INFINITY
  const bRight = bEnd ?? Number.POSITIVE_INFINITY
  return aStart < bRight && bStart < aRight
}

function collectFactualResources(events: readonly TimelineSourceEvent[]): TimelineLinkedResource[] {
  const resources: TimelineLinkedResource[] = []
  const openSongs = new Map<string, TimelineLinkedResource>()

  for (const event of events) {
    if (event.dataLevel !== 'FACTUAL') continue

    if (event.eventType === 'SONG_STARTED') {
      const payload = event.payload as { itemId: string; title?: string }
      const resource: TimelineLinkedResource = {
        kind: 'song',
        resourceId: payload.itemId,
        title: payload.title,
        startServiceUs: event.startServiceUs,
        endServiceUs: null,
        evidenceEventIds: [event.id]
      }
      openSongs.set(payload.itemId, resource)
      resources.push(resource)
      continue
    }

    if (event.eventType === 'SONG_ENDED') {
      const payload = event.payload as { itemId: string; title?: string }
      const open = openSongs.get(payload.itemId)
      if (open) {
        open.endServiceUs = event.startServiceUs
        open.evidenceEventIds = [...open.evidenceEventIds, event.id]
        if (payload.title && !open.title) open.title = payload.title
        openSongs.delete(payload.itemId)
      } else {
        resources.push({
          kind: 'song',
          resourceId: payload.itemId,
          title: payload.title,
          startServiceUs: event.startServiceUs,
          endServiceUs: event.startServiceUs,
          evidenceEventIds: [event.id]
        })
      }
      continue
    }

    if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
      const payload = event.payload as {
        itemId: string
        itemType: string
        title?: string
      }
      const kindMap: Record<string, TimelineLinkedResourceKind | undefined> = {
        // Songs are owned by SONG_STARTED/ENDED — skip agenda song to avoid duplicates.
        scripture: 'scripture',
        presentation: 'presentation'
      }
      const kind = kindMap[payload.itemType]
      if (!kind) continue
      // Instant display cues are point intervals — not open-ended (would nest under
      // every later phase). Songs use SONG_STARTED/ENDED for duration.
      const endUs = event.endServiceUs ?? event.startServiceUs + POINT_DISPLAY_DURATION_US
      resources.push({
        kind,
        resourceId: payload.itemId,
        title: payload.title,
        startServiceUs: event.startServiceUs,
        endServiceUs: endUs,
        evidenceEventIds: [event.id]
      })
      continue
    }

    if (event.eventType === 'SLIDE_DISPLAYED') {
      const payload = event.payload as {
        slideId: string
        itemId?: string
        textPreview?: string
      }
      const endUs = event.endServiceUs ?? event.startServiceUs + POINT_DISPLAY_DURATION_US
      resources.push({
        kind: 'slide',
        resourceId: payload.slideId,
        title: payload.textPreview,
        startServiceUs: event.startServiceUs,
        endServiceUs: endUs,
        evidenceEventIds: [event.id]
      })
    }
  }

  return resources
}

function sortGaps(gaps: readonly TimelineClockGapInterval[]): TimelineClockGapInterval[] {
  return [...gaps].sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) {
      return a.startServiceUs - b.startServiceUs
    }
    return a.endServiceUs - b.endServiceUs
  })
}

function cutIntervalAroundGaps(
  start: number,
  end: number | null,
  gaps: readonly TimelineClockGapInterval[]
): Array<{ start: number; end: number | null }> {
  let pieces: Array<{ start: number; end: number | null }> = [{ start, end }]
  for (const gap of gaps) {
    const next: Array<{ start: number; end: number | null }> = []
    for (const piece of pieces) {
      const pieceEnd = piece.end
      if (!overlaps(piece.start, pieceEnd, gap.startServiceUs, gap.endServiceUs)) {
        next.push(piece)
        continue
      }
      if (piece.start < gap.startServiceUs) {
        next.push({ start: piece.start, end: gap.startServiceUs })
      }
      if (pieceEnd == null || pieceEnd > gap.endServiceUs) {
        const resumeStart = gap.endServiceUs
        if (pieceEnd == null || resumeStart < pieceEnd) {
          // Do not fill-forward named phases across gaps — caller decides
          // whether to keep the remainder. Returning the remainder lets the
          // phase builder drop it explicitly.
          next.push({ start: resumeStart, end: pieceEnd })
        }
      }
    }
    pieces = next
  }
  return pieces
}

function lastKnownServiceUs(
  events: readonly TimelineSourceEvent[],
  gaps: readonly TimelineClockGapInterval[],
  endServiceUs: number | null | undefined
): number {
  let max = 0
  for (const event of events) {
    max = Math.max(max, event.startServiceUs)
    if (event.endServiceUs != null) max = Math.max(max, event.endServiceUs)
  }
  for (const gap of gaps) {
    max = Math.max(max, gap.endServiceUs)
  }
  if (endServiceUs != null) max = Math.max(max, endServiceUs)
  return max
}

/**
 * Build deterministic ServiceTimelineSegment[] from FACTUAL + tip-resolved
 * SERVICE_PHASE_CHANGED events. Pure / no I/O — does not re-run the recognizer.
 */
export function buildServiceTimelineSegments(
  input: BuildServiceTimelineSegmentsInput
): ServiceTimelineSegment[] {
  const policy = mergeServiceTimelinePolicy(input.policy)
  const events = input.events.map(normalizeTimelineSourceEvent)
  const gaps = sortGaps(input.clockGapIntervals ?? [])
  const tips = resolveServicePhaseTipSequence(events, policy)
  const resources = collectFactualResources(events)

  const knownEnd = lastKnownServiceUs(events, gaps, input.endServiceUs)
  /**
   * Close policy:
   * - explicit `endServiceUs` → close coverage there (normal ENDED run)
   * - `interrupted` → close at last known observation time
   * - otherwise → leave the final phase open (`endServiceUs: null`)
   */
  const closeEnd: number | null =
    input.endServiceUs != null
      ? assertServiceTimeUs(input.endServiceUs)
      : input.interrupted
        ? knownEnd
        : null

  const drafts: DraftInterval[] = []

  // Phase intervals from tip sequence — open until next tip / end / gap cut.
  for (let i = 0; i < tips.length; i++) {
    const tip = tips[i]!
    const nextTip = tips[i + 1]
    const rawEnd = nextTip
      ? nextTip.startServiceUs
      : closeEnd != null && closeEnd >= tip.startServiceUs
        ? closeEnd
        : null

    const pieces = cutIntervalAroundGaps(tip.startServiceUs, rawEnd, gaps)
    // Never fill-forward across gaps: keep only the first piece (before gap).
    const kept = pieces.length > 0 ? [pieces[0]!] : []
    // If no gaps cut the interval, pieces has one entry; if gaps cut, first
    // piece ends at gap start. Drop zero-length.
    for (const piece of kept) {
      if (piece.end != null && piece.end <= piece.start) continue
      drafts.push({
        kind: 'PHASE',
        phase: tip.phase,
        startServiceUs: piece.start,
        endServiceUs: piece.end,
        confidence: tip.confidence,
        evidenceEventIds: [tip.id, ...tip.evidenceIds],
        analysisRunId: tip.analysisRunId,
        configVersion: tip.configVersion
      })
    }
  }

  // Explicit GAP / CLOCK_DISCONTINUITY segments from clock input.
  for (const gap of gaps) {
    if (gap.endServiceUs <= gap.startServiceUs) continue
    if (gap.endServiceUs - gap.startServiceUs < policy.minGapUs) continue
    drafts.push({
      kind: gap.kind,
      phase: null,
      startServiceUs: gap.startServiceUs,
      endServiceUs: gap.endServiceUs,
      confidence: null,
      evidenceEventIds: [],
      analysisRunId: null,
      configVersion: policy.configVersion
    })
  }

  // Empty phase stream: emit GAP coverage so resources can still attach.
  if (tips.length === 0) {
    const coverageEnd = closeEnd ?? (resources.length > 0 ? knownEnd : 0)
    const coverageStart = 0
    if (coverageEnd > coverageStart || resources.length > 0) {
      const gapPieces = cutIntervalAroundGaps(
        coverageStart,
        coverageEnd > coverageStart ? coverageEnd : closeEnd == null ? null : coverageEnd,
        gaps
      )
      for (const piece of gapPieces) {
        if (piece.end != null && piece.end <= piece.start) continue
        // Skip ranges already covered by explicit clock gaps.
        const coveredByClock = gaps.some(
          (g) => g.startServiceUs === piece.start && g.endServiceUs === piece.end
        )
        if (coveredByClock) continue
        if (
          piece.end != null &&
          piece.end - piece.start < policy.minGapUs &&
          resources.length === 0
        ) {
          continue
        }
        drafts.push({
          kind: 'GAP',
          phase: null,
          startServiceUs: piece.start,
          endServiceUs: piece.end,
          confidence: null,
          evidenceEventIds: [],
          analysisRunId: null,
          configVersion: policy.configVersion
        })
      }
    }
  } else {
    // Fill uncovered spans between / around phase pieces with GAP (no named fill-forward).
    const phaseDrafts = drafts
      .filter((d) => d.kind === 'PHASE')
      .slice()
      .sort((a, b) => a.startServiceUs - b.startServiceUs)

    const coveragePoints: number[] = [0]
    for (const d of phaseDrafts) {
      coveragePoints.push(d.startServiceUs)
      if (d.endServiceUs != null) coveragePoints.push(d.endServiceUs)
    }
    for (const gap of gaps) {
      coveragePoints.push(gap.startServiceUs, gap.endServiceUs)
    }
    if (closeEnd != null && closeEnd > 0) coveragePoints.push(closeEnd)
    // When still open, extend uncovered scan to last known so trailing gaps appear.
    if (closeEnd == null && knownEnd > 0) coveragePoints.push(knownEnd)

    const uniquePoints = [...new Set(coveragePoints)].sort((a, b) => a - b)
    for (let i = 0; i < uniquePoints.length - 1; i++) {
      const start = uniquePoints[i]!
      const end = uniquePoints[i + 1]!
      if (end <= start) continue
      if (end - start < policy.minGapUs) continue

      const coveredByPhase = phaseDrafts.some((d) =>
        overlaps(start, end, d.startServiceUs, d.endServiceUs)
      )
      const coveredByClock = gaps.some((g) =>
        overlaps(start, end, g.startServiceUs, g.endServiceUs)
      )
      if (coveredByPhase || coveredByClock) continue

      drafts.push({
        kind: 'GAP',
        phase: null,
        startServiceUs: start,
        endServiceUs: end,
        confidence: null,
        evidenceEventIds: [],
        analysisRunId: null,
        configVersion: policy.configVersion
      })
    }
  }

  drafts.sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) {
      return a.startServiceUs - b.startServiceUs
    }
    const kindRank = (k: DraftInterval['kind']): number => {
      if (k === 'CLOCK_DISCONTINUITY') return 0
      if (k === 'GAP') return 1
      return 2
    }
    return kindRank(a.kind) - kindRank(b.kind)
  })

  // Interrupted: ensure last open segment closes at last known time.
  if (input.interrupted) {
    for (const draft of drafts) {
      if (draft.endServiceUs == null) {
        draft.endServiceUs = knownEnd >= draft.startServiceUs ? knownEnd : draft.startServiceUs
      }
    }
  }

  const segments: ServiceTimelineSegment[] = drafts.map((draft, index) => {
    const linked = resources
      .filter((resource) =>
        overlaps(
          draft.startServiceUs,
          draft.endServiceUs,
          resource.startServiceUs,
          resource.endServiceUs
        )
      )
      .map((resource) => ({
        ...resource,
        evidenceEventIds: [...resource.evidenceEventIds]
      }))

    // Deterministic id from content + order.
    const phaseKey = draft.phase ?? 'none'
    const endKey = draft.endServiceUs ?? 'open'
    return {
      id: `seg-${index}-${draft.kind}-${phaseKey}-${draft.startServiceUs}-${endKey}`,
      kind: draft.kind,
      phase: draft.phase,
      startServiceUs: draft.startServiceUs,
      endServiceUs: draft.endServiceUs,
      confidence: draft.confidence,
      evidenceEventIds: [...draft.evidenceEventIds],
      linkedResources: linked,
      analysisRunId: draft.analysisRunId,
      configVersion: draft.configVersion || TIMELINE_CONFIG_VERSION
    }
  })

  return segments
}
