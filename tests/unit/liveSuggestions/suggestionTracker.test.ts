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
})
