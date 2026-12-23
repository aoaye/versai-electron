import {
  formatRawTranscriptJson,
  formatRawTranscriptMarkdown,
  formatServiceRecap,
  formatSongReportCsv
} from '../../../src/shared/serviceReview/recapAndExports'
import {
  collapseConsecutiveVerses,
  buildLiveLogItems
} from '../../../src/shared/serviceReview/liveLog'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'
import type { TranscriptSegment } from '../../../src/shared/serviceTranscript'

const events: ServiceEvent[] = [
  {
    id: 'e1',
    serviceRunId: 'run-1',
    sequence: 1,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs: 65_000,
    endMs: null,
    payload: {
      payloadVersion: 1,
      itemId: 'song-1',
      itemType: 'song',
      title: 'Great Is Thy Faithfulness, Lord'
    } as ServiceEvent['payload'],
    supersedesEventId: null,
    createdAt: new Date(0)
  },
  {
    id: 'e2',
    serviceRunId: 'run-1',
    sequence: 2,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs: 120_000,
    endMs: null,
    payload: {
      payloadVersion: 1,
      itemId: 'song-1',
      itemType: 'song',
      title: 'Great Is Thy Faithfulness, Lord'
    } as ServiceEvent['payload'],
    supersedesEventId: null,
    createdAt: new Date(0)
  },
  {
    id: 'e3',
    serviceRunId: 'run-1',
    sequence: 3,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs: 300_000,
    endMs: null,
    payload: {
      payloadVersion: 1,
      itemId: 'scr-1',
      itemType: 'scripture',
      title: 'Psalm 23:1'
    } as ServiceEvent['payload'],
    supersedesEventId: null,
    createdAt: new Date(0)
  }
]

const segments: TranscriptSegment[] = [
  {
    id: 's1',
    sessionId: 'sess-1',
    serviceRunId: 'run-1',
    sequence: 1,
    text: 'Welcome to Sunday worship.',
    contentHash: 'h1',
    startServiceUs: 5_000_000,
    endServiceUs: 9_000_000,
    hypothesisWindowStartMs: 5000,
    hypothesisWindowEndMs: 9000,
    language: 'en',
    confidence: 0.9,
    supersedesSegmentId: null,
    createdAt: new Date(0)
  }
]

describe('VRS-423 recapAndExports helpers', () => {
  it('formats plain-text Copy Recap with title, metadata, scriptures, songs, and highlights', () => {
    const liveLog = collapseConsecutiveVerses(buildLiveLogItems({ events }))
    const recap = formatServiceRecap({
      title: 'Sunday Morning',
      dateLabel: 'Dec 21, 2026',
      series: 'Foundations',
      serviceType: 'Sunday Service',
      summaryText: null,
      liveLog,
      highlightedQuotes: ['God is faithful always.']
    })
    expect(recap).toContain('Sunday Morning')
    expect(recap).toContain('Dec 21, 2026 · Foundations · Sunday Service')
    expect(recap).toContain('• Psalm 23:1')
    expect(recap).toContain('• Great Is Thy Faithfulness, Lord')
    expect(recap).toContain('> God is faithful always.')
    expect(recap).not.toContain('Summary')
  })

  it.each(['=1+2', '  +1', '-1', '@name', '＝1'])('exports imported title %s as text', (title) => {
    const song = { ...events[0], payload: { ...events[0].payload, title } } as ServiceEvent
    expect(formatSongReportCsv([song])).toContain("'" + title + ',1,01:05')
    expect(song.payload).toMatchObject({ title })
  })

  it('escapes Song Report CSV fields properly', () => {
    const csv = formatSongReportCsv(events)
    expect(csv).toBe('Title,Times Displayed,First Shown\n"Great Is Thy Faithfulness, Lord",2,01:05')
  })

  it('serializes raw transcript to Markdown and JSON', () => {
    const md = formatRawTranscriptMarkdown({
      title: 'Sunday',
      dateLabel: 'Dec 21, 2026',
      segments,
      speakerLabelForSegment: () => 'Pastor Chris'
    })
    expect(md).toContain('**[00:05] Pastor Chris:** Welcome to Sunday worship.')

    const parsed = JSON.parse(
      formatRawTranscriptJson({
        serviceRunId: 'run-1',
        title: 'Sunday',
        segments,
        speakerLabelForSegment: () => null
      })
    ) as { segments: Array<{ text: string; speaker: string | null }> }
    expect(parsed.segments[0]?.text).toBe('Welcome to Sunday worship.')
    expect(parsed.segments[0]?.speaker).toBeNull()
  })
})
