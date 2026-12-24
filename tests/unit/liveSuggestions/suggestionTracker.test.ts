import {
  GROUP_ALTERNATIVE_MAX_MARGIN,
  GROUP_ALTERNATIVE_MIN_SCORE,
  MAX_GROUP_CARDS,
  selectSuggestionGroup
} from '../../../src/shared/liveSuggestions/promotionScore'
import { SuggestionTracker } from '../../../src/shared/liveSuggestions/suggestionTracker'
import type { RetrievalCandidate } from '../../../src/shared/retrieval/fusion'

function candidate(
  id: string,
  promotionOverride: number
): {
  candidate: RetrievalCandidate
  promotionByRef: Record<string, number>
} {
  return {
    candidate: {
      canonicalVerseId: id,
      spanEndVerseId: id,
      score: 0.01,
      sources: ['semantic'],
      sourceRanks: { semantic: 1 },
      chunkIds: []
    },
    promotionByRef: { [id]: promotionOverride }
  }
}

describe('SuggestionTracker', () => {
  it('bounds scoring history during a long uninterrupted service', () => {
    let now = 0
    const tracker = new SuggestionTracker({}, { nowMs: () => now })
    for (let i = 0; i < 3600; i++) {
      now += 1000
      const entry = candidate(`verse-${i}`, 0.6)
      tracker.ingest({ candidates: [entry.candidate] })
    }
    expect(Object.keys(tracker.snapshot().trackerByRef)).toHaveLength(61)
  })
  it('promotes new strong evidence for an earlier unshown weak neighbor', () => {
    const tracker = new SuggestionTracker()
    const weak = candidate('JHN.3.16', 0.1)
    expect(
      tracker.ingest({ candidates: [weak.candidate], promotionByRef: weak.promotionByRef })
    ).toEqual([])
    const strong = candidate('JHN.3.16', 0.6)
    expect(
      tracker.ingest({ candidates: [strong.candidate], promotionByRef: strong.promotionByRef })[0]
        ?.canonicalVerseId
    ).toBe('JHN.3.16')
  })

  it('does not flip visibility every tick when scores oscillate', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.55, removeThreshold: 0.4, minDwellMs: 1000 },
      { nowMs: () => now }
    )

    const visibility: boolean[] = []
    for (let i = 0; i < 12; i++) {
      now += 100
      const score = i % 2 === 0 ? 0.58 : 0.52
      const entry = candidate('JHN.3.16', score)
      const cards = tracker.ingest({
        candidates: [entry.candidate],
        promotionByRef: entry.promotionByRef
      })
      visibility.push(cards.length > 0)
    }
    const flips = visibility.filter((v, i) => i > 0 && v !== visibility[i - 1]).length
    expect(flips).toBeLessThanOrEqual(1)
  })

  it('keeps promoted card through minimum dwell before removal', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.55, removeThreshold: 0.35, minDwellMs: 2000 },
      { nowMs: () => now }
    )

    const strong = candidate('JHN.3.16', 0.8)
    expect(
      tracker.ingest({ candidates: [strong.candidate], promotionByRef: strong.promotionByRef })
    ).toHaveLength(1)
    now += 500
    const weak = candidate('JHN.3.16', 0.2)
    expect(
      tracker.ingest({ candidates: [weak.candidate], promotionByRef: weak.promotionByRef })
    ).toHaveLength(1)
    now += 1600
    expect(
      tracker.ingest({ candidates: [weak.candidate], promotionByRef: weak.promotionByRef })
    ).toHaveLength(1)
    now += 2500
    expect(
      tracker.ingest({ candidates: [weak.candidate], promotionByRef: weak.promotionByRef })
    ).toHaveLength(1)
    now += 2500
    expect(
      tracker.ingest({ candidates: [weak.candidate], promotionByRef: weak.promotionByRef })
    ).toHaveLength(0)
  })

  it('retains incumbent rank when newcomer is within incumbency band', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      {
        promoteThreshold: 0.55,
        removeThreshold: 0.3,
        incumbencyBand: 0.05,
        minDwellMs: 0
      },
      { nowMs: () => now }
    )

    const first = candidate('JHN.3.16', 0.8)
    tracker.ingest({ candidates: [first.candidate], promotionByRef: first.promotionByRef })
    now += 50
    const cards = tracker.ingest({
      candidates: [candidate('JHN.3.16', 0.78).candidate, candidate('ROM.8.28', 0.76).candidate],
      promotionByRef: { 'JHN.3.16': 0.78, 'ROM.8.28': 0.76 }
    })
    expect(cards[0]?.canonicalVerseId).toBe('JHN.3.16')
  })
})

