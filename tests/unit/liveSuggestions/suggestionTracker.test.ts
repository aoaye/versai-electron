import { SuggestionTracker } from '../../../src/shared/liveSuggestions/suggestionTracker'
import type { RetrievalCandidate } from '../../../src/shared/retrieval/fusion'

function candidate(id: string, score: number): RetrievalCandidate {
  return {
    canonicalVerseId: id,
    spanEndVerseId: id,
    score,
    sources: ['semantic'],
    chunkIds: []
  }
}

describe('SuggestionTracker', () => {
  it('does not flip visibility every tick when scores oscillate', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.02, removeThreshold: 0.01, minDwellMs: 1000 },
      { nowMs: () => now }
    )

    const visibility: boolean[] = []
    for (let i = 0; i < 12; i++) {
      now += 100
      const score = i % 2 === 0 ? 0.021 : 0.019
      const cards = tracker.ingest({ candidates: [candidate('JHN.3.16', score)] })
      visibility.push(cards.length > 0)
    }
    const flips = visibility.filter((v, i) => i > 0 && v !== visibility[i - 1]).length
    expect(flips).toBeLessThanOrEqual(1)
  })

  it('keeps promoted card through minimum dwell before removal', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.02, removeThreshold: 0.012, minDwellMs: 2000 },
      { nowMs: () => now }
    )

    expect(tracker.ingest({ candidates: [candidate('JHN.3.16', 0.05)] })).toHaveLength(1)
    now += 500
    expect(tracker.ingest({ candidates: [candidate('JHN.3.16', 0.005)] })).toHaveLength(1)
    now += 1600
    expect(tracker.ingest({ candidates: [candidate('JHN.3.16', 0.005)] })).toHaveLength(1)
    now += 2500
    expect(tracker.ingest({ candidates: [candidate('JHN.3.16', 0.001)] })).toHaveLength(1)
    now += 2500
    expect(tracker.ingest({ candidates: [candidate('JHN.3.16', 0.001)] })).toHaveLength(0)
  })

  it('retains incumbent rank when newcomer is within incumbency band', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      {
        promoteThreshold: 0.02,
        removeThreshold: 0.005,
        incumbencyBand: 0.01,
        minDwellMs: 0
      },
      { nowMs: () => now }
    )

    tracker.ingest({ candidates: [candidate('JHN.3.16', 0.05)] })
    now += 50
    const cards = tracker.ingest({
      candidates: [candidate('JHN.3.16', 0.048), candidate('ROM.8.28', 0.047)]
    })
    expect(cards[0]?.canonicalVerseId).toBe('JHN.3.16')
  })
})
