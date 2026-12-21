import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  computePromotionScore,
  DEFAULT_PROMOTION_TRACKER_THRESHOLDS,
  PROMOTION_SCORE_POLICY_VERSION,
  rankEvidenceStrength
} from '../../../src/shared/liveSuggestions/promotionScore'
import { SuggestionTracker } from '../../../src/shared/liveSuggestions/suggestionTracker'
import type { RetrievalCandidate, RetrievalSource } from '../../../src/shared/retrieval/fusion'
import { reciprocalRankScore } from '../../../src/shared/retrieval/fusion'

const gatesPath = join(
  __dirname,
  '../../../scripts/live-scripture-benchmark/promotion-thresholds.v1.json'
)

function candidate(options: {
  id: string
  sources: RetrievalSource[]
  sourceRanks?: Partial<Record<RetrievalSource, number>>
  agreementCount?: number
  rrfK?: number
  semanticScore?: number
  semanticMargin?: number
  lexicalOverlap?: number
  lexicalOverlapCount?: number
}): RetrievalCandidate {
  const rrfK = options.rrfK ?? 60
  const ranks = options.sourceRanks ?? Object.fromEntries(options.sources.map((s) => [s, 1]))
  let score = 0
  for (const source of options.sources) {
    const rank = ranks[source] ?? 1
    score += reciprocalRankScore(rank, rrfK)
  }
  return {
    canonicalVerseId: options.id,
    spanEndVerseId: options.id,
    score,
    sources: options.sources,
    sourceRanks: ranks,
    chunkIds: [],
    agreementCount: options.agreementCount ?? 0,
    ...(options.semanticScore !== undefined ? { semanticScore: options.semanticScore } : {}),
    ...(options.semanticMargin !== undefined ? { semanticMargin: options.semanticMargin } : {}),
    ...(options.lexicalOverlap !== undefined ? { lexicalOverlap: options.lexicalOverlap } : {}),
    ...(options.lexicalOverlapCount !== undefined
      ? { lexicalOverlapCount: options.lexicalOverlapCount }
      : {})
  }
}

describe('promotionScore (VRS-322)', () => {
  it('keeps raw RRF on the evidence payload without treating it as confidence', () => {
    const c = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 }
    })
    const promotion = computePromotionScore(c)
    expect(promotion.raw.rrfScore).toBeCloseTo(reciprocalRankScore(1, 60))
    expect(promotion.raw.rrfScore).toBeLessThan(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )
    expect(promotion.value).toBeGreaterThanOrEqual(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )
    expect(promotion.policyVersion).toBe(PROMOTION_SCORE_POLICY_VERSION)
  })

  it('promotes a rank-one semantic-only paraphrase', () => {
    const promotion = computePromotionScore(
      candidate({
        id: 'ROM.8.28',
        sources: ['semantic'],
        sourceRanks: { semantic: 1 }
      })
    )
    expect(promotion.value).toBeGreaterThanOrEqual(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )
    expect(promotion.reasons).toContain('semantic_rank1')
  })

  it('abstains on weak single-source rank-5 evidence', () => {
    const promotion = computePromotionScore(
      candidate({
        id: 'GEN.1.1',
        sources: ['semantic'],
        sourceRanks: { semantic: 5 }
      })
    )
    expect(promotion.value).toBeLessThan(DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold)
    expect(promotion.reasons).toContain('below_promote_threshold')
  })

  it('abstains on lexical-only rank-1 under conservative weights', () => {
    const promotion = computePromotionScore(
      candidate({
        id: 'PSA.23.1',
        sources: ['lexical'],
        sourceRanks: { lexical: 1 }
      })
    )
    expect(promotion.value).toBeLessThan(DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold)
  })

  it('promotes explicit references and multi-source agreement', () => {
    const reference = computePromotionScore(
      candidate({
        id: 'JHN.3.16',
        sources: ['reference'],
        sourceRanks: { reference: 1 }
      })
    )
    expect(reference.value).toBeGreaterThanOrEqual(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )

    const agreement = computePromotionScore(
      candidate({
        id: 'JHN.3.16',
        sources: ['lexical', 'semantic'],
        sourceRanks: { lexical: 1, semantic: 2 },
        agreementCount: 3
      })
    )
    expect(agreement.value).toBeGreaterThanOrEqual(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )
  })

  it('decays rank evidence without treating rank as probability', () => {
    expect(rankEvidenceStrength(1)).toBe(1)
    expect(rankEvidenceStrength(2)).toBeLessThan(1)
    expect(rankEvidenceStrength(8)).toBeLessThan(rankEvidenceStrength(2))
  })
})

describe('promotion-thresholds.v1.json (VRS-322)', () => {
  it('freezes regression-only gates that cannot enable automation', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      policyVersion: string
      automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
      tracker: { promoteThreshold: number; removeThreshold: number }
      cases: Record<string, { expectPromote?: boolean }>
    }
    expect(gates.policyVersion).toBe(PROMOTION_SCORE_POLICY_VERSION)
    expect(gates.automation.allowAutoSelect).toBe(false)
    expect(gates.automation.allowAutoDisplayScripture).toBe(false)
    expect(gates.tracker.promoteThreshold).toBe(
      DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold
    )
    expect(gates.cases.semantic_only_rank1_paraphrase.expectPromote).toBe(true)
    expect(gates.cases.weak_single_source_rank5.expectPromote).toBe(false)
  })
})

