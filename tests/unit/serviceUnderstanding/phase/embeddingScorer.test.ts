import {
  cosineSimilarity01,
  createFixedVectorPhaseEmbeddingScorer,
  disabledPhaseEmbeddingScorer,
  scoreTranscriptSegment,
  scoreTranscriptWithEmbedding,
  normalizePhaseEmbeddingKey
} from '../../../../src/shared/serviceUnderstanding/phase'
import {
  createPhaseRecognizerV1,
  ServicePhaseRecognizerAdapter
} from '../../../../tests/harnesses/serviceUnderstanding/phase/adapter'
import {
  replayFixtureCase,
  buildSyntheticCorpus,
  stableStringify
} from '../../../../tests/harnesses/serviceUnderstanding/replay'

function unit(x: number, y = 0): Float32Array {
  return new Float32Array([x, y])
}

describe('phase embedding scorer', () => {
  it('returns null from the disabled scorer', () => {
    expect(disabledPhaseEmbeddingScorer.score('sermon message', 'SERMON')).toBeNull()
  })

  it('computes cosine similarity in [0,1] and nulls empty/mismatched vectors', () => {
    expect(cosineSimilarity01(unit(1, 0), unit(1, 0))).toBeCloseTo(1)
    expect(cosineSimilarity01(unit(1, 0), unit(0, 1))).toBeCloseTo(0)
    expect(cosineSimilarity01(unit(1, 0), unit(-1, 0))).toBeCloseTo(0)
    expect(cosineSimilarity01(new Float32Array(0), unit(1, 0))).toBeNull()
    expect(cosineSimilarity01(unit(1, 0), new Float32Array([1, 0, 0]))).toBeNull()
    expect(cosineSimilarity01(new Float32Array([0, 0]), unit(1, 0))).toBeNull()
  })

  it('looks up fixed vectors by normalized keys', () => {
    const sermon = unit(1, 0)
    const worship = unit(0, 1)
    const scorer = createFixedVectorPhaseEmbeddingScorer(
      new Map([
        ['  The Message Continues  ', sermon],
        ['sermon', sermon],
        ['WORSHIP', worship]
      ])
    )
    expect(normalizePhaseEmbeddingKey('  The Message Continues  ')).toBe('the message continues')
    expect(scorer.score('the message continues', 'sermon')).toBeCloseTo(1)
    expect(scorer.score('the message continues', 'WORSHIP')).toBeCloseTo(0)
    expect(scorer.score('unknown text', 'sermon')).toBeNull()
    expect(scorer.score('', 'sermon')).toBeNull()
  })
})

describe('embeddingTerm evidence path', () => {
  const paraphraseText = 'the message continues'
  const segment = {
    id: 'seg-embed-1',
    startServiceUs: 5_000_000,
    text: paraphraseText,
    confidence: 0.9
  }

  const fixedScorer = createFixedVectorPhaseEmbeddingScorer(
    new Map([
      [paraphraseText, unit(1, 0)],
      ['SERMON', unit(1, 0)],
      ['WORSHIP', unit(0, 1)]
    ])
  )

  it('emits no embeddingTerm when embeddingEnabled is false even with a scorer', () => {
    const signals = scoreTranscriptWithEmbedding(segment, fixedScorer, {
      embeddingEnabled: false,
      embeddingWeight: 0.12
    })
    expect(signals.every((s) => s.kind !== 'embeddingTerm')).toBe(true)
    expect(signals).toEqual(scoreTranscriptSegment(segment))
  })

  it('emits embeddingTerm signals that cite the segment evidence id when enabled', () => {
    const signals = scoreTranscriptWithEmbedding(segment, fixedScorer, {
      embeddingEnabled: true,
      embeddingWeight: 0.12
    })
    const embedding = signals.filter((s) => s.kind === 'embeddingTerm')
    expect(embedding.length).toBeGreaterThan(0)
    expect(embedding.every((s) => s.evidenceId === 'seg-embed-1')).toBe(true)
    const sermon = embedding.find((s) => s.phase === 'SERMON')
    expect(sermon).toBeDefined()
    expect(sermon!.score).toBeCloseTo(0.12)
    expect(embedding.some((s) => s.phase === 'WORSHIP' && s.score > 0)).toBe(false)
  })

  it('keeps adapter determinism identical with disabled embeddings and an injected scorer', () => {
    const fixtureCase = buildSyntheticCorpus().cases[0]!
    const withScorer = new ServicePhaseRecognizerAdapter({
      embeddingScorer: fixedScorer,
      policy: { embeddingEnabled: false }
    })
    const without = createPhaseRecognizerV1()
    const a = replayFixtureCase(fixtureCase, withScorer, 'disabled')
    const b = replayFixtureCase(fixtureCase, without, 'disabled')
    expect(stableStringify(a.predictions)).toBe(stableStringify(b.predictions))
  })

  it('cites embeddingTerm evidence through the adapter when enabled', () => {
    const adapter = new ServicePhaseRecognizerAdapter({
      embeddingScorer: fixedScorer,
      policy: {
        embeddingEnabled: true,
        embeddingWeight: 0.8,
        enterThreshold: 0.4,
        minDwellUs: 0
      }
    })
    adapter.reset({ caseId: 'embed-case', planSnapshot: null })
    const predictions = adapter.ingestTranscriptSegment(segment)
    expect(predictions[0]?.evidenceIds).toContain('seg-embed-1')
    expect(predictions[0]?.phase).toBe('SERMON')
  })
})
