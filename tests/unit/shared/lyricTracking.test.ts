import {
  buildLyricsSlidesAndTracking,
  computeLyricSourceRevision,
  normalizeLyricMatchingText
} from '../../../src/shared/lyricTracking'
import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import type { DisplayTemplateRegion } from '../../../src/shared/displayTemplates/types'
import { documentPlainText } from '../../../src/shared/slideDocuments'
import { createFakeTextMeasurer } from '../../../src/shared/textMeasurement'
import {
  lyricsToSlides,
  lyricsToSlidesWithFitAndTracking
} from '../../../src/renderer/src/utils/lyricsToSlides'

function fixedRegion(overrides: Partial<DisplayTemplateRegion> = {}): DisplayTemplateRegion {
  const base = createBlankDisplayTemplate('plain-fit').regions[0]!
  return {
    ...base,
    sizeMode: 'fixed',
    fontSizePx: 32,
    ...overrides
  }
}

describe('lyricTracking (VRS-163)', () => {
  const songId = 'song-abc'
  const idPrefix = 'preview'

  it('returns empty document for empty lyrics without throwing', () => {
    const { slides, document } = buildLyricsSlidesAndTracking({
      lyrics: '',
      idPrefix,
      songId
    })
    expect(slides).toEqual([])
    expect(document.occurrences).toEqual([])
    expect(document.sectionDefinitions).toEqual([])
    expect(document.slides).toEqual([])
  })

  it('maps marked sections to occurrences and line ranges', () => {
    const lyrics = '[verse]\nLine one\nLine two\n[chorus]\nChorus line'
    const { document, slides } = buildLyricsSlidesAndTracking({ lyrics, idPrefix, songId })
    expect(slides.map((s) => s.text)).toEqual(['Line one\nLine two', 'Chorus line'])
    expect(document.occurrences).toHaveLength(2)
    expect(document.slides).toHaveLength(2)
    expect(document.slides[0]?.lineIds).toHaveLength(2)
    expect(document.slides[1]?.lineIds).toHaveLength(1)
    expect(document.slides[0]?.occurrenceId).not.toBe(document.slides[1]?.occurrenceId)
  })

  it('reuses section definition for repeated identical chorus text', () => {
    const lyrics = '[chorus]\nSame line\n[verse]\nVerse text\n[chorus]\nSame line'
    const { document } = buildLyricsSlidesAndTracking({ lyrics, idPrefix, songId })
    const choruses = document.occurrences.filter((o) => o.type === 'chorus')
    expect(choruses).toHaveLength(2)
    expect(choruses[0]?.definitionId).toBe(choruses[1]?.definitionId)
    expect(choruses[0]?.id).not.toBe(choruses[1]?.id)
  })

  it('keeps distinct line ids for identical text in different structural positions', () => {
    const lyrics = '[verse]\nRepeat\n[chorus]\nRepeat'
    const { document } = buildLyricsSlidesAndTracking({ lyrics, idPrefix, songId })
    const lineIds = Object.keys(document.linesById)
    const repeatLines = lineIds.filter((id) => document.linesById[id]?.displayText === 'Repeat')
    expect(repeatLines).toHaveLength(2)
    expect(repeatLines[0]).not.toBe(repeatLines[1])
  })

  it('produces deterministic ids for unchanged source', () => {
    const lyrics = '[verse]\nAlpha\nBeta'
    const a = buildLyricsSlidesAndTracking({
      lyrics,
      idPrefix,
      songId,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const b = buildLyricsSlidesAndTracking({
      lyrics,
      idPrefix,
      songId,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    expect(a.document.sourceRevision).toBe(b.document.sourceRevision)
    expect(Object.keys(a.document.linesById).sort()).toEqual(
      Object.keys(b.document.linesById).sort()
    )
  })

  it('changes source revision when lyrics change', () => {
    const base = { idPrefix, songId, songUpdatedAt: '2026-01-01T00:00:00.000Z' }
    const a = buildLyricsSlidesAndTracking({ ...base, lyrics: '[verse]\nOne' })
    const b = buildLyricsSlidesAndTracking({ ...base, lyrics: '[verse]\nTwo' })
    expect(a.document.sourceRevision).not.toBe(b.document.sourceRevision)
  })

  it('characterization: lyricsToSlides output unchanged for corpus fixture', () => {
    const lyrics = 'Verse one\n\nChorus here\n\n\nVerse two'
    const slidesOnly = lyricsToSlides(lyrics, 'preview')
    const withTracking = buildLyricsSlidesAndTracking({
      lyrics,
      idPrefix: 'preview',
      songId: 'preview'
    })
    expect(withTracking.slides).toEqual(slidesOnly)
  })

  it('normalizes matching text for transcript use', () => {
    expect(normalizeLyricMatchingText('  Hello, World!  ')).toBe('hello world')
    expect(normalizeLyricMatchingText('café')).toBe('cafe')
  })

  it('includes split rules in source revision fingerprint', () => {
    const lyrics = '[verse]\nA\nB\nC'
    const revA = computeLyricSourceRevision({
      lyrics,
      splitRules: { linesPerSlide: 2 }
    })
    const revB = computeLyricSourceRevision({
      lyrics,
      splitRules: { linesPerSlide: 3 }
    })
    expect(revA).not.toBe(revB)
  })

  it('remaps tracking slides after fit pagination via sourceSlideId', async () => {
    const region = fixedRegion()
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 30) * box.height
    })
    const longStanza =
      'Amazing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see through many dangers toils and snares'
    const { slides, document } = await lyricsToSlidesWithFitAndTracking(longStanza, 'song-long', {
      region,
      box: { width: 400, height: 60 },
      measurer,
      sourceGroupId: 'lyrics:song-long',
      authoritativeOutputId: 'audience',
      templateRevision: 1,
      songId: 'song-long'
    })
    expect(slides.length).toBeGreaterThan(1)
    expect(document.slides).toHaveLength(slides.length)
    for (const page of slides) {
      const tracking = document.slidesById[page.id]
      expect(tracking).toBeDefined()
      expect(tracking?.slideId).toBe(page.id)
      expect(tracking?.sourceSlideId ?? page.sourceSlideId).toBe('song-long-1')
      expect(tracking?.lineIds.length).toBeGreaterThan(0)
    }
  })
})