describe('SuggestionTracker promotion path (VRS-322)', () => {
  it('promotes semantic-only rank-1 that raw RRF could not clear', () => {
    const tracker = new SuggestionTracker({}, { nowMs: () => 0 })
    const semanticOnly = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 }
    })
    expect(semanticOnly.score).toBeLessThan(0.018)
    const cards = tracker.ingest({ candidates: [semanticOnly] })
    expect(cards).toHaveLength(1)
    expect(cards[0]?.score).toBeGreaterThanOrEqual(0.55)
  })

  it('abstains on weak noisy single-source input', () => {
    const tracker = new SuggestionTracker({}, { nowMs: () => 0 })
    const cards = tracker.ingest({
      candidates: [
        candidate({
          id: 'GEN.1.1',
          sources: ['semantic'],
          sourceRanks: { semantic: 8 }
        })
      ]
    })
    expect(cards).toHaveLength(0)
  })

  it('does not flip visibility every tick when promotion scores oscillate', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.55, removeThreshold: 0.4, minDwellMs: 1000 },
      { nowMs: () => now }
    )
    const visibility: boolean[] = []
    for (let i = 0; i < 12; i++) {
      now += 100
      const score = i % 2 === 0 ? 0.58 : 0.52
      const cards = tracker.ingest({
        candidates: [candidate({ id: 'JHN.3.16', sources: ['semantic'] })],
        promotionByRef: { 'JHN.3.16': score }
      })
      visibility.push(cards.length > 0)
    }
    const flips = visibility.filter((v, i) => i > 0 && v !== visibility[i - 1]).length
    expect(flips).toBeLessThanOrEqual(1)
  })

  it('keeps promoted card through minimum dwell before removal', () => {
    let now = 0
    const tracker = new SuggestionTracker(
      { promoteThreshold: 0.55, removeThreshold: 0.4, minDwellMs: 2000 },
      { nowMs: () => now }
    )
    expect(
      tracker.ingest({
        candidates: [candidate({ id: 'JHN.3.16', sources: ['semantic'] })],
        promotionByRef: { 'JHN.3.16': 0.8 }
      })
    ).toHaveLength(1)
    now += 500
    expect(
      tracker.ingest({
        candidates: [candidate({ id: 'JHN.3.16', sources: ['semantic'] })],
        promotionByRef: { 'JHN.3.16': 0.1 }
      })
    ).toHaveLength(1)
    now += 4000
    expect(
      tracker.ingest({
        candidates: [candidate({ id: 'JHN.3.16', sources: ['semantic'] })],
        promotionByRef: { 'JHN.3.16': 0.1 }
      })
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
    tracker.ingest({
      candidates: [candidate({ id: 'JHN.3.16', sources: ['semantic'] })],
      promotionByRef: { 'JHN.3.16': 0.8 }
    })
    now += 50
    const cards = tracker.ingest({
      candidates: [
        candidate({ id: 'JHN.3.16', sources: ['semantic'] }),
        candidate({ id: 'ROM.8.28', sources: ['semantic'] })
      ],
      promotionByRef: { 'JHN.3.16': 0.78, 'ROM.8.28': 0.76 }
    })
    expect(cards[0]?.canonicalVerseId).toBe('JHN.3.16')
  })
})

describe('VRS-354 semantic margin & cross-translation lexical overlap promotion', () => {
  it('boosts a rank-1 semantic hit with strong margin or score into immediate promotion', () => {
    const strongSemantic = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 },
      semanticScore: 0.74,
      semanticMargin: 0.08
    })
    const result = computePromotionScore(strongSemantic)
    expect(result.reasons).toContain('semantic_strong_margin')
    expect(result.value).toBeGreaterThanOrEqual(0.55)
  })

  it('boosts a rank-1/2 semantic hit with cross-translation lexical overlap', () => {
    const looseQuote = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 2 },
      semanticScore: 0.58,
      semanticMargin: 0.02,
      lexicalOverlap: 0.8,
      lexicalOverlapCount: 4
    })
    const result = computePromotionScore(looseQuote)
    expect(result.reasons).toContain('semantic_lexical_overlap')
    expect(result.value).toBeGreaterThanOrEqual(0.55)
  })

  it('requires rank-2 semantic overlap above the 0.528 threshold boundary to promote', () => {
    const borderline = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 2 },
      lexicalOverlap: 0.45,
      lexicalOverlapCount: 3
    })
    const borderlineResult = computePromotionScore(borderline)
    expect(borderlineResult.reasons).toContain('semantic_lexical_overlap')
    expect(borderlineResult.value).toBeLessThan(0.55)

    const aboveBoundary = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 2 },
      lexicalOverlap: 0.55,
      lexicalOverlapCount: 4
    })
    expect(computePromotionScore(aboveBoundary).value).toBeGreaterThanOrEqual(0.55)
  })

  it('does not boost weak semantic hits below margin/overlap gates (VRS-322 negative control)', () => {
    const weakSemantic = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 3 },
      semanticScore: 0.45,
      semanticMargin: 0.01,
      lexicalOverlap: 0.25,
      lexicalOverlapCount: 2
    })
    const result = computePromotionScore(weakSemantic)
    expect(result.reasons).not.toContain('semantic_strong_margin')
    expect(result.reasons).not.toContain('semantic_lexical_overlap')
    expect(result.value).toBeLessThan(0.55)
  })
})