describe('selectSuggestionGroup (VRS-359)', () => {
  it('selects up to MAX_GROUP_CARDS when alternatives clear floor and margin, and rejects near-misses', () => {
    expect(selectSuggestionGroup([])).toEqual([])
    expect(MAX_GROUP_CARDS).toBe(2)

    const parallel = [
      { id: 'MAT.7.7', score: 0.82 },
      { id: 'LUK.11.9', score: 0.75 },
      { id: 'JHN.14.13', score: 0.72 }
    ]
    expect(selectSuggestionGroup(parallel).map((c) => c.id)).toEqual(['MAT.7.7', 'LUK.11.9'])

    const belowFloor = [
      { id: 'A', score: 0.72 },
      { id: 'B', score: GROUP_ALTERNATIVE_MIN_SCORE - 0.01 }
    ]
    expect(selectSuggestionGroup(belowFloor).map((c) => c.id)).toEqual(['A'])

    const outsideMargin = [
      { id: 'A', score: 0.9 },
      { id: 'B', score: 0.9 - GROUP_ALTERNATIVE_MAX_MARGIN - 0.01 }
    ]
    expect(selectSuggestionGroup(outsideMargin).map((c) => c.id)).toEqual(['A'])
  })

  it('surfaces tied 0.0164 pairs together and breaks same-tick ties by lexical/overlap evidence (VRS-363)', () => {
    expect(GROUP_ALTERNATIVE_MIN_SCORE).toBe(0.55)
    expect(GROUP_ALTERNATIVE_MAX_MARGIN).toBe(0.15)

    const now = 5000
    const tracker = new SuggestionTracker({}, { nowMs: () => now })

    // James 1:19 vs Philippians 4:1 (same RRF 0.0164, same promotion score 0.60, James has higher overlap)
    const cards = tracker.ingest({
      candidates: [
        {
          canonicalVerseId: 'PHP.4.1',
          spanEndVerseId: 'PHP.4.1',
          score: 0.0164,
          sources: ['semantic'],
          sourceRanks: { semantic: 1 },
          agreementCount: 1,
          lexicalOverlapCount: 2,
          lexicalOverlap: 0.4
        },
        {
          canonicalVerseId: 'JAS.1.19',
          spanEndVerseId: 'JAS.1.19',
          score: 0.0164,
          sources: ['semantic'],
          sourceRanks: { semantic: 1 },
          agreementCount: 1,
          lexicalOverlapCount: 4,
          lexicalOverlap: 0.75
        }
      ]
    })
    const group = selectSuggestionGroup(cards)
    expect(group.map((c) => c.canonicalVerseId)).toEqual(['JAS.1.19', 'PHP.4.1'])

    // James 1:25 vs Luke 12:43 (0.60 vs 0.60) both clear new 0.55 floor and 0.15 margin
    const tracker2 = new SuggestionTracker({}, { nowMs: () => now })
    const pair2 = tracker2.ingest({
      candidates: [
        {
          canonicalVerseId: 'LUK.12.43',
          spanEndVerseId: 'LUK.12.43',
          score: 0.0164,
          sources: ['semantic'],
          sourceRanks: { semantic: 1 },
          agreementCount: 1,
          lexicalOverlapCount: 2,
          lexicalOverlap: 0.4
        },
        {
          canonicalVerseId: 'JAS.1.25',
          spanEndVerseId: 'JAS.1.25',
          score: 0.0164,
          sources: ['semantic'],
          sourceRanks: { semantic: 1 },
          agreementCount: 1,
          lexicalOverlapCount: 3,
          lexicalOverlap: 0.65
        }
      ]
    })
    expect(selectSuggestionGroup(pair2).map((c) => c.canonicalVerseId)).toEqual([
      'JAS.1.25',
      'LUK.12.43'
    ])
  })
})

describe('stable close scores', () => {
  function replay(order: string[], scores: Record<string, number>, band = 0.05): string[] {
    let now = 0
    const tracker = new SuggestionTracker(
      { smoothingAlpha: 1, incumbencyBand: band },
      { nowMs: () => now }
    )
    const send = (ids: string[]): string[] =>
      tracker
        .ingest({
          candidates: ids.map((id) => candidate(id, scores[id]!).candidate),
          promotionByRef: scores
        })
        .map((c) => c.canonicalVerseId)
    // Seed map insertion order without promoting any candidate.
    tracker.ingest({
      candidates: order.map((id) => candidate(id, 0).candidate),
      promotionByRef: Object.fromEntries(order.map((id) => [id, 0]))
    })
    const ids = Object.keys(scores)
    for (let n = 1; n < ids.length; n++) {
      now += 100
      send(ids.slice(0, n))
    }
    now += 100
    return send(ids)
  }
  it('anchors overlapping bands to the highest score regardless of insertion order', () => {
    const scores = { 'GEN.1.1': 0.7, 'MAT.1.1': 0.74, 'ROM.1.1': 0.78 }
    for (const order of [
      Object.keys(scores),
      Object.keys(scores).reverse(),
      ['MAT.1.1', 'GEN.1.1', 'ROM.1.1']
    ]) {
      expect(replay(order, scores)).toEqual(['MAT.1.1', 'ROM.1.1', 'GEN.1.1'])
    }
  })
  it('breaks simultaneous exact ties by stable ID even with zero incumbency', () => {
    for (const band of [0, 0.05]) {
      const tracker = new SuggestionTracker({ incumbencyBand: band })
      const ids = ['ROM.1.1', 'GEN.1.1']
      expect(
        tracker
          .ingest({
            candidates: ids.map((id) => candidate(id, 0.8).candidate),
            promotionByRef: Object.fromEntries(ids.map((id) => [id, 0.8]))
          })
          .map((c) => c.canonicalVerseId)
      ).toEqual([...ids].reverse())
    }
  })
})
