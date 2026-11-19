import {
  buildServiceTimelineSegments,
  resolveServicePhaseTipSequence,
  serviceUsFromEventStartMs,
  serviceTimelineSegmentSchema,
  TIMELINE_CONFIG_VERSION,
  TIMELINE_FEATURE_ID,
  TIMELINE_TASK_ID,
  type TimelineSourceEvent
} from '../../../../src/shared/serviceUnderstanding/timeline'
import { stableStringify } from '../../../../tests/harnesses/serviceUnderstanding/replay'
import type { ServicePhaseChangedPayload } from '../../../../src/shared/serviceEvents'

function phasePayload(
  phase: ServicePhaseChangedPayload['phase'],
  confidence = 0.8,
  extras: Partial<ServicePhaseChangedPayload> = {}
): ServicePhaseChangedPayload {
  return {
    payloadVersion: 1,
    phase,
    previousPhase: extras.previousPhase ?? null,
    confidence,
    evidenceIds: extras.evidenceIds ?? [`ev-${phase}`],
    analysisRunId: extras.analysisRunId ?? 'analysis-1',
    recognizerVersion: extras.recognizerVersion ?? 'phase-recognizer-v1',
    configVersion: extras.configVersion ?? 'phase-recognizer-v1-default',
    transitionReason: extras.transitionReason ?? 'promote',
    supersedesEventId: extras.supersedesEventId
  }
}

function phaseEvent(
  id: string,
  sequence: number,
  startMs: number,
  phase: ServicePhaseChangedPayload['phase'],
  supersedesEventId: string | null = null,
  confidence = 0.8
): TimelineSourceEvent {
  const startServiceUs = serviceUsFromEventStartMs(startMs)
  return {
    id,
    sequence,
    eventType: 'SERVICE_PHASE_CHANGED',
    dataLevel: 'INTERPRETED',
    source: 'SYSTEM',
    startMs,
    endMs: null,
    startServiceUs,
    endServiceUs: null,
    confidence,
    supersedesEventId,
    payload: phasePayload(phase, confidence, { supersedesEventId: supersedesEventId ?? undefined })
  }
}

function songStarted(
  id: string,
  sequence: number,
  startMs: number,
  itemId: string,
  title?: string
): TimelineSourceEvent {
  return {
    id,
    sequence,
    eventType: 'SONG_STARTED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs,
    endMs: null,
    startServiceUs: serviceUsFromEventStartMs(startMs),
    endServiceUs: null,
    confidence: 1,
    supersedesEventId: null,
    payload: { payloadVersion: 1, itemId, title }
  }
}

function songEnded(
  id: string,
  sequence: number,
  startMs: number,
  itemId: string
): TimelineSourceEvent {
  return {
    id,
    sequence,
    eventType: 'SONG_ENDED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs,
    endMs: null,
    startServiceUs: serviceUsFromEventStartMs(startMs),
    endServiceUs: null,
    confidence: 1,
    supersedesEventId: null,
    payload: { payloadVersion: 1, itemId }
  }
}

function agendaDisplayed(
  id: string,
  sequence: number,
  startMs: number,
  itemId: string,
  itemType: 'song' | 'scripture' | 'presentation' | 'media' | 'other',
  title?: string
): TimelineSourceEvent {
  return {
    id,
    sequence,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs,
    endMs: null,
    startServiceUs: serviceUsFromEventStartMs(startMs),
    endServiceUs: null,
    confidence: 1,
    supersedesEventId: null,
    payload: { payloadVersion: 1, itemId, itemType, title }
  }
}

describe('timeline contracts', () => {
  it('pins feature / task / config constants', () => {
    expect(TIMELINE_FEATURE_ID).toBe('service-understanding')
    expect(TIMELINE_TASK_ID).toBe('timeline-projection')
    expect(TIMELINE_CONFIG_VERSION).toBe('timeline-projection-v1')
  })

  it('accepts a PHASE segment payload', () => {
    const parsed = serviceTimelineSegmentSchema.parse({
      id: 'seg-0',
      kind: 'PHASE',
      phase: 'WORSHIP',
      startServiceUs: 0,
      endServiceUs: 1_000_000,
      confidence: 0.9,
      evidenceEventIds: ['phase-1'],
      linkedResources: [],
      analysisRunId: 'analysis-1',
      configVersion: TIMELINE_CONFIG_VERSION
    })
    expect(parsed.phase).toBe('WORSHIP')
  })
})