describe('VRS-363 semantic-only calibration & short-fragment gating', () => {
  it('suppresses weak uncorroborated semantic-only casual conversation hits', () => {
    const casual = candidate({
      id: 'PSA.1.1',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 },
      semanticScore: 0.68,
      semanticMargin: 0.02,
      lexicalOverlap: 0.15,
      lexicalOverlapCount: 1
    })
    const result = computePromotionScore(casual, {
      queryContext: { wordCount: 8, triggerReason: 'segment_finality' }
    })
    expect(result.reasons).toContain('weak_uncorroborated_semantic')
    expect(result.value).toBeCloseTo(0.48, 2)
    expect(result.value).toBeLessThan(0.55)
  })

  it('promotes high-cosine solo and strong-margin semantic hits', () => {
    const solo = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 },
      semanticScore: 0.78,
      semanticMargin: 0.02
    })
    expect(computePromotionScore(solo).reasons).toContain('semantic_strong_margin')
    expect(computePromotionScore(solo).value).toBeGreaterThanOrEqual(0.55)

    const marginBacked = candidate({
      id: 'JHN.3.16',
      sources: ['semantic'],
      sourceRanks: { semantic: 1 },
      semanticScore: 0.7,
      semanticMargin: 0.07
    })
    expect(computePromotionScore(marginBacked).reasons).toContain('semantic_strong_margin')
    expect(computePromotionScore(marginBacked).value).toBeGreaterThanOrEqual(0.55)
  })

  it('blocks premature 3-word unverified fragments while keeping Jesus wept, Jesus cried, and John 3:16 immediate', () => {
    // 3-word fragment "Let every man" (even with lexical + semantic hit)
    const fragment = candidate({
      id: 'JOS.1.1',
      sources: ['lexical', 'semantic'],
      sourceRanks: { lexical: 1, semantic: 1 },
      semanticScore: 0.7,
      semanticMargin: 0.02
    })
    const partialRes = computePromotionScore(fragment, {
      queryContext: { wordCount: 3, triggerReason: 'meaningful_tokens' }
    })
    expect(partialRes.reasons).toContain('short_unverified_fragment')
    expect(partialRes.value).toBeLessThan(0.55)

    const prematureFinalRes = computePromotionScore(fragment, {
      queryContext: { wordCount: 3, triggerReason: 'segment_finality' }
    })
    expect(prematureFinalRes.reasons).toContain('short_unverified_fragment')
    expect(prematureFinalRes.value).toBeLessThan(0.55)

    // Completed 7-word clause "Let every man be swift to hear" -> promotes James 1:19
    const completed = computePromotionScore(
      candidate({
        id: 'JAS.1.19',
        sources: ['lexical', 'semantic'],
        sourceRanks: { lexical: 1, semantic: 1 },
        semanticScore: 0.74,
        semanticMargin: 0.08
      }),
      { queryContext: { wordCount: 7, triggerReason: 'segment_finality' } }
    )
    expect(completed.value).toBeGreaterThanOrEqual(0.55)

    // Short literal verse "Jesus wept" (verifiedWording: true) promotes immediately
    const jesusWept = computePromotionScore(
      {
        ...candidate({ id: 'JHN.11.35', sources: ['lexical'], sourceRanks: { lexical: 1 } }),
        verifiedWording: true
      },
      { queryContext: { wordCount: 2, triggerReason: 'segment_finality' } }
    )
    expect(jesusWept.value).toBeGreaterThanOrEqual(0.7)

    // Short 2-word paraphrase "Jesus cried" promotes on pause with strong semantic margin
    const jesusCried = computePromotionScore(
      candidate({
        id: 'JHN.11.35',
        sources: ['semantic'],
        sourceRanks: { semantic: 1 },
        semanticScore: 0.78,
        semanticMargin: 0.08
      }),
      { queryContext: { wordCount: 2, triggerReason: 'pause' } }
    )
    expect(jesusCried.value).toBeGreaterThanOrEqual(0.55)

    // Explicit reference "John 3:16" promotes immediately
    const explicitRef = computePromotionScore(
      candidate({ id: 'JHN.3.16', sources: ['reference'], sourceRanks: { reference: 1 } }),
      { queryContext: { wordCount: 2, triggerReason: 'meaningful_tokens' } }
    )
    expect(explicitRef.value).toBeGreaterThanOrEqual(0.7)
  })
})
