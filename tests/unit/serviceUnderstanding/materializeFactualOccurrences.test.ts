import { materializeFactualOccurrences } from '../../../src/shared/serviceUnderstanding/materializeFactualOccurrences'

describe('materializeFactualOccurrences (CLN-14)', () => {
  it('pairs SONG_STARTED / SONG_ENDED and respects emitOrphanSongEnded', () => {
    const events = [
      {
        id: 'ev-1',
        dataLevel: 'FACTUAL',
        eventType: 'SONG_STARTED',
        startMs: 1_000,
        payload: { itemId: 'song-1', title: 'Amazing Grace' }
      },
      {
        id: 'ev-2',
        dataLevel: 'FACTUAL',
        eventType: 'SONG_ENDED',
        startMs: 5_000,
        payload: { itemId: 'song-1', title: 'Amazing Grace' }
      },
      {
        id: 'ev-orphan',
        dataLevel: 'FACTUAL',
        eventType: 'SONG_ENDED',
        startMs: 8_000,
        payload: { itemId: 'song-2', title: 'Orphan Song' }
      }
    ]

    const withoutOrphan = materializeFactualOccurrences({
      events,
      emitOrphanSongEnded: false
    })
    expect(withoutOrphan).toHaveLength(1)
    expect(withoutOrphan[0]).toMatchObject({
      kind: 'song',
      resourceId: 'song-1',
      title: 'Amazing Grace',
      startServiceUs: 1_000_000,
      endServiceUs: 5_000_000,
      evidenceEventIds: ['ev-1', 'ev-2']
    })

    const withOrphan = materializeFactualOccurrences({
      events,
      emitOrphanSongEnded: true
    })
    expect(withOrphan).toHaveLength(2)
    expect(withOrphan[1]).toMatchObject({
      kind: 'song',
      resourceId: 'song-2',
      startServiceUs: 8_000_000,
      endServiceUs: 8_000_000,
      evidenceEventIds: ['ev-orphan']
    })
  })

  it('ignores non-FACTUAL events and applies pointDisplayDurationUs + includeKinds + timelineSegments', () => {
    const out = materializeFactualOccurrences({
      timelineSegments: [
        {
          linkedResources: [
            {
              kind: 'scripture',
              resourceId: 'John 3:16',
              title: 'John 3:16',
              startServiceUs: 2_000_000,
              endServiceUs: null,
              evidenceEventIds: ['ev-seg']
            }
          ]
        }
      ],
      events: [
        {
          id: 'ev-interp',
          dataLevel: 'INTERPRETED',
          eventType: 'AGENDA_ITEM_DISPLAYED',
          startMs: 1_000,
          payload: { itemType: 'scripture', itemId: 'Gen 1:1' }
        },
        {
          id: 'ev-song-agenda',
          dataLevel: 'FACTUAL',
          eventType: 'AGENDA_ITEM_DISPLAYED',
          startMs: 3_000,
          payload: { itemType: 'song', itemId: 'song-ignored' }
        },
        {
          id: 'ev-new',
          dataLevel: 'FACTUAL',
          eventType: 'AGENDA_ITEM_DISPLAYED',
          startMs: 4_000,
          payload: { itemType: 'scripture', itemId: 'Romans 8:28', title: 'Romans 8:28' }
        }
      ],
      includeKinds: ['scripture'],
      pointDisplayDurationUs: 1
    })

    expect(out).toHaveLength(2)
    expect(out[0]?.resourceId).toBe('John 3:16')
    expect(out[1]).toMatchObject({
      kind: 'scripture',
      resourceId: 'Romans 8:28',
      startServiceUs: 4_000_000,
      endServiceUs: 4_000_001
    })
  })
})
