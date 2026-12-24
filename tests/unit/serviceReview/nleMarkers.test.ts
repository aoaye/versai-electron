import { ltcFrameAdapter } from '../../../src/shared/serviceClockAdapters'
import { createReviewClock } from '../../../src/shared/serviceReview/dualClock'
import { formatMarkersCsv, formatMarkersEdl } from '../../../src/shared/serviceReview/nleMarkers'

const ltc = {
  ...ltcFrameAdapter({
    serviceRunId: 'run',
    sourceId: 'ltc',
    frameAnchor: 1799,
    frameRate: 29.97,
    dropFrame: true,
    serviceUsAnchor: 1_000_000
  }),
  id: 'segment',
  createdAt: new Date(0),
  closedAt: null,
  observationEndUs: 2_000_000
}
const startedAt = '2026-03-16T23:59:58Z'
const clock = createReviewClock({
  startedAt,
  trimStartMs: 1000,
  trimEndMs: 2000,
  clockMappingSegments: [ltc]
})
const first = { serviceUs: 1_000_000, kind: 'Song', title: 'Hymn, "Peace"' }
const second = { serviceUs: 1_033_367, kind: 'Cue', title: 'Prayer' }
const excluded = { serviceUs: 2_000_000, kind: 'Cue', title: 'Excluded' }
const markers = [second, first, excluded, first, { ...first, serviceUs: 999_999 }]

describe('Editor markers', () => {
  it('orders and deduplicates in-window events with one-frame Premiere CSV spans', () => {
    expect(formatMarkersCsv(markers, clock).split('\r\n')).toEqual([
      'Marker Name,Description,In,Out,Duration,Marker Type',
      '"Hymn, ""Peace""",Song · LTC · 29.97-DF,00:00:59:29,00:01:00:02,00:00:00:01,Comment',
      'Prayer,Cue · LTC · 29.97-DF,00:01:00:02,00:01:00:03,00:00:00:01,Comment',
      ''
    ])
    expect(markers[0]).toBe(second)
  })
  it('writes CMX events with identical source/record spans and Resolve metadata', () => {
    expect(formatMarkersEdl(markers, clock).split('\r\n')).toEqual([
      'TITLE: VersAI Markers',
      'FCM: DROP FRAME',
      '',
      '001  AX       V     C        00:00:59:29 00:01:00:02 00:00:59:29 00:01:00:02',
      'Song - LTC - 29.97-DF |C:Blue |M:Hymn, "Peace" |D:1',
      '',
      '002  AX       V     C        00:01:00:02 00:01:00:03 00:01:00:02 00:01:00:03',
      'Cue - LTC - 29.97-DF |C:Blue |M:Prayer |D:1',
      ''
    ])
  })
  it('labels wall estimates, wraps midnight and protects text fields', () => {
    const wall = createReviewClock({ startedAt })
    const unsafe = [{ serviceUs: 1_999_999, title: '\t=4\r\n|D:900', kind: '＋7\u2028|M:Injected' }]
    const csv = formatMarkersCsv(unsafe, wall)
    expect(csv).toContain("'=4 |D:900,'＋7 |M:Injected · Wall UTC · 30,23:59:59:29,00:00:00:00")
    const edl = formatMarkersEdl(unsafe, wall)
    expect(edl).toContain('FCM: NON-DROP FRAME')
    expect(edl).toContain('＋7 /M:Injected - Wall UTC - 30 |C:Blue |M:=4 /D:900 |D:1')
  })
  it.each([formatMarkersCsv, formatMarkersEdl])(
    'refuses empty, unavailable and mixed-rate exports',
    (format) => {
      expect(() => format([excluded], clock)).toThrow(/No editor markers/)
      expect(() => format([first], createReviewClock({ startedAt: null }))).toThrow(/unavailable/)
      expect(() =>
        format([first, excluded], createReviewClock({ startedAt, clockMappingSegments: [ltc] }))
      ).toThrow(/Mixed frame rates/)
    }
  )
})
