import {
  closeAndOpenSegment,
  serviceUsFromSource,
  sourceFromServiceUs,
  type ClockMappingSegment
} from '../../../src/shared/serviceClockMapping'
import {
  audioSampleAdapter,
  mediaPtsAdapter,
  transcriptMsAdapter,
  wallClockAdapter
} from '../../../src/shared/serviceClockAdapters'

function asSegment(
  input: ReturnType<typeof audioSampleAdapter>,
  overrides: Partial<ClockMappingSegment> = {}
): ClockMappingSegment {
  return {
    id: 'seg-1',
    createdAt: new Date(0),
    closedAt: null,
    observationEndUs: null,
    ...input,
    ...overrides,
    observationStartUs: overrides.observationStartUs ?? input.observationStartUs,
    observationEndUs: overrides.observationEndUs !== undefined ? overrides.observationEndUs : null
  }
}

describe('serviceClockMapping converters', () => {
  it('maps audio samples bidirectionally within uncertainty of one sample', () => {
    const sampleRate = 48_000
    const open = asSegment(
      audioSampleAdapter({
        serviceRunId: 'r1',
        sourceId: 'mic',
        sampleAnchor: 0,
        sampleRate,
        serviceUsAnchor: 0
      })
    )
    const sixHoursUs = 6 * 3600 * 1_000_000
    const sixHourSamples = 6 * 3600 * sampleRate

    const forward = serviceUsFromSource([open], 'AUDIO_SAMPLES', 'mic', sixHourSamples)
    expect(forward.ok).toBe(true)
    if (!forward.ok) return
    expect(Math.abs(forward.serviceUs - sixHoursUs)).toBeLessThanOrEqual(
      Math.ceil(1_000_000 / sampleRate)
    )

    const back = sourceFromServiceUs([open], 'AUDIO_SAMPLES', 'mic', sixHoursUs)
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(Math.abs(back.source - sixHourSamples)).toBeLessThanOrEqual(1)
  })

  it('reports GAP between closed segments and OUT_OF_RANGE before the first', () => {
    const first = asSegment(
      audioSampleAdapter({
        serviceRunId: 'r1',
        sourceId: 'mic',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 0
      }),
      { id: 'a', observationEndUs: 1_000_000 }
    )
    const second = asSegment(
      audioSampleAdapter({
        serviceRunId: 'r1',
        sourceId: 'mic',
        sampleAnchor: 96_000,
        sampleRate: 48_000,
        serviceUsAnchor: 3_000_000
      }),
      { id: 'b', supersedesSegmentId: 'a' }
    )

    const before = serviceUsFromSource([first, second], 'AUDIO_SAMPLES', 'mic', -1)
    expect(before).toEqual({ ok: false, reason: 'OUT_OF_RANGE' })

    // Source that lands in the hole between first end (~1s) and second start (3s).
    const gapSamples = 48_000 * 1.5
    const gap = serviceUsFromSource([first, second], 'AUDIO_SAMPLES', 'mic', gapSamples)
    expect(gap.ok).toBe(false)
    if (!gap.ok) expect(gap.reason).toBe('GAP')
  })

  it('reports AMBIGUOUS when overlapping open segments cover the same position', () => {
    const a = asSegment(
      wallClockAdapter({
        serviceRunId: 'r1',
        wallMsAnchor: 1000,
        serviceUsAnchor: 0
      }),
      { id: 'w1' }
    )
    const b = asSegment(
      wallClockAdapter({
        serviceRunId: 'r1',
        wallMsAnchor: 1000,
        serviceUsAnchor: 0
      }),
      { id: 'w2' }
    )
    const result = serviceUsFromSource([a, b], 'WALL_CLOCK', 'wall', 1500)
    expect(result).toEqual({ ok: false, reason: 'AMBIGUOUS' })
  })

  it('closeAndOpenSegment preserves prior anchors and links supersedes', () => {
    const current = asSegment(
      transcriptMsAdapter({
        serviceRunId: 'r1',
        transcriptMsAnchor: 0,
        serviceUsAnchor: 0
      })
    )
    const { closed, opened } = closeAndOpenSegment(current, {
      closedAtServiceUs: 5_000_000,
      next: {
        sourceAnchor: 10,
        serviceUsAnchor: 5_000_000,
        discontinuityReason: 'RECONNECT'
      }
    })
    expect(closed.observationEndUs).toBe(5_000_000)
    expect(closed.sourceAnchor).toBe(0)
    expect(opened.supersedesSegmentId).toBe(current.id)
    expect(opened.discontinuityReason).toBe('RECONNECT')
    expect(opened.sourceAnchor).toBe(10)
  })

  it('discontinuity join converts on the successor (half-open coverage)', () => {
    const current = asSegment(
      audioSampleAdapter({
        serviceRunId: 'r1',
        sourceId: 'mic',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 0
      })
    )
    const { closed, opened } = closeAndOpenSegment(current, {
      closedAtServiceUs: 1_000_000,
      next: {
        sourceAnchor: 48_000,
        serviceUsAnchor: 1_000_000,
        discontinuityReason: 'SAMPLE_DROP'
      }
    })
    const segs = [closed, asSegment(opened, { id: 'next' })]
    const atJoin = serviceUsFromSource(segs, 'AUDIO_SAMPLES', 'mic', 48_000)
    expect(atJoin).toEqual({ ok: true, serviceUs: 1_000_000, uncertaintyUs: opened.uncertaintyUs })
    const fromService = sourceFromServiceUs(segs, 'AUDIO_SAMPLES', 'mic', 1_000_000)
    expect(fromService.ok).toBe(true)
    if (fromService.ok) expect(fromService.source).toBe(48_000)
  })

  it('media PTS adapter uses rate ticks/sec', () => {
    const seg = asSegment(
      mediaPtsAdapter({
        serviceRunId: 'r1',
        sourceId: 'clip',
        ptsAnchor: 0,
        rate: 90_000,
        serviceUsAnchor: 0
      })
    )
    const result = serviceUsFromSource([seg], 'MEDIA_PTS', 'clip', 90_000)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.serviceUs).toBe(1_000_000)
  })
})
