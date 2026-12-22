import {
  buildLiveLogItems,
  collapseConsecutiveVerses,
  filterLiveLog,
  formatScriptureList,
  getAvailableContentTypes
} from '../../../src/shared/serviceReview/liveLog'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'

function makeDisplayEvent(
  id: string,
  itemType: 'scripture' | 'song' | 'media',
  title: string,
  startMs: number,
  extra?: Record<string, unknown>
): ServiceEvent {
  return {
    id,
    serviceRunId: 'run-1',
    sequence: Math.floor(startMs / 1000) + 1,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    startMs,
    endMs: null,
    payload: {
      payloadVersion: 1,
      itemId: id,
      itemType,
      title,
      ...extra
    } as ServiceEvent['payload'],
    supersedesEventId: null,
    createdAt: new Date(0)
  }
}

describe('VRS-423 liveLog helpers', () => {
  it('buckets Displayed, Mentioned, and Unused items and detects Impromptu only when an agenda exists', () => {
    const events = [
      makeDisplayEvent('ev-1', 'scripture', 'Ephesians 6:10 (KJV)', 10_000, {
        triggerSource: 'planned_agenda'
      }),
      makeDisplayEvent('ev-2', 'song', 'Way Maker', 20_000, {
        triggerSource: 'manual_search'
      })
    ]

    const noAgenda = buildLiveLogItems({ events })
    expect(noAgenda.every((i) => !i.impromptu)).toBe(true)

    const withAgenda = buildLiveLogItems({
      events,
      factOccurrences: [
        {
          id: 'fact-1',
          kind: 'MENTIONED_SCRIPTURE',
          status: 'INTERPRETED',
          startServiceUs: 30_000_000,
          payload: { label: 'John 3:16' }
        } as never
      ],
      alignmentPairs: [
        {
          id: 'pair-1',
          observation: 'MATCHED',
          actualOccurrenceId: 'ev-1',
          evidence: { matchBasis: 'stable_id', titleKey: 'Ephesians 6:10' }
        } as never,
        {
          id: 'pair-2',
          observation: 'ADDED',
          actualOccurrenceId: 'ev-2',
          evidence: { matchBasis: 'actual_only' }
        } as never,
        {
          id: 'pair-3',
          observation: 'SKIPPED',
          actualOccurrenceId: null,
          evidence: { matchBasis: 'none', titleKey: 'Closing Hymn' }
        } as never
      ]
    })

    expect(withAgenda.find((i) => i.id === 'ev-1')?.impromptu).toBe(false)
    expect(withAgenda.find((i) => i.id === 'ev-2')?.impromptu).toBe(true)
    expect(withAgenda.find((i) => i.status === 'mentioned')?.title).toBe('John 3:16')
    expect(withAgenda.find((i) => i.status === 'unused')?.title).toBe('Closing Hymn')
  })

  it('collapses consecutive verses in the same chapter into a single range entry', () => {
    const items = buildLiveLogItems({
      events: [
        makeDisplayEvent('1', 'scripture', 'Ephesians 6:10 (KJV)', 10_000),
        makeDisplayEvent('2', 'scripture', 'Ephesians 6:11 (KJV)', 20_000),
        makeDisplayEvent('3', 'scripture', 'Ephesians 6:12 (KJV)', 30_000),
        makeDisplayEvent('4', 'scripture', 'Romans 8:28 (KJV)', 40_000)
      ]
    })
    const collapsed = collapseConsecutiveVerses(items)
    expect(collapsed).toHaveLength(2)
    expect(collapsed[0]?.title).toBe('Ephesians 6:10–12 (KJV)')
    expect(collapsed[0]?.members).toHaveLength(3)
    expect(collapsed[1]?.title).toBe('Romans 8:28 (KJV)')
  })

  it('returns only content types present and formats deduplicated scripture lists', () => {
    const items = buildLiveLogItems({
      events: [
        makeDisplayEvent('1', 'scripture', 'Romans 8:28', 10_000),
        makeDisplayEvent('2', 'scripture', 'Romans 8:28', 20_000),
        makeDisplayEvent('3', 'song', 'Goodness of God', 30_000)
      ]
    })
    expect(getAvailableContentTypes(items, 'displayed')).toEqual(['scriptures', 'songs'])
    const entries = collapseConsecutiveVerses(items)
    expect(filterLiveLog(entries, { status: 'displayed', contentType: 'songs' })).toHaveLength(1)
    expect(formatScriptureList(entries)).toBe('Romans 8:28')
  })
})
