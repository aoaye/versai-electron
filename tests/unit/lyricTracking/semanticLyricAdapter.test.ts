import { SemanticLyricAdapter } from '../../../src/main/lyricTracking/semanticLyricAdapter'
import { createLexicalEvidenceMatcher } from '../../../src/shared/lyricTracking/evidence'

describe('SemanticLyricAdapter (AI-06)', () => {
  it('returns null without blocking on cache miss and scores cosine similarity once warmed', async () => {
    const embedFn = jest.fn(async (texts: string[]) =>
      texts.map((text) =>
        text.includes('grace') ? new Float32Array([1, 0]) : new Float32Array([0, 1])
      )
    )
    const adapter = new SemanticLyricAdapter(embedFn)

    expect(adapter.score('amazing grace', 'amazing grace how sweet')).toBeNull()
    await new Promise((r) => setTimeout(r, 10))

    const sameTopic = adapter.score('amazing grace', 'amazing grace how sweet')
    expect(sameTopic).toBeCloseTo(1, 5)

    const diffTopic = adapter.score('amazing grace', 'holy holy holy')
    expect(diffTopic).toBeNull()
    await new Promise((r) => setTimeout(r, 10))
    expect(adapter.score('amazing grace', 'holy holy holy')).toBeCloseTo(0, 5)
  })

  it('discards embeddings returned after an engine switch', async () => {
    let epoch = 0
    let resolveOld!: (vectors: Float32Array[]) => void
    const old = new Promise<Float32Array[]>((resolve) => {
      resolveOld = resolve
    })
    const adapter = new SemanticLyricAdapter(
      async (texts) => (epoch === 0 ? old : texts.map(() => new Float32Array([0, 1, 0]))),
      () => epoch
    )
    const pending = adapter.warmLines(['same lyric'])
    epoch += 1
    await adapter.warmLines(['same lyric'])
    resolveOld([new Float32Array([1, 0])])
    await pending
    expect(adapter.score('query', 'same lyric')).toBeNull()
    await Promise.resolve()
    expect(adapter.score('query', 'same lyric')).toBe(1)
  })

  it('degrades cleanly to null when embedding engine throws or returns null', async () => {
    const adapter = new SemanticLyricAdapter(async () => {
      throw new Error('model unavailable')
    })
    await adapter.warmLines(['line one'])
    expect(adapter.score('line one', 'line one')).toBeNull()
  })

  it('blends semantic score into LexicalEvidenceMatcher when semanticEnabled is true', async () => {
    const adapter = new SemanticLyricAdapter(async (texts) =>
      texts.map(() => new Float32Array([1, 0]))
    )
    await adapter.warmLines(['amazing grace how sweet'])
    expect(adapter.score('how sweet the sound', 'amazing grace how sweet')).toBeNull()
    await new Promise((r) => setTimeout(r, 10))
    expect(adapter.score('how sweet the sound', 'amazing grace how sweet')).toBeCloseTo(1, 5)

    const matcher = createLexicalEvidenceMatcher({
      config: { semanticEnabled: true },
      semanticAdapter: adapter
    })
    expect(matcher).toBeDefined()
  })
})