describe('buildServiceTimelineSegments', () => {
  it('maps phase tips to intervals', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      phaseEvent('p2', 2, 10_000, 'SERMON', 'p1'),
      phaseEvent('p3', 3, 30_000, 'MINISTRY', 'p2')
    ]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(40_000)
    })
    const phases = segments.filter((s) => s.kind === 'PHASE')
    expect(phases.map((s) => s.phase)).toEqual(['WORSHIP', 'SERMON', 'MINISTRY'])
    expect(phases[0]!.startServiceUs).toBe(0)
    expect(phases[0]!.endServiceUs).toBe(serviceUsFromEventStartMs(10_000))
    expect(phases[1]!.startServiceUs).toBe(serviceUsFromEventStartMs(10_000))
    expect(phases[1]!.endServiceUs).toBe(serviceUsFromEventStartMs(30_000))
    expect(phases[2]!.startServiceUs).toBe(serviceUsFromEventStartMs(30_000))
    expect(phases[2]!.endServiceUs).toBe(serviceUsFromEventStartMs(40_000))
  })

  it('preserves UNCERTAIN as UNCERTAIN', () => {
    const events = [
      phaseEvent('u1', 1, 0, 'UNCERTAIN', null, 0.2),
      phaseEvent('u2', 2, 5_000, 'WORSHIP', 'u1', 0.7)
    ]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(10_000)
    })
    const phases = segments.filter((s) => s.kind === 'PHASE')
    expect(phases[0]!.phase).toBe('UNCERTAIN')
    expect(phases[0]!.confidence).toBe(0.2)
    expect(phases[1]!.phase).toBe('WORSHIP')
  })

  it('emits explicit GAP and CLOCK_DISCONTINUITY without fill-forward', () => {
    const events = [phaseEvent('p1', 1, 0, 'WORSHIP'), phaseEvent('p2', 2, 20_000, 'SERMON', 'p1')]
    const gapStart = serviceUsFromEventStartMs(8_000)
    const gapEnd = serviceUsFromEventStartMs(12_000)
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(30_000),
      clockGapIntervals: [
        {
          startServiceUs: gapStart,
          endServiceUs: gapEnd,
          kind: 'CLOCK_DISCONTINUITY',
          reason: 'source_reset'
        }
      ]
    })

    const worship = segments.find((s) => s.kind === 'PHASE' && s.phase === 'WORSHIP')
    expect(worship).toBeDefined()
    expect(worship!.endServiceUs).toBe(gapStart)

    const disc = segments.find((s) => s.kind === 'CLOCK_DISCONTINUITY')
    expect(disc).toBeDefined()
    expect(disc!.startServiceUs).toBe(gapStart)
    expect(disc!.endServiceUs).toBe(gapEnd)
    expect(disc!.phase).toBeNull()

    // Named phase must not resume across the discontinuity.
    const resumedWorship = segments.filter(
      (s) => s.kind === 'PHASE' && s.phase === 'WORSHIP' && s.startServiceUs >= gapEnd
    )
    expect(resumedWorship).toHaveLength(0)

    const sermon = segments.find((s) => s.kind === 'PHASE' && s.phase === 'SERMON')
    expect(sermon!.startServiceUs).toBe(serviceUsFromEventStartMs(20_000))
  })

  it('resolves superseded phase tips (correction replaces prior tip)', () => {
    const events = [
      phaseEvent('wrong', 1, 0, 'WORSHIP'),
      phaseEvent('fixed', 2, 0, 'PRAYER', 'wrong', 0.9),
      phaseEvent('later', 3, 15_000, 'SERMON', 'fixed')
    ]
    const tips = resolveServicePhaseTipSequence(events)
    expect(tips.map((t) => t.id)).toEqual(['wrong', 'fixed', 'later'])

    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(20_000)
    })
    const phases = segments.filter((s) => s.kind === 'PHASE')
    // Zero-length superseded tip at t=0 is dropped; tip-resolved PRAYER opens.
    expect(phases.map((s) => s.phase)).toEqual(['PRAYER', 'SERMON'])
    expect(phases[0]!.evidenceEventIds).toContain('fixed')
  })

  it('attaches FACTUAL song by item id with evidence event ids', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      songStarted('song-start', 2, 1_000, 'song-42', 'Amazing Grace'),
      songEnded('song-end', 3, 8_000, 'song-42'),
      phaseEvent('p2', 4, 10_000, 'SERMON', 'p1')
    ]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(15_000)
    })
    const worship = segments.find((s) => s.phase === 'WORSHIP')
    expect(worship).toBeDefined()
    expect(worship!.linkedResources).toHaveLength(1)
    expect(worship!.linkedResources[0]).toMatchObject({
      kind: 'song',
      resourceId: 'song-42',
      title: 'Amazing Grace'
    })
    expect(worship!.linkedResources[0]!.evidenceEventIds).toEqual(
      expect.arrayContaining(['song-start', 'song-end'])
    )

    const sermon = segments.find((s) => s.phase === 'SERMON')
    expect(sermon!.linkedResources).toHaveLength(0)
  })

  it('does not nest point-display agenda/slide under every later phase', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      agendaDisplayed('scripture-1', 2, 2_000, 'john-3-16', 'scripture', 'John 3:16'),
      phaseEvent('p2', 3, 10_000, 'SERMON', 'p1'),
      phaseEvent('p3', 4, 20_000, 'MINISTRY', 'p2')
    ]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(30_000)
    })
    const worship = segments.find((s) => s.phase === 'WORSHIP')
    expect(worship!.linkedResources).toEqual([
      expect.objectContaining({
        kind: 'scripture',
        resourceId: 'john-3-16',
        evidenceEventIds: ['scripture-1']
      })
    ])
    expect(segments.find((s) => s.phase === 'SERMON')!.linkedResources).toHaveLength(0)
    expect(segments.find((s) => s.phase === 'MINISTRY')!.linkedResources).toHaveLength(0)
  })

  it('ignores AGENDA song displays when SONG_STARTED/ENDED already own the song', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      agendaDisplayed('agenda-song', 2, 500, 'song-42', 'song', 'Dup title'),
      songStarted('song-start', 3, 1_000, 'song-42', 'Amazing Grace'),
      songEnded('song-end', 4, 8_000, 'song-42'),
      phaseEvent('p2', 5, 10_000, 'SERMON', 'p1')
    ]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(15_000)
    })
    const worship = segments.find((s) => s.phase === 'WORSHIP')
    expect(worship!.linkedResources).toHaveLength(1)
    expect(worship!.linkedResources[0]).toMatchObject({
      kind: 'song',
      resourceId: 'song-42',
      title: 'Amazing Grace'
    })
  })

  it('does not invent song/scripture/presentation without FACTUAL events', () => {
    const events = [phaseEvent('p1', 1, 0, 'WORSHIP'), phaseEvent('p2', 2, 5_000, 'SERMON', 'p1')]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(10_000)
    })
    for (const segment of segments) {
      expect(segment.linkedResources).toEqual([])
    }
  })

  it('closes the last open segment at last known time when interrupted', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      songStarted('song-start', 2, 1_000, 'song-1'),
      // Later observation pushes last-known past the song start so it still overlaps.
      {
        ...songStarted('tick', 3, 5_000, 'song-other'),
        eventType: 'OPERATOR_ACTION' as const,
        payload: {
          payloadVersion: 1 as const,
          action: 'take' as const
        }
      }
    ]
    const open = buildServiceTimelineSegments({ events })
    expect(open.find((s) => s.phase === 'WORSHIP')!.endServiceUs).toBeNull()

    const segments = buildServiceTimelineSegments({
      events,
      interrupted: true
    })
    const worship = segments.find((s) => s.phase === 'WORSHIP')
    expect(worship).toBeDefined()
    expect(worship!.endServiceUs).toBe(serviceUsFromEventStartMs(5_000))
    expect(worship!.linkedResources[0]?.resourceId).toBe('song-1')
    expect(worship!.linkedResources[0]?.endServiceUs).toBeNull()
  })

  it('emits GAP coverage when the phase stream is empty (resources still attach)', () => {
    const events = [songStarted('song-start', 1, 1_000, 'song-9', 'Only Song')]
    const segments = buildServiceTimelineSegments({
      events,
      endServiceUs: serviceUsFromEventStartMs(5_000)
    })
    expect(segments.some((s) => s.kind === 'GAP')).toBe(true)
    const withSong = segments.filter((s) =>
      s.linkedResources.some((r) => r.resourceId === 'song-9')
    )
    expect(withSong.length).toBeGreaterThan(0)
  })

  it('is dual-run deterministic (stableStringify)', () => {
    const events = [
      phaseEvent('p1', 1, 0, 'WORSHIP'),
      songStarted('s1', 2, 500, 'song-1', 'One'),
      phaseEvent('p2', 3, 10_000, 'UNCERTAIN', 'p1', 0.15),
      songEnded('s1-end', 4, 9_000, 'song-1')
    ]
    const input = {
      events,
      endServiceUs: serviceUsFromEventStartMs(20_000),
      clockGapIntervals: [
        {
          startServiceUs: serviceUsFromEventStartMs(12_000),
          endServiceUs: serviceUsFromEventStartMs(13_000),
          kind: 'GAP' as const
        }
      ]
    }
    const a = buildServiceTimelineSegments(input)
    const b = buildServiceTimelineSegments(input)
    expect(stableStringify(a)).toBe(stableStringify(b))
  })
})
