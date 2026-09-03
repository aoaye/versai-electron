import {
  extractFactOccurrences,
  mergeFactPolicy,
  quoteConservedInSegments,
  type FactParseReference
} from '../../../../src/shared/serviceUnderstanding/facts'

const parseOk: FactParseReference = (text) => {
  if (/FakeBook/i.test(text)) {
    return { ok: false, error: { code: 'unknown_book', message: 'unknown' } }
  }
  if (/John\s+3:16/i.test(text)) {
    return {
      ok: true,
      value: {
        canonicalIds: ['JHN.3.16'],
        bookId: 'JHN',
        label: 'John 3:16'
      }
    }
  }
  if (/Romans\s+8:28/i.test(text)) {
    return {
      ok: true,
      value: {
        canonicalIds: ['ROM.8.28'],
        bookId: 'ROM',
        label: 'Romans 8:28'
      }
    }
  }
  return { ok: false, error: { code: 'malformed', message: 'malformed' } }
}

describe('fact extractor (VRS-224)', () => {
  it('derives displayed scripture/song from factual events distinct from mentions', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [
        {
          id: 'seg-1',
          linkedResources: [
            {
              kind: 'scripture',
              resourceId: 'scripture-1',
              title: 'John 3:16',
              startServiceUs: 5_000_000,
              endServiceUs: 10_000_000,
              evidenceEventIds: ['ev-display']
            },
            {
              kind: 'song',
              resourceId: 'song-1',
              title: 'Amazing Grace',
              startServiceUs: 20_000_000,
              endServiceUs: 40_000_000,
              evidenceEventIds: ['ev-song']
            }
          ]
        }
      ],
      events: [],
      tipSegments: [
        {
          id: 't1',
          text: 'As we heard, Romans 8:28 reminds us that God works for good.',
          startServiceUs: 50_000_000,
          endServiceUs: 60_000_000
        }
      ],
      parseReference: parseOk
    })

    const displayedScripture = occurrences.filter((o) => o.kind === 'DISPLAYED_SCRIPTURE')
    const displayedSong = occurrences.filter((o) => o.kind === 'DISPLAYED_SONG')
    const mentions = occurrences.filter((o) => o.kind === 'MENTIONED_SCRIPTURE')

    expect(displayedScripture).toHaveLength(1)
    expect(displayedScripture[0]!.status).toBe('CONFIRMED')
    expect(displayedScripture[0]!.source).toBe('FACTUAL')
    expect(displayedSong).toHaveLength(1)
    expect(displayedSong[0]!.status).toBe('CONFIRMED')
    expect(mentions).toHaveLength(1)
    expect(mentions[0]!.status).toBe('PROPOSED')
    expect(mentions[0]!.source).toBe('INTERPRETED')
    expect(mentions[0]!.evidence.segmentIds).toEqual(['t1'])
    expect(mentions[0]!.payload.canonicalIds).toContain('ROM.8.28')
  })

  it('copies exact quote text byte-equivalent from transcript', () => {
    const quoteInner = 'For God so loved the world'
    const text = `He said "${quoteInner}" with conviction.`
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'tq',
          text,
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ],
      parseReference: parseOk
    })

    const quotes = occurrences.filter((o) => o.kind === 'EXACT_QUOTE')
    expect(quotes).toHaveLength(1)
    expect(quotes[0]!.payload.quoteText).toBe(quoteInner)
    expect(text.includes(quotes[0]!.payload.quoteText!)).toBe(true)
    expect(
      quoteConservedInSegments(
        quotes[0]!.payload.quoteText!,
        [{ id: 'tq', text, startServiceUs: 0, endServiceUs: 0 }],
        ['tq']
      )
    ).toBe(true)
  })

  it('does not invent action items from bare imperatives', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'ti',
          text: 'Stand up. Sit down. Pray now. Listen carefully to the Word.',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ],
      parseReference: parseOk
    })

    expect(occurrences.filter((o) => o.kind === 'ACTION_ITEM')).toHaveLength(0)
    expect(occurrences.filter((o) => o.kind === 'DECISION')).toHaveLength(0)
  })

  it('extracts explicit decisions and actions as PROPOSED with evidence', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'ta',
          text: 'We decided to start a midweek prayer. We will follow up with the team next Sunday.',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ],
      parseReference: parseOk
    })

    const decisions = occurrences.filter((o) => o.kind === 'DECISION')
    const actions = occurrences.filter((o) => o.kind === 'ACTION_ITEM')
    expect(decisions.length).toBeGreaterThanOrEqual(1)
    expect(actions.length).toBeGreaterThanOrEqual(1)
    for (const o of [...decisions, ...actions]) {
      expect(o.status).toBe('PROPOSED')
      expect(o.evidence.segmentIds).toEqual(['ta'])
      expect(o.evidence.charStart).toBeGreaterThanOrEqual(0)
    }
  })

  it('rejects unresolvable scripture spans rather than inventing facts', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'tu',
          text: 'Please open FakeBook 99:1 for tonight.',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ],
      parseReference: parseOk
    })

    const mentions = occurrences.filter((o) => o.kind === 'MENTIONED_SCRIPTURE')
    expect(mentions.every((m) => m.status === 'UNRESOLVED' || m.status === 'PROPOSED')).toBe(true)
    // parseOk fails FakeBook → skip (reject), so no confident fact
    expect(mentions.filter((m) => m.status === 'PROPOSED')).toHaveLength(0)
  })

  it('emits UNRESOLVED when parseReference is missing', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'tn',
          text: 'Open John 3:16 with me.',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ]
      // no parseReference
    })
    const mentions = occurrences.filter((o) => o.kind === 'MENTIONED_SCRIPTURE')
    expect(mentions.length).toBeGreaterThanOrEqual(1)
    expect(mentions.every((m) => m.status === 'UNRESOLVED')).toBe(true)
    expect(mentions.every((m) => m.confidence === 0)).toBe(true)
  })

  it('deduplicates repeated displayed scripture within a version', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [
        {
          id: 's1',
          linkedResources: [
            {
              kind: 'scripture',
              resourceId: 'scripture-1',
              title: 'John 3:16',
              startServiceUs: 5_000_000,
              endServiceUs: 8_000_000,
              evidenceEventIds: ['ev-1']
            }
          ]
        }
      ],
      events: [
        {
          id: 'ev-2',
          eventType: 'AGENDA_ITEM_DISPLAYED',
          dataLevel: 'FACTUAL',
          startMs: 5_000,
          payload: {
            itemId: 'scripture-1',
            itemType: 'scripture',
            title: 'John 3:16'
          }
        }
      ],
      tipSegments: [],
      parseReference: parseOk,
      policy: mergeFactPolicy()
    })

    const displayed = occurrences.filter((o) => o.kind === 'DISPLAYED_SCRIPTURE')
    expect(displayed).toHaveLength(1)
    expect(displayed[0]!.evidence.eventIds).toEqual(expect.arrayContaining(['ev-1', 'ev-2']))
  })

  it('deduplicates mentioned scripture overlapping same displayed resource time', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [
        {
          id: 's1',
          linkedResources: [
            {
              kind: 'scripture',
              resourceId: 'scripture-1',
              title: 'John 3:16',
              startServiceUs: 1_000_000,
              endServiceUs: 10_000_000,
              evidenceEventIds: ['ev-1']
            }
          ]
        }
      ],
      events: [],
      tipSegments: [
        {
          id: 'tm',
          text: 'As displayed, John 3:16 is our text.',
          startServiceUs: 2_000_000,
          endServiceUs: 5_000_000
        }
      ],
      parseReference: parseOk
    })

    const mentions = occurrences.filter((o) => o.kind === 'MENTIONED_SCRIPTURE')
    expect(mentions).toHaveLength(0)
  })

  it('matches lowercase ASR scripture mentions via case-insensitive candidate scan', () => {
    const occurrences = extractFactOccurrences({
      timelineSegments: [],
      events: [],
      tipSegments: [
        {
          id: 'tm',
          text: 'turn with me to john 3:16',
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000
        }
      ],
      parseReference: parseOk
    })
    const mentions = occurrences.filter((o) => o.kind === 'MENTIONED_SCRIPTURE')
    expect(mentions).toHaveLength(1)
    expect(mentions[0]!.status).toBe('PROPOSED')
  })
})
