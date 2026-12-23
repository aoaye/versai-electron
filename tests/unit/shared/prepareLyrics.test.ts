import {
  parseCaptionCues,
  previewLyricPages,
  structureWithReviewedPages,
  editorLyricPageText
} from '../../../src/shared/songModel/prepareLyrics'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import { buildProjectionSlidesFromStructure } from '../../../src/shared/songModel/projectionSlides'
import { toLyricTrackingDocument } from '../../../src/shared/songModel/toLyricTrackingDocument'
import { remapPersistedStructureIds } from '../../../src/shared/songModel/remapPersistedStructureIds'
import { readLyricFrame, youtubeVideoUrl } from '../../../src/media/recordingLyrics'

it('partitions within source boundaries and treats a marker as literal whole-line text', () => {
  const verse = 'a\nb\nc\nd\ne\nf\ng'
  expect(previewLyricPages(verse + '\n.*\nword.*\n\nend', '.*', false)).toEqual([
    ['a', 'b', 'c'],
    ['d', 'e', 'f'],
    ['g'],
    ['word.*'],
    ['end']
  ])
  expect(previewLyricPages(verse, '', false, 2).map((page) => page.length)).toEqual([2, 2, 2, 1])
  expect(() => previewLyricPages(verse, '', false, 0)).toThrow()
  expect(previewLyricPages(verse, '', true)).toEqual([verse.split('\n')])
})
it('reads timed captions, removes markup and rolling overlaps, and retains later repetitions', () => {
  const raw =
    'WEBVTT\r\n\r\n1\r\n00:00:00.000 --> 00:00:02.500\r\n<c>A &amp; B</c>\r\n\r\n00:02.000 --> 00:03.000 align:start\nA &amp; B\nC\n\n3\n00:00:04,000 --> 00:00:06,000\nC'
  expect(parseCaptionCues(raw)).toEqual([
    { startMs: 0, endMs: 2500, lines: ['A & B'] },
    { startMs: 2000, endMs: 3000, lines: ['C'] },
    { startMs: 4000, endMs: 6000, lines: ['C'] }
  ])
})
it('keeps projected and tracked repeats distinct across immutable version IDs', () => {
  const structure = buildPersistedStructureFromLyrics({
    songId: 's',
    lyrics: '[chorus]\nOne\nTwo\n[chorus]\nOne\nTwo'
  })
  const pages = [['One', 'Two'], ['One'], ['Two']]
  const grouped = structureWithReviewedPages(structure, pages)
  const remapped = remapPersistedStructureIds(grouped, { songId: 's' })
  expect(editorLyricPageText(remapped)).toBe('One\nTwo\n\nOne\n\nTwo')
  expect(buildProjectionSlidesFromStructure(remapped, 'x')?.map((slide) => slide.text)).toEqual(
    pages.map((page) => page.join('\n'))
  )
  const tracking = toLyricTrackingDocument({ structure: remapped, songId: 's', idPrefix: 'x' })
  expect(
    tracking.slides.map((slide) => slide.lineIds.map((id) => tracking.linesById[id].displayText))
  ).toEqual(pages)
  expect(new Set(tracking.slides.flatMap((slide) => slide.lineIds)).size).toBe(4)
  expect(() => structureWithReviewedPages(grouped, [['different']])).toThrow('new song')
})
it('normalizes YouTube links and rejects non-video sources', () => {
  expect(youtubeVideoUrl('https://youtu.be/abcdefghijk?t=42')).toBe(
    'https://www.youtube.com/watch?v=abcdefghijk'
  )
  expect(() => youtubeVideoUrl('https://example.com/watch?v=abcdefghijk')).toThrow()
  expect(() => youtubeVideoUrl('https://www.youtube.com/playlist?list=x')).toThrow()
})

