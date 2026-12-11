import { buildPersistedStructureFromLyrics } from '../../src/shared/songModel/buildFromLyrics'
import { parseChordSymbol } from '../../src/shared/songModel/chordParse'
import { toLyricTrackingDocument } from '../../src/shared/songModel/toLyricTrackingDocument'
import {
  buildMusicianChordViewModel,
  buildStageWidgetDataMap,
  createWorshipLeaderPreset
} from '../../src/shared/stageProfiles'

describe('musician chord Stage widget (VRS-183)', () => {
  function fixture(): {
    structure: ReturnType<typeof buildPersistedStructureFromLyrics>
    liveSlideId: string
    lyricTracking: ReturnType<typeof toLyricTrackingDocument>
  } {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-1',
      lyrics: `[verse]
Amazing grace
How sweet

[chorus]
Sing loud`
    })
    const line0 = structure.lines[0]!
    structure.chords = [
      {
        id: 'c1',
        lineId: line0.id,
        anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 7 },
        chord: parseChordSymbol('G')
      },
      {
        id: 'c2',
        lineId: line0.id,
        anchor: { kind: 'lyric_range', startOffset: 8, endOffset: 13 },
        chord: parseChordSymbol('C')
      }
    ]
    structure.version.meta.defaultKey = 'G'
    structure.version.meta.originalKey = 'G'

    const lyricTracking = toLyricTrackingDocument({
      structure,
      songId: 'song-1',
      idPrefix: 'item-1'
    })
    const liveSlideId = lyricTracking.slides[0]!.slideId
    return { structure, liveSlideId, lyricTracking }
  }

  it('projects current occurrence chords from structured anchors only', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      options: { contentMode: 'both', lookAheadOccurrences: 0 }
    })
    expect(result.status).toBe('live')
    if (result.status !== 'live') return
    expect(result.value.rows.length).toBeGreaterThan(0)
    const current = result.value.rows.filter((r) => r.kind === 'current')
    expect(
      current.some((r) =>
        r.chords
          .map((c) => c.rendered)
          .join(' ')
          .includes('G')
      )
    ).toBe(true)
    expect(current.every((r) => r.kind !== 'suggestion')).toBe(true)
  })

  it('shows arrangement annotations and occurrence overrides once per section', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    structure.arrangements[0]!.performance = { concertKey: 'G', tempoBpm: 90 }
    structure.occurrences[1]!.performance = { concertKey: 'A', bars: 8, cue: 'Hold' }
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      options: { contentMode: 'both', lookAheadOccurrences: 1 }
    })
    expect(result.status).toBe('live')
    if (result.status !== 'live') return
    expect(result.value.rows.map((row) => row.performanceSummary).filter(Boolean)).toEqual([
      'G · 90 BPM',
      'A · 90 BPM · 8 bars · Hold'
    ])
  })

  it('looks ahead to next occurrences without moving Live kind', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      options: { lookAheadOccurrences: 2, showAdaptiveSuggestion: false }
    })
    expect(result.status).toBe('live')
    if (result.status !== 'live') return
    expect(result.value.rows.some((r) => r.kind === 'current')).toBe(true)
    expect(result.value.rows.some((r) => r.kind === 'lookahead')).toBe(true)
  })

  it('decorates adaptive suggestions distinctly and never as current', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const suggested = lyricTracking.slides[lyricTracking.slides.length - 1]!.slideId
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      suggestedSlideId: suggested,
      options: { lookAheadOccurrences: 0, showAdaptiveSuggestion: true }
    })
    expect(result.status).toBe('live')
    if (result.status !== 'live') return
    const suggestions = result.value.rows.filter((r) => r.kind === 'suggestion')
    expect(suggestions.length).toBeGreaterThan(0)
    expect(result.value.rows.filter((r) => r.kind === 'current').length).toBeGreaterThan(0)
  })

  it('degrades on structure/tracking version mismatch', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking: { ...lyricTracking, sourceRevision: 'other-version' },
      liveSlideId
    })
    expect(result.status).toBe('degraded')
    if (result.status !== 'degraded') return
    expect(result.value?.banner).toMatch(/mismatch/i)
  })

  it('returns missing when structure is absent', () => {
    const { liveSlideId, lyricTracking } = fixture()
    expect(
      buildMusicianChordViewModel({
        structure: null,
        lyricTracking,
        liveSlideId
      }).status
    ).toBe('missing')
  })

  it('builds chord widget data when a profile includes chords', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const profile = createWorshipLeaderPreset()
    const withChords = {
      ...profile,
      widgets: [
        ...profile.widgets,
        {
          id: 'test-chords',
          type: 'chords' as const,
          x: 4,
          y: 80,
          w: 40,
          h: 16,
          zIndex: 12,
          visible: true,
          textStyle: { color: '#86efac', bold: true, fontSize: 18 },
          boxStyle: {},
          overflow: 'ellipsis' as const,
          emptyPolicy: 'placeholder' as const,
          emptyLabel: 'No chords',
          degradationPolicy: 'show_degraded' as const,
          chordOptions: {
            displayKey: null,
            capo: 0,
            notationSystem: 'letter' as const,
            enharmonicPrefer: null,
            contentMode: 'both' as const,
            lookAheadOccurrences: 1,
            showInstrumentalRows: true,
            showAdaptiveSuggestion: true
          }
        }
      ]
    }
    const map = buildStageWidgetDataMap(withChords, {
      liveSlideId,
      liveSlides: [],
      currentTime: new Date(0),
      isTimerActive: false,
      lyricTracking,
      songStructure: structure
    })
    expect(map['test-chords']?.status).toBe('live')
  })

  it('applies display key / capo projection without rewriting structure', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const concert = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      options: { displayKey: 'G', capo: 0, lookAheadOccurrences: 0 }
    })
    const capo = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      options: { displayKey: 'G', capo: 2, lookAheadOccurrences: 0 }
    })
    expect(concert.status).toBe('live')
    expect(capo.status).toBe('live')
    if (concert.status !== 'live' || capo.status !== 'live') return
    const concertTokens = concert.value.rows.flatMap((r) => r.chords.map((c) => c.rendered))
    const capoTokens = capo.value.rows.flatMap((r) => r.chords.map((c) => c.rendered))
    expect(concertTokens).not.toEqual(capoTokens)
    expect(structure.chords[0]?.chord.sourceToken).toBe('G')
  })

  it('keeps modulation, transposed chord shapes and Nashville numbers in agreement', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    structure.occurrences[0]!.performance = { concertKey: 'A' }
    const run = (
      notationSystem: 'letter' | 'nashville'
    ): ReturnType<typeof buildMusicianChordViewModel> =>
      buildMusicianChordViewModel({
        structure,
        lyricTracking,
        liveSlideId,
        options: { displayKey: 'C', capo: 2, notationSystem, lookAheadOccurrences: 0 }
      })
    const letters = run('letter')
    const numbers = run('nashville')
    expect(letters.status).toBe('live')
    expect(numbers.status).toBe('live')
    if (letters.status !== 'live' || numbers.status !== 'live') return
    expect(letters.value.rows[0]?.performanceSummary).toBe('D')
    expect(letters.value.rows[0]?.chords.map((item) => item.rendered)).toEqual(['C', 'F'])
    expect(numbers.value.rows[0]?.chords.map((item) => item.rendered)).toEqual(['1', '4'])
  })

  it('skips adaptive suggestion when that occurrence is already look-ahead', () => {
    const { structure, liveSlideId, lyricTracking } = fixture()
    const nextSlide = lyricTracking.slides[1]
    expect(nextSlide).toBeTruthy()
    const result = buildMusicianChordViewModel({
      structure,
      lyricTracking,
      liveSlideId,
      suggestedSlideId: nextSlide!.slideId,
      options: { lookAheadOccurrences: 2, showAdaptiveSuggestion: true }
    })
    expect(result.status).toBe('live')
    if (result.status !== 'live') return
    expect(result.value.rows.some((r) => r.kind === 'suggestion')).toBe(false)
    expect(result.value.rows.some((r) => r.kind === 'lookahead')).toBe(true)
  })
})
