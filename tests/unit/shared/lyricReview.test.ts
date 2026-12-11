import {
  alignTimedWords,
  phraseLines,
  suggestLyricCorrections
} from '../../../src/shared/songModel/lyricReview'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { lyricCopyeditTask } from '../../../src/shared/structuredGeneration/tasks/lyricCopyedit'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import {
  editorLyricPageText,
  structureWithReviewedPages
} from '../../../src/shared/songModel/prepareLyrics'
import { parseChordSymbol } from '../../../src/shared/songModel/chordParse'

it('conserves multilingual words, repetitions and literal section breaks', () => {
  const text =
    'Nós cantamos ao Senhor and our hearts will sing again tonight and our hearts will sing again tonight\nxxx\nAmen'
  const result = phraseLines(text, [], '', 'xxx')
  expect(result.replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '))
  expect(result).toContain('\nxxx\n')
  expect(result.split('\n').length).toBeGreaterThan(3)
})
it('uses reference lines and aligns timed words monotonically despite omissions', () => {
  const source = 'Our voices rise in hope our voices rise again in peace'
  expect(
    phraseLines(source, [], 'Our voices rise in hope\nour voices rise again in peace', '')
  ).toBe('Our voices rise in hope\nour voices rise again in peace')
  const timed = alignTimedWords('Sing it again sing it now', [
    { text: 'sing', startMs: 100 },
    { text: 'again', startMs: 550 },
    { text: 'sing', startMs: 900 }
  ])
  expect(timed.map((w) => w.index)).toEqual([0, 2, 3])
})
it('offers ad-libs for review and preserves differences between versions', () => {
  const input = 'Come on, church!\nWe lift our voices\nshálom and shálom\nI am here'
  const changes = suggestLyricCorrections(input, 'shálom => Shálom', 'We lift our hands')
  expect(changes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: 'spoken cue',
        before: 'Come on, church!',
        after: 'Come on, church!'
      }),
      expect.objectContaining({ after: 'Shálom and Shálom' }),
      expect.objectContaining({ after: 'We lift our hands' })
    ])
  )
})
it('rejects stale suggestions and unsolicited model omission', () => {
  const document = buildSourceDocument([{ id: 'L0', text: 'Sing again' }])
  const raw = {
    sourceHash: document.hash,
    taskVersion: '1.0.0',
    schemaVersion: 1,
    edits: [{ line: 'L0', kind: 'ad-lib', replacement: '' }]
  }
  expect(lyricCopyeditTask.validate({ document }, raw).ok).toBe(false)
  expect(
    lyricCopyeditTask.validate({ document }, { ...raw, sourceHash: 'stale', edits: [] }).ok
  ).toBe(false)
})
it('remounts a chord at its word after a split and preserves a distinct chorus repeat', () => {
  const song = buildPersistedStructureFromLyrics({
    songId: 's',
    lyrics: '[chorus]\nWe sing again\n[chorus]\nWe sing again'
  })
  song.chords.push({
    id: 'c',
    lineId: song.lines[0].id,
    anchor: { kind: 'lyric_range', startOffset: 3, endOffset: 7 },
    chord: parseChordSymbol('D')
  })
  const next = structureWithReviewedPages(song, [['We', 'sing again'], ['We sing again']], true)
  expect(editorLyricPageText(next)).toBe('We\nsing again\n\nWe sing again')
  expect(
    next.chords.map((c) => [next.lines.find((l) => l.id === c.lineId)?.displayText, c.anchor])
  ).toEqual(
    expect.arrayContaining([
      ['sing again', { kind: 'lyric_range', startOffset: 0, endOffset: 4 }],
      ['We sing again', { kind: 'lyric_range', startOffset: 3, endOffset: 7 }]
    ])
  )
})

it('uses the stressed vowel for rhyme and respects a measured pause in a short line', () => {
  const { rhymeEnding } = jest.requireActual<
    typeof import('../../../src/shared/songModel/lyricReview')
  >('../../../src/shared/songModel/lyricReview')
  const dictionary = { blue: 'B L UW1', through: 'TH R UW1', love: 'L AH1 V', move: 'M UW1 V' }
  expect(rhymeEnding('blue', dictionary)).toBe(rhymeEnding('through', dictionary))
  expect(rhymeEnding('love', dictionary)).not.toBe(rhymeEnding('move', dictionary))
  const text = 'We sing in hope we walk in peace'
  expect(
    phraseLines(
      text,
      [
        {
          startMs: 0,
          endMs: 4600,
          lines: [text],
          words: [{ text: 'we', index: 4, startMs: 2200 }],
          pausesMs: [2190]
        }
      ],
      '',
      ''
    )
  ).toBe('We sing in hope\nwe walk in peace')
})

it('creates sections from imported headers without projecting them', () => {
  const source = 'Verse 1\nWe gather here\nChorus:\nWe sing again'
  const pages = [['We gather here'], ['We sing again']]
  const song = buildPersistedStructureFromLyrics({ songId: 'empty', lyrics: '' })
  const prepared = structureWithReviewedPages(song, pages, true, { text: source, marker: '' })
  expect(prepared.definitions.map((d) => d.type)).toEqual(['verse', 'chorus'])
  expect(editorLyricPageText(prepared)).toBe('We gather here\n\nWe sing again')
})
it('identifies repeated passages for human review and keeps both occurrences', () => {
  const part = 'Sing with me\nRaise your voice'
  const text = part + '\n\nAnother line\n\n' + part
  expect(suggestLyricCorrections(text, '', '')).toContainEqual(
    expect.objectContaining({
      kind: 'section',
      row: 5,
      before: 'Sing with me',
      after: 'Sing with me'
    })
  )
})