it('retains the chord on both chorus performances when AI assigns different section types', async () => {
  const { applyLyricFormattingProposal } =
    await import('../../../src/shared/songModel/applyLyricFormattingProposal')
  const { buildSourceDocumentFromStructure } =
    await import('../../../src/shared/songModel/buildSourceDocumentFromEditor')
  const { parseChordSymbol } = await import('../../../src/shared/songModel/chordParse')
  const structure = buildPersistedStructureFromLyrics({
    songId: 's',
    lyrics: '[chorus]\nSing again\n[chorus]\nSing again'
  })
  structure.chords.push({
    id: 'c',
    lineId: structure.lines[0].id,
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 4 },
    chord: parseChordSymbol('G')
  })
  const source = buildSourceDocumentFromStructure(structure)
  const result = applyLyricFormattingProposal(structure, source, {
    schemaVersion: 1,
    sourceHash: source.hash,
    taskVersion: '1.0.0',
    warnings: [],
    sections: source.atoms.map((atom, i) => ({
      proposedType: i ? 'chorus' : 'verse',
      sourceSpanIds: [atom.id],
      slides: [{ sourceSpanIds: [atom.id] }]
    }))
  })
  expect(result.ok).toBe(true)
  if (result.ok) {
    expect(new Set(result.structure.lines.map((line) => line.id)).size).toBe(2)
    expect(result.structure.chords.map((chord) => chord.lineId)).toEqual(
      result.structure.lines.map((line) => line.id)
    )
    expect(result.structure.projectionSlideGroups).toHaveLength(2)
  }
})

it('collapses touching YouTube roll-up fragments without losing a real consecutive repetition', () => {
  const cue = (a: string, b: string, text: string): string =>
    a + ' --> ' + b + ' align:start position:0%\n' + text
  const raw = [
    'WEBVTT\nKind: captions\nLanguage: en',
    cue('00:00:00.000', '00:00:01.000', ' \nSing'),
    cue('00:00:01.000', '00:00:01.010', 'Sing\n '),
    cue('00:00:01.010', '00:00:02.000', 'Sing\nSing')
  ].join('\n\n')
  expect(parseCaptionCues(raw).flatMap((c) => c.lines)).toEqual(['Sing', 'Sing'])
})

it('rejects uncertain scene texture and keeps the original lines of a confident lyric frame', () => {
  const word = (line: number, position: number, confidence: number, text: string): string =>
    ['5', 1, 1, 1, line, position, 0, 0, 20, 10, confidence, text].join('\t')
  expect(readLyricFrame(word(1, 1, 54, 'aa') + '\n' + word(1, 2, 10, '%'))).toEqual([])
  expect(readLyricFrame(word(1, 1, 94, '?'))).toEqual([])
  expect(readLyricFrame(word(1, 1, 95, 'I'))).toEqual(['I'])
  expect(
    readLyricFrame(
      [word(1, 1, 96, 'Sing'), word(1, 2, 35, 'on'), word(2, 1, 92, 'Together')].join('\n')
    )
  ).toEqual(['Sing on', 'Together'])
})

it('keeps both occurrence cues on validated relabeling and rejects a merge across them', async () => {
  const { validateLyricFormattingProposal } =
    await import('../../../src/shared/structuredGeneration/tasks/lyricFormatting')
  const { applyLyricFormattingProposal } =
    await import('../../../src/shared/songModel/applyLyricFormattingProposal')
  const { buildSourceDocumentFromStructure } =
    await import('../../../src/shared/songModel/buildSourceDocumentFromEditor')
  const structure = buildPersistedStructureFromLyrics({
    songId: 's',
    lyrics: '[chorus]\nLight\n[chorus]\nLight'
  })
  structure.occurrences[0].performance = { cue: 'First' }
  structure.occurrences[1].performance = { cue: 'Lift' }
  const document = buildSourceDocumentFromStructure(structure)
  const proposal = validateLyricFormattingProposal(
    { document },
    {
      schemaVersion: 1,
      sourceHash: document.hash,
      taskVersion: '1.0.0',
      warnings: [],
      sections: document.atoms.map((atom, i) => ({
        proposedType: i ? 'tag' : 'chorus',
        sourceSpanIds: [atom.id],
        slides: [{ sourceSpanIds: [atom.id] }]
      }))
    }
  )
  expect(proposal.errors).toEqual([])
  if (!proposal.value) throw Error('Missing proposal')
  const result = applyLyricFormattingProposal(structure, document, proposal.value)
  expect(result.ok && result.structure.occurrences.map((o) => o.performance?.cue)).toEqual([
    'First',
    'Lift'
  ])
  const ids = document.atoms.map((a) => a.id)
  const merged = applyLyricFormattingProposal(structure, document, {
    ...proposal.value,
    sections: [{ proposedType: 'chorus', sourceSpanIds: ids, slides: [{ sourceSpanIds: ids }] }]
  })
  expect(merged).toMatchObject({ ok: false, errors: [expect.stringContaining('musician cues')] })
})
