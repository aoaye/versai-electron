import { createReviewClock } from '../../../src/shared/serviceReview/dualClock'
import {
  formatReviewGuide,
  formatReviewChapters,
  reviewMarkersForExport
} from '../../../src/shared/serviceReview/reviewExports'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'
import type { LiveLogItem } from '../../../src/shared/serviceReview/liveLog'
import type { NoteVersion } from '../../../src/shared/serviceUnderstanding/notes/types'
import type { TranscriptSegment } from '../../../src/shared/serviceTranscript'

const clock = createReviewClock({ startedAt: null, trimStartMs: 5000, trimEndMs: 55000 })
const events = [
  { id: 'old', eventType: 'SONG_STARTED', startMs: 0, payload: { title: 'Discarded' } },
  {
    id: 'one',
    eventType: 'SONG_STARTED',
    startMs: 5000,
    payload: { title: 'Opening' },
    supersedesEventId: 'old'
  },
  { id: 'two', eventType: 'SONG_ENDED', startMs: 14000, payload: { title: 'Opening' } }
] as ServiceEvent[]
const items = [
  { status: 'displayed', contentType: 'songs', title: 'Opening', startMs: 5000 },
  { status: 'missed', contentType: 'scriptures', title: 'Missed', startMs: 20000 },
  { status: 'displayed', contentType: 'scriptures', title: 'John 3:16', startMs: 25000 }
] as LiveLogItem[]
const highlights = [
  { id: 'm', text: 'Shown <img src=x>', startServiceUs: 38000000, endServiceUs: 40000000 }
] as TranscriptSegment[]
it('keeps only current boundaries, displayed references and timed highlights', () => {
  const markers = reviewMarkersForExport(events, items, highlights, { m: 'Intro\nsecond line' })
  expect(markers.map((m) => m.kind)).toEqual(['Song start', 'Song end', 'Scripture', 'Marker'])
  expect(formatReviewChapters(markers, clock, 50000)).toBe(
    '00:00 Opening\n00:20 John 3:16\n00:33 Intro second line'
  )
  expect(() => formatReviewChapters(markers, clock, 35000)).toThrow(/three chapters/)
})
it('exports accepted sections, scripture and escaped highlights, excluding drafts and partial sections', () => {
  const input = {
    clock,
    title: 'Title',
    date: 'Date',
    markdown: true,
    items,
    highlights,
    trimEndMs: 55000
  }
  const section = {
    title: 'Section',
    blocks: [{ kind: 'manual_locked', manual: { text: 'Approved' } }],
    startServiceUs: 9000000,
    endServiceUs: 10000000
  }
  const notes = {
    status: 'ACCEPTED',
    document: { sections: [section, { ...section, title: 'Partial', endServiceUs: 60000000 }] }
  } as unknown as NoteVersion
  const text = formatReviewGuide({ ...input, notes })
  expect(text).toContain('00:04 Section')
  expect(text).toContain('Approved')
  expect(text).toContain('00:20  John 3:16')
  expect(text).toContain('00:33  Shown \\<img src=x\\>')
  expect(text).not.toMatch(/Partial|Missed/)
  expect(formatReviewGuide({ ...input, notes: { ...notes, status: 'DRAFT' } })).not.toContain(
    'Approved'
  )
  expect(() => formatReviewGuide({ ...input, items: [], highlights: [] })).toThrow(/No reviewed/)
})

it('uses actual song boundaries despite display skew and retakes, preserving separate items with the same title', () => {
  const displays = ['a', 'a', 'b'].map((itemId, i) => ({
    id: String(i),
    eventType: 'AGENDA_ITEM_DISPLAYED',
    startMs: 5001 + i * 10000,
    payload: { itemId, itemType: 'song', title: 'Prayer' }
  })) as ServiceEvent[]
  const log = displays.map((e) => ({
    id: e.id,
    title: 'Prayer',
    startMs: e.startMs,
    status: 'displayed',
    contentType: 'songs'
  })) as LiveLogItem[]
  const started = {
    id: 'start',
    eventType: 'SONG_STARTED',
    startMs: 5000,
    payload: { itemId: 'a', title: 'Prayer' }
  } as ServiceEvent
  expect(
    reviewMarkersForExport([started, ...displays], log, [], {}).map((m) => m.serviceUs)
  ).toEqual([5000000, 25001000])
})

it('omits cut-off and unbounded highlights from chapter and marker material', () => {
  const segments = [
    { ...highlights[0], endServiceUs: null },
    { ...highlights[0], endServiceUs: 56000000 }
  ]
  expect(reviewMarkersForExport([], [], segments, { m: 'private' }, 55000)).toEqual([])
})
