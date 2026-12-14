import { buildLyricsSlidesAndTracking } from '../../../src/shared/lyricTracking'
import {
  createLexicalEvidenceMatcher,
  LyricFeatureCache,
  normalizeMatchText,
  resolveCandidateLines,
  scoreEditSimilarity,
  scoreOrderedTokenOverlap
} from '../../../src/shared/lyricTracking/evidence'
import { runLyricFollowingHarness } from '../../../tests/harnesses/lyricTracking/replay'

const LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me
[chorus]
How sweet the sound
How sweet the sound`

function buildDoc(
  lyrics = LYRICS,
  songId = 'song-ev'
): ReturnType<typeof buildLyricsSlidesAndTracking> {
  return buildLyricsSlidesAndTracking({
    lyrics,
    idPrefix: 'ev',
    songId,
    songUpdatedAt: '2026-01-01T00:00:00.000Z'
  })
}

describe('lyricEvidenceMatcher (VRS-165)', () => {
  it('returns bounded deterministically ordered evidence without mutating document', () => {
    const { document } = buildDoc()
    const before = JSON.stringify(document)
    const matcher = createLexicalEvidenceMatcher({ config: { maxResults: 3 } })
    const results = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global', maxCandidates: 64 }
    )
    expect(results.length).toBeLessThanOrEqual(3)
    expect(results[0]?.lineId).toBeTruthy()
    expect(results[0]?.scores.orderedToken).toBeGreaterThan(0)
    expect(results[0]?.configurationVersion).toBe(1)
    expect(results.every((r) => r.scores.semantic === 0)).toBe(true)
    for (let i = 1; i < results.length; i += 1) {
      const prev = results[i - 1]!
      const curr = results[i]!
      expect(prev.contentScore >= curr.contentScore).toBe(true)
      if (prev.contentScore === curr.contentScore) {
        expect(prev.lineId.localeCompare(curr.lineId)).toBeLessThanOrEqual(0)
      }
    }
    expect(JSON.stringify(document)).toBe(before)
  })

  it('shortlists a distinctive late lyric during global recovery', () => {
    const verses = Array.from({ length: 70 }, (_, i) => `[verse]\nCommon refrain number ${i}`)
    const { document } = buildDoc([...verses, '[bridge]\nRadiant rivers awaken'].join('\n'))
    const matcher = createLexicalEvidenceMatcher()
    const result = matcher.match({ committedText: 'radiant rivers awaken' }, document, {
      mode: 'global',
      maxCandidates: 64
    })
    expect(result[0]?.contentScore).toBe(1)
    expect(document.linesById[result[0]!.lineId]?.displayText).toBe('Radiant rivers awaken')
  })

  it('scores dropped ASR words with missingLineTokens', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match({ committedText: 'amazing grace the sound' }, document, {
      mode: 'global'
    })
    expect(results[0]?.contentScore).toBeGreaterThan(0.4)
    expect(results[0]?.missingLineTokens.length).toBeGreaterThan(0)
  })

  it('tolerates repeated ASR fragment words without crashing', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match({ committedText: 'how sweet sweet the sound sound' }, document, {
      mode: 'global'
    })
    expect(results[0]?.contentScore).toBeGreaterThan(0.4)
    expect(results[0]?.matchedSpans.length).toBeGreaterThan(0)
  })

  it('handles ASR substitutions and punctuation/case differences', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match(
      { committedText: 'Amazing Grace, how sweet the SOUND!' },
      document,
      { mode: 'global' }
    )
    expect(results[0]?.contentScore).toBeGreaterThan(0.5)
    expect(results[0]?.matchedSpans.length).toBeGreaterThan(0)
  })

  it('scores contractions and dropped words without crashing', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match({ committedText: "that saved a wretch like me i'm" }, document, {
      mode: 'global'
    })
    expect(results[0]?.missingLineTokens).toBeDefined()
    expect(results[0]?.contentScore).toBeGreaterThan(0)
  })

  it('gives equal content scores to identical repeated chorus occurrences', () => {
    const lyrics = `[chorus]
