import {
  parseChordSymbol,
  transposeChord,
  pitchClassToLetter
} from '../../../src/shared/songModel/chordParse'
import { renderChord } from '../../../src/shared/songModel/chordRender'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import {
  toLyricTrackingDocument,
  structuralTrackingFingerprint
} from '../../../src/shared/songModel/toLyricTrackingDocument'
import { buildLyricTrackingDocument } from '../../../src/shared/lyricTracking/buildLyricTrackingDocument'
import { lyricsToSlides } from '../../../src/renderer/src/utils/lyricsToSlides'

describe('songModel chord parse/transpose/render (VRS-172)', () => {
  it('parses slash chords and extensions', () => {
    const chord = parseChordSymbol('F#m7/E')
    expect(chord.status).toBe('ok')
    expect(chord.root).toBe(6)
    expect(chord.accidental).toBe('#')
    expect(chord.quality).toBe('min')
    expect(chord.bass?.root).toBe(4)
  })

  it('round-trips unsupported tokens with a warning', () => {
    const chord = parseChordSymbol('Hmaj9add13')
    expect(chord.status).toBe('unsupported')
    expect(chord.sourceToken).toBe('Hmaj9add13')
    expect(chord.warning).toBeTruthy()
    expect(renderChord(chord, 'letter')).toBe('Hmaj9add13')
  })

  it('transposes across all twelve pitch classes including slash bass', () => {
    const base = parseChordSymbol('C/G')
    for (let semitone = 0; semitone < 12; semitone += 1) {
      const transposed = transposeChord(base, semitone)
      expect(transposed.status).toBe('ok')
      expect(transposed.root).toBe(((0 + semitone) % 12) as 0)
      expect(transposed.bass?.root).toBe(((7 + semitone) % 12) as 0)
      const letter = renderChord(transposed, 'letter')
      expect(letter).toContain('/')
    }
  })

  it('derives letter, nashville, and roman without rewriting sourceToken', () => {
    const chord = parseChordSymbol('Am')
    expect(chord.sourceToken).toBe('Am')
    expect(renderChord(chord, 'letter')).toMatch(/^A/)
    expect(renderChord(chord, 'nashville', { keyRoot: 0 })).toMatch(/6|b?6/)
    expect(renderChord(chord, 'roman', { keyRoot: 0 }).toLowerCase()).toContain('vi')
    expect(chord.sourceToken).toBe('Am')
  })

  it('uses an explicit enharmonic preference when transposing', () => {
    const up = transposeChord(parseChordSymbol('C'), 1)
    expect(pitchClassToLetter(up.root, up.accidental)).toBe('C#')
    const down = transposeChord(parseChordSymbol('C'), -1)
    expect(pitchClassToLetter(down.root, down.accidental)).toBe('B')
  })
})

describe('songModel persisted structure + tracking adapter (VRS-172)', () => {
  const lyrics = `[verse]
Line one
Line two

[chorus]
Sing out
Sing loud

[verse]
Line one
Line two

[chorus]
Sing out
Sing loud`

  it('shares definitions for repeated sections with distinct occurrence ids', () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-1',
      lyrics
    })
    expect(structure.definitions).toHaveLength(2)
    expect(structure.occurrences).toHaveLength(4)
    const chorusDefs = structure.definitions.filter((d) => d.type === 'chorus')
    expect(chorusDefs).toHaveLength(1)
    const chorusOccs = structure.occurrences.filter((o) => o.definitionId === chorusDefs[0]!.id)
    expect(chorusOccs).toHaveLength(2)
    expect(chorusOccs[0]!.id).not.toBe(chorusOccs[1]!.id)
  })

  it('matches flat-lyric tracking on structural content (ids may differ)', () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-1',
      lyrics
    })
    const idPrefix = 'song-1-item'
    const slides = lyricsToSlides(lyrics, idPrefix)
    const flat = buildLyricTrackingDocument({
      songId: 'song-1',
      lyrics,
      slides,
      sourceRevision: 'flat-rev'
    })
    const adapted = toLyricTrackingDocument({
      structure,
      songId: 'song-1',
      idPrefix,
      slides
    })

    expect(adapted.sourceRevision).toBe(structure.version.id)
    expect(adapted.sourceRevision).not.toBe(flat.sourceRevision)

    const flatFp = structuralTrackingFingerprint(flat)
    const adaptedFp = structuralTrackingFingerprint(adapted)
    expect(adaptedFp.occurrenceOrder).toEqual(flatFp.occurrenceOrder)

    const flatOccTexts = flat.occurrences.map((o) =>
      Object.values(flat.linesById)
        .filter((l) => l.occurrenceId === o.id)
        .sort((a, b) => a.occurrenceLineIndex - b.occurrenceLineIndex)
        .map((l) => l.displayText)
    )
    const adaptedOccTexts = adapted.occurrences.map((o) =>
      Object.values(adapted.linesById)
        .filter((l) => l.occurrenceId === o.id)
        .sort((a, b) => a.occurrenceLineIndex - b.occurrenceLineIndex)
        .map((l) => l.displayText)
    )
    expect(adaptedOccTexts).toEqual(flatOccTexts)
  })

  it('keeps chord line ids on definition lines across occurrence reorder', () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-1',
      lyrics
    })
    const lineId = structure.lines[0]!.id
    const definitionId = structure.lines[0]!.definitionId
    // Simulate arrangement reorder: swap occurrence positions
    const [a, b] = structure.occurrences
    expect(a && b).toBeTruthy()
    structure.occurrences = [
      { ...b!, position: 0 },
      { ...a!, position: 1 },
      ...structure.occurrences.slice(2).map((o, i) => ({ ...o, position: i + 2 }))
    ]
    expect(structure.lines.find((l) => l.id === lineId)?.definitionId).toBe(definitionId)
  })
})