How sweet the sound
[verse]
That saved a wretch like me
[chorus]
How sweet the sound`
    const { document } = buildDoc(lyrics)
    const matcher = createLexicalEvidenceMatcher()
    const chorusLines = Object.values(document.linesById).filter(
      (line) => line.displayText === 'How sweet the sound'
    )
    expect(chorusLines.length).toBe(2)
    expect(chorusLines[0]?.occurrenceId).not.toBe(chorusLines[1]?.occurrenceId)

    const a = matcher.match({ committedText: 'how sweet the sound' }, document, {
      mode: 'explicit',
      lineIds: [chorusLines[0]!.id]
    })
    const b = matcher.match({ committedText: 'how sweet the sound' }, document, {
      mode: 'explicit',
      lineIds: [chorusLines[1]!.id]
    })
    expect(a[0]?.scores.lexical).toBeCloseTo(b[0]!.scores.lexical, 5)
    expect(a[0]?.scores.orderedToken).toBeCloseTo(b[0]!.scores.orderedToken, 5)
    expect(a[0]?.contentScore).toBeCloseTo(b[0]!.contentScore, 5)
    expect(a[0]?.definitionId).toBe(b[0]?.definitionId)
  })

  it('local and global return the same top candidate when scope covers all lines', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const window = { committedText: 'that saved a wretch like me' }
    const firstLineId = document.slides[0]?.lineIds[0]
    const local = matcher.match(window, document, {
      mode: 'local',
      anchorLineId: firstLineId,
      neighbourhoodRadius: 100,
      maxCandidates: 64
    })
    const global = matcher.match(window, document, { mode: 'global', maxCandidates: 64 })
    expect(local[0]?.lineId).toBe(global[0]?.lineId)
    expect(local[0]?.contentScore).toBeCloseTo(global[0]!.contentScore, 5)
  })

  it('treats provisional text separately and marks usedProvisional', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match(
      { committedText: '', provisionalTail: 'amazing grace how sweet' },
      document,
      { mode: 'global' }
    )
    expect(results[0]?.usedProvisional).toBe(true)
  })

  it('returns empty evidence for empty and unrelated windows', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    expect(matcher.match({ committedText: '' }, document, { mode: 'global' })).toEqual([])
    const wrong = matcher.match({ committedText: 'holy holy holy lord god almighty' }, document, {
      mode: 'global'
    })
    expect(wrong[0] === undefined || wrong[0].contentScore < 0.35).toBe(true)
  })

  it('bounds feature cache and invalidates on revision', () => {
    const cache = new LyricFeatureCache(2)
    cache.set({
      lineId: 'a',
      matchingText: 'a',
      tokens: ['a'],
      sourceRevision: 'r1'
    })
    cache.set({
      lineId: 'b',
      matchingText: 'b',
      tokens: ['b'],
      sourceRevision: 'r1'
    })
    cache.set({
      lineId: 'c',
      matchingText: 'c',
      tokens: ['c'],
      sourceRevision: 'r1'
    })
    expect(cache.size()).toBeLessThanOrEqual(2)
    cache.clear('r1')
    expect(cache.size()).toBe(0)

    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher({ config: { maxCachedLines: 2 } }) as ReturnType<
      typeof createLexicalEvidenceMatcher
    > & { cacheSize(): number }
    matcher.match({ committedText: 'amazing grace' }, document, { mode: 'global' })
    expect(matcher.cacheSize()).toBeGreaterThan(0)
    matcher.invalidateCache(document.sourceRevision)
    expect(matcher.cacheSize()).toBe(0)
  })

  it('normalizeMatchText strips fillers and bounds tokens', () => {
    const normalized = normalizeMatchText('um amazing grace uh how sweet', {
      stripFillers: true,
      maxTokens: 3
    })
    expect(normalized.tokens).not.toContain('um')
    expect(normalized.tokens.length).toBeLessThanOrEqual(3)
  })

  it('token evidence helpers score order and edit distance', () => {
    const ordered = scoreOrderedTokenOverlap(
      ['amazing', 'grace', 'sound'],
      ['amazing', 'grace', 'how', 'sweet', 'the', 'sound']
    )
    expect(ordered.score).toBeGreaterThan(0.4)
    expect(scoreEditSimilarity('amazing grace', 'amazing grace')).toBe(1)
    expect(scoreEditSimilarity('amazing', 'amazng')).toBeGreaterThan(0.5)
  })

  it('resolveCandidateLines respects hard caps', () => {
    const { document } = buildDoc()
    const refs = resolveCandidateLines(document, { mode: 'global', maxCandidates: 2 })
    expect(refs).toHaveLength(2)
  })

  it('evidence matcher tracker stays within design latency budget on corpus', () => {
    const result = runLyricFollowingHarness({
      trackerId: 'evidence-matcher-v1',
      processingLatencyMode: 'runtime'
    })
    expect(result.report.configuration.trackerId).toBe('evidence-matcher-v1')
    const p95 = result.report.aggregate.observations.processingLatency.p95Ms
    expect(p95).not.toBeNull()
    expect(p95!).toBeLessThanOrEqual(15)
  })

  it('semantic remains disabled by default', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const results = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )
    expect(results[0]?.scores.semantic).toBe(0)
    expect(results[0]?.scores.slideBag).toBeUndefined()
  })

  it('slideBag matches word-swapped lines, phonetic variants, and rejects stop-word-only queries', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: [
        '[Verse 1]',
        'All the honour and praises belong to you God',
        '',
        '[Chorus]',
        'Loving Saviour King of glory',
        '',
        '[Bridge]',
        'With my voice I sing with my heart I praise'
      ].join('\n'),
      idPrefix: 'song-bag',
      songId: 'bag-1'
    })
    const matcher = createLexicalEvidenceMatcher({ config: { slideBagEnabled: true } })

    const swapped = matcher.match(
      { committedText: 'with my heart i sing with my voice i praise' },
      document,
      { mode: 'global' }
    )
    expect(swapped[0]?.slideId).toBe(document.slides[2]!.slideId)
    expect(swapped[0]?.scores.slideBag).toBeGreaterThanOrEqual(0.75)

    const phonetic = matcher.match(
      { committedText: 'all the honor and praise belong to you' },
      document,
      { mode: 'global' }
    )
    expect(phonetic[0]?.slideId).toBe(document.slides[0]!.slideId)
    expect(phonetic[0]?.scores.slideBag).toBeGreaterThanOrEqual(0.6)

    const stopWordsOnly = matcher.match(
      { committedText: 'all the to of and a in is you my' },
      document,
      { mode: 'global' }
    )
    for (const row of stopWordsOnly) {
      expect(row.scores.slideBag).toBe(0)
    }
  })

  it('recovers phonetic slideBag matches in songs exceeding 64 lines', () => {
    const lines: string[] = []
    for (let i = 0; i < 70; i += 1) {
      lines.push(`[Verse ${i + 1}]`, `Filler line number ${i + 1} with ordinary words`)
    }
    lines.push('[Bridge]', 'Adoration honour saviour singing praise')
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: lines.join('\n'),
      idPrefix: 'song-long',
      songId: 'long-1'
    })
    const matcher = createLexicalEvidenceMatcher({ config: { slideBagEnabled: true } })
    const results = matcher.match({ committedText: 'honor savior sing praises' }, document, {
      mode: 'global',
      maxCandidates: 16
    })
    expect(results[0]?.slideId).toBe(document.slides[document.slides.length - 1]!.slideId)
    expect(results[0]?.scores.slideBag).toBeGreaterThanOrEqual(0.75)
  })
})
