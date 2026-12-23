import {
  editorLyricPageText,
  structureWithReviewedPages
} from '../../../src/shared/songModel/prepareLyrics'
import {
  applySongEditorCommand,
  projectFlatFromStructure
} from '../../../src/shared/songModel/applySongEditorCommand'
import {
  documentFromStructure,
  emptySongEditorDocument,
  pitchClassFromKey
} from '../../../src/shared/songModel/editorTypes'
import {
  computeDisplaySemitones,
  projectChordsForDisplay
} from '../../../src/shared/songModel/projectChordsForDisplay'
import {
  commitSongEditorDocument,
  createSongEditorHistory,
  isSongEditorHistoryDirty,
  markSongEditorSaved,
  redoSongEditorHistory,
  undoSongEditorHistory
} from '../../../src/shared/songModel/songEditorHistory'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import {
  createSong,
  getSongById,
  getSongStructure,
  saveContentVersion,
  updateSong
} from '../../../src/db/repositories/songRepository'

describe('VRS-173 song editor commands + projection', () => {
  it('inserts chords and remaps or removes on lyric delete', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'Hello world'
    }).doc
    const lineId = doc.structure.lines[0]!.id
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'C',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
      chordId: 'c1'
    }).doc
    expect(doc.structure.chords).toHaveLength(1)

    const blocked = applySongEditorCommand(doc, {
      type: 'replace_line_text',
      lineId,
      displayText: '',
      resolveConflicts: 'block'
    })
    expect(blocked.conflicts.length).toBeGreaterThan(0)

    const removed = applySongEditorCommand(doc, {
      type: 'replace_line_text',
      lineId,
      displayText: '',
      resolveConflicts: 'remove'
    })
    expect(removed.doc.structure.chords).toHaveLength(0)
  })

  it('undo restores mixed lyric+chord batches', () => {
    let history = createSongEditorHistory(emptySongEditorDocument({ songId: 's1' }))
    let doc = applySongEditorCommand(history.present, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'A'
    }).doc
    history = commitSongEditorDocument(history, doc)
    const lineId = history.present.structure.lines[0]!.id
    doc = applySongEditorCommand(history.present, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'G',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
    }).doc
    history = commitSongEditorDocument(history, doc)
    expect(history.present.structure.chords).toHaveLength(1)
    history = undoSongEditorHistory(history)
    expect(history.present.structure.chords).toHaveLength(0)
    history = redoSongEditorHistory(history)
    expect(history.present.structure.chords).toHaveLength(1)
    expect(isSongEditorHistoryDirty(history)).toBe(true)
    history = markSongEditorSaved(history)
    expect(isSongEditorHistoryDirty(history)).toBe(false)
  })

  it('computes display semitones from concert baseline, display key, and capo', () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 's1',
      lyrics: '[verse]\nHi'
    })
    structure.version.meta.originalKey = 'C'
    structure.version.meta.defaultKey = 'C'
    const doc = documentFromStructure({
      songId: 's1',
      title: 'T',
      artist: null,
      composer: null,
      isFavorite: false,
      tags: [],
      structure
    })
    expect(pitchClassFromKey('C')).toBe(0)
    expect(
      computeDisplaySemitones(doc, {
        displayKey: 'D',
        capo: 0,
        notationSystem: 'letter',
        enharmonicPrefer: null
      })
    ).toBe(2)
    expect(
      computeDisplaySemitones(doc, {
        displayKey: 'D',
        capo: 2,
        notationSystem: 'letter',
        enharmonicPrefer: null
      })
    ).toBe(0)

    doc.structure.chords = [
      {
        id: 'c1',
        lineId: doc.structure.lines[0]!.id,
        anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
        chord: {
          root: 0,
          accidental: null,
          quality: 'maj',
          extensions: [],
          bass: null,
          sourceToken: 'C',
          status: 'ok'
        }
      }
    ]
    const projected = projectChordsForDisplay(doc, {
      displayKey: 'D',
      capo: 0,
      notationSystem: 'letter',
      enharmonicPrefer: '#'
    })
    expect(projected[0]!.rendered).toMatch(/^D/)
    expect(doc.structure.chords[0]!.chord.sourceToken).toBe('C')
  })

  it('derives projected lyrics from structure without wiping chords', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'insert_section',
      sectionType: 'chorus',
      content: 'Sing'
    }).doc
    const lineId = doc.structure.lines[0]!.id
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'Am',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
    }).doc
    const flat = projectFlatFromStructure(doc.structure)
    expect(flat.projectedLyrics).toContain('[chorus]')
    expect(flat.projectedLyrics).toContain('Sing')
    expect(doc.structure.chords).toHaveLength(1)
  })
  it('shifts zero-width anchors when text is inserted before them', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'Hello'
    }).doc
    const lineId = doc.structure.lines[0]!.id
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'C',
      anchor: { kind: 'lyric_range', startOffset: 2, endOffset: 2 },
      chordId: 'c1'
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'replace_line_text',
      lineId,
      displayText: 'xxHello',
      resolveConflicts: 'remove'
    }).doc
    const chord = doc.structure.chords[0]!
    expect(chord.anchor).toEqual({ kind: 'lyric_range', startOffset: 4, endOffset: 4 })
  })

  it('clamps end zero-width anchors when suffix is deleted', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'Hello'
    }).doc
    const lineId = doc.structure.lines[0]!.id
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'C',
      anchor: { kind: 'lyric_range', startOffset: 5, endOffset: 5 },
      chordId: 'c1'
    }).doc
    const result = applySongEditorCommand(doc, {
      type: 'replace_line_text',
      lineId,
      displayText: 'Hell',
      resolveConflicts: 'block'
    })
    expect(result.conflicts).toHaveLength(0)
    expect(result.doc.structure.chords[0]!.anchor).toEqual({
      kind: 'lyric_range',
      startOffset: 4,
      endOffset: 4
    })
  })

  it('moves a chord to another line and offset', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'One\nTwo'
    }).doc
    const [lineA, lineB] = doc.structure.lines.slice().sort((a, b) => a.ordinal - b.ordinal)
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: lineA!.id,
      sourceToken: 'G',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
      chordId: 'c1'
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'move_chord_anchor',
      chordId: 'c1',
      lineId: lineB!.id,
      anchor: { kind: 'lyric_range', startOffset: 1, endOffset: 1 }
    }).doc
    expect(doc.structure.chords[0]!.lineId).toBe(lineB!.id)
    expect(doc.structure.chords[0]!.anchor).toEqual({
      kind: 'lyric_range',
      startOffset: 1,
      endOffset: 1
    })
  })
})

describe('VRS-173 structure-preserving save', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('round-trips chords and keys through saveContentVersion', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Song',
        lyrics: '[verse]\nHello',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const structure = (await getSongStructure('s1'))!
    structure.version.meta.originalKey = 'G'
    structure.version.meta.defaultKey = 'G'
    structure.chords = [
      {
        id: 'chord-1',
        lineId: structure.lines[0]!.id,
        anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
        chord: {
          root: 7,
          accidental: null,
          quality: 'maj',
          extensions: [],
          bass: null,
          sourceToken: 'G',
          status: 'ok'
        }
      }
    ]
    const flat = projectFlatFromStructure(structure)
    await saveContentVersion({
      songId: 's1',
      title: 'Song',
      structure,
      projectedLyrics: flat.projectedLyrics,
      projectedVerseArrangement: flat.projectedVerseArrangement
    })
    const reloaded = await getSongStructure('s1')
    expect(reloaded?.chords).toHaveLength(1)
    expect(reloaded?.chords[0]?.chord.sourceToken).toBe('G')
    expect(reloaded?.version.meta.originalKey).toBe('G')
    const tip = await getSongById('s1')
    expect(tip?.lyrics).toContain('Hello')
  })

  it('metadata-only update still does not create a content version', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Song',
        lyrics: '[verse]\nHello',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const before = (await getSongById('s1'))!.latestVersionId
    await updateSong('s1', { title: 'Renamed' })
    expect((await getSongById('s1'))!.latestVersionId).toBe(before)
  })

  it('metadata-only updateSong without lyrics keeps persisted chords', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Song',
        lyrics: '[verse]\nHello',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const structure = (await getSongStructure('s1'))!
    structure.chords = [
      {
        id: 'chord-1',
        lineId: structure.lines[0]!.id,
        anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
        chord: {
          root: 0,
          accidental: null,
          quality: 'maj',
          extensions: [],
          bass: null,
          sourceToken: 'C',
          status: 'ok'
        }
      }
    ]
    const flat = projectFlatFromStructure(structure)
    await saveContentVersion({
      songId: 's1',
      title: 'Song',
      structure,
      projectedLyrics: flat.projectedLyrics,
      projectedVerseArrangement: flat.projectedVerseArrangement
    })
    const before = (await getSongById('s1'))!.latestVersionId
    await updateSong('s1', { title: 'Renamed Only' })
    expect((await getSongById('s1'))!.latestVersionId).toBe(before)
    expect((await getSongStructure('s1'))?.chords).toHaveLength(1)
    expect((await getSongStructure('s1'))?.chords[0]?.chord.sourceToken).toBe('C')
  })

  it('applies lyric structure proposals as one undoable transaction (VRS-211)', () => {
    let history = createSongEditorHistory(emptySongEditorDocument({ songId: 's1' }))
    let doc = applySongEditorCommand(history.present, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'Hello\nWorld'
    }).doc
    history = commitSongEditorDocument(history, doc)
    const replacement = buildPersistedStructureFromLyrics({
      songId: 's1',
      lyrics: '[verse]\nHello\n\n[chorus]\nWorld'
    })
    doc = applySongEditorCommand(history.present, {
      type: 'apply_lyric_structure',
      structure: replacement
    }).doc
    history = commitSongEditorDocument(history, doc)
    expect(history.present.structure.occurrences.length).toBeGreaterThan(1)
    history = undoSongEditorHistory(history)
    expect(history.present.structure.occurrences).toHaveLength(1)
  })

  it('applies projection slide groups as one undoable transaction (VRS-212)', () => {
    let history = createSongEditorHistory(emptySongEditorDocument({ songId: 's1' }))
    let doc = applySongEditorCommand(history.present, {
      type: 'insert_section',
      sectionType: 'verse',
      content: 'Hello\nWorld'
    }).doc
    history = commitSongEditorDocument(history, doc)
    const lineIds = doc.structure.lines.map((line) => `line:${line.id}`)
    doc = applySongEditorCommand(history.present, {
      type: 'apply_projection_slide_groups',
      projectionSlideGroups: [{ sourceSpanIds: lineIds }]
    }).doc
    history = commitSongEditorDocument(history, doc)
    expect(doc.structure.projectionSlideGroups).toEqual([{ sourceSpanIds: lineIds }])
    history = undoSongEditorHistory(history)
    expect(history.present.structure.projectionSlideGroups).toBeUndefined()
  })

  it('applies taxonomy tag updates as one undoable set_tags command (VRS-214)', () => {
    let history = createSongEditorHistory(emptySongEditorDocument({ songId: 's1' }))
    let doc = applySongEditorCommand(history.present, { type: 'set_tags', tags: ['Existing'] }).doc
    history = commitSongEditorDocument(history, doc)
    doc = applySongEditorCommand(history.present, {
      type: 'set_tags',
      tags: ['Existing', 'Worship']
    }).doc
    history = commitSongEditorDocument(history, doc)
    expect(doc.tags).toEqual(['Existing', 'Worship'])
    history = undoSongEditorHistory(history)
    expect(history.present.tags).toEqual(['Existing'])
  })

  it('applies bulk lyrics on empty song into multi-section structure (VRS-325)', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'set_original_key',
      originalKey: 'G'
    }).doc
    const applied = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: `[verse]
Amazing grace how sweet the sound

[chorus]
My chains are gone`,
      resolveConflicts: 'block'
    })
    expect(applied.conflicts).toHaveLength(0)
    expect(applied.doc.structure.definitions.length).toBeGreaterThanOrEqual(2)
    expect(applied.doc.structure.lines.some((l) => l.displayText.includes('Amazing grace'))).toBe(
      true
    )
    expect(applied.doc.structure.version.meta.originalKey).toBe('G')
    expect(applied.doc.projectedLyrics).toContain('[verse]')
    expect(applied.doc.projectedLyrics).toContain('[chorus]')
  })

  it('remounts chords on matching bulk lyrics and conflicts when lines disappear (VRS-325)', () => {
    let doc = emptySongEditorDocument({ songId: 's1' })
    doc = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: '[verse]\nHello world',
      resolveConflicts: 'remove'
    }).doc
    const lineId = doc.structure.lines[0]!.id
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId,
      sourceToken: 'C',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 },
      chordId: 'c-bulk'
    }).doc
    expect(doc.structure.chords).toHaveLength(1)

    const remounted = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: '[verse]\nHello world\nSecond line',
      resolveConflicts: 'block'
    })
    expect(remounted.conflicts).toHaveLength(0)
    expect(remounted.doc.structure.chords).toHaveLength(1)
    expect(remounted.doc.structure.chords[0]!.lineId).not.toBe(lineId)

    const blocked = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: '[verse]\nCompletely different',
      resolveConflicts: 'block'
    })
    expect(blocked.conflicts.length).toBeGreaterThan(0)
    expect(blocked.doc.structure.chords).toHaveLength(1)
    expect(blocked.doc.structure.chords[0]!.lineId).toBe(lineId)

    const removed = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: '[verse]\nCompletely different',
      resolveConflicts: 'remove'
    })
    expect(removed.doc.structure.chords).toHaveLength(0)
    expect(removed.doc.structure.lines[0]!.displayText).toBe('Completely different')
  })
})

it.each([2, 3, 4])('preserves repeated sections and uses %i lines per page', (preferredLines) => {
  const lyrics =
    'Verse 1:\r\nOne\r\nTwo\r\nThree\r\nFour\r\n[Hook 2]\r\nChorus of praise\r\nHook\r\nChorus of praise'
  const result = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    preferredLines,
    lyrics
  })
  expect(result.doc.projectedLyrics).toBe(
    '[verse]\nOne\nTwo\nThree\nFour\n\n[chorus]\nChorus of praise\n\n[chorus]\nChorus of praise'
  )
  const groups = result.doc.structure.projectionSlideGroups!
  expect(groups).toHaveLength(Math.ceil(4 / preferredLines) + 2)
  expect(groups[0].sourceSpanIds).toHaveLength(preferredLines)
  expect(new Set(groups.flatMap((g) => g.sourceSpanIds)).size).toBe(6)
})

it('keeps multiple chords anchored to one line after converting plain headings', () => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: '[verse]\nMorning light'
  }).doc
  for (const [offset, chord] of [
    [0, 'G'],
    [8, 'D']
  ] as const) {
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: doc.structure.lines[0].id,
      sourceToken: chord,
      chordId: chord,
      anchor: { kind: 'lyric_range', startOffset: offset, endOffset: offset }
    }).doc
  }
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nMorning light\nAnother line'
  })
  expect(result.conflicts).toEqual([])
  expect(result.doc.structure.chords.map((c) => c.lineId)).toEqual(
    Array(2).fill(result.doc.structure.lines[0].id)
  )
})

it('retains exact section variants, literal lines and explicit slide breaks on a second edit', () => {
  const first = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics:
      'Verse 1\nNorth\n\nWest\nEast\nHook\nMorning\nHook\nMórning!\nVerse 2\nTwo lines\nVerse 3\nTwo\nlines'
  }).doc
  expect(first.projectedLyrics).toContain('North\n\nWest')
  expect(first.projectedLyrics).toContain('Mórning!')
  expect(first.projectedLyrics).toContain('Two\nlines')
  const second = applySongEditorCommand(first, {
    type: 'apply_bulk_lyrics',
    lyrics: first.projectedLyrics!.replace('East', 'East!')
  }).doc
  expect(second.structure.projectionSlideGroups?.map((g) => g.sourceSpanIds.length)).toEqual([
    1, 3, 1, 1, 1, 2
  ])
  const literal = {
    ...first,
    structure: buildPersistedStructureFromLyrics({
      songId: 'fresh',
      lyrics: '[verse]\nCross this\nBridge\nInto tomorrow'
    })
  }
  const edited = applySongEditorCommand(literal, {
    type: 'apply_bulk_lyrics',
    lyrics: '[verse]\nCross this\nBridge\nInto tomorrow!'
  }).doc
  expect(edited.projectedLyrics).toContain('Cross this\nBridge\nInto tomorrow!')
})
it('keeps the chord on the chorus when the verse repeats its words', () => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nLight\nChorus\nLight\nVerse 2\nStar'
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[1].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: doc.projectedLyrics!.replace('Star', 'Stars')
  })
  expect(result.doc.structure.chords[0].lineId).toBe(result.doc.structure.lines[1].id)
  const removed = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nLight\nVerse 2\nStar'
  })
  expect(removed.conflicts).toHaveLength(1)
})

it('retains reviewed import pagination after bulk wording changes', () => {
  const doc = emptySongEditorDocument({ songId: 'fresh' })
  doc.structure = structureWithReviewedPages(doc.structure, [['One'], ['Two', 'Three']], true, {
    text: 'One\n\nTwo\nThree',
    marker: ''
  })
  const next = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: '[verse]\nOne\nTwos\nThree'
  }).doc
  expect(editorLyricPageText(next.structure)).toBe('One\n\nTwos\nThree')
  expect(() =>
    applySongEditorCommand(next, { type: 'apply_bulk_lyrics', lyrics: 'Verse 1\nChorus' })
  ).toThrow('Add lyrics')
  expect(
    applySongEditorCommand(next, { type: 'apply_bulk_lyrics', lyrics: '' }).doc.projectedLyrics
  ).toBeNull()
})
it('blocks ambiguous chords on rearranged edited verses', () => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nLight\nVerse 2\nSouth\nLight'
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[1].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nSouth!\nLight\nVerse 2\nNorth!\nLight'
  })
  expect(result.conflicts).toHaveLength(1)
  expect(result.doc.structure.chords).toEqual(doc.structure.chords)
})
it('keeps the surviving exact verse cue after deleting a similar verse', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nMorning\nVerse 2\nMórning!'
  }).doc
  doc.structure.occurrences[0].performance = { cue: 'first' }
  doc.structure.occurrences[1].performance = { cue: 'second' }
  const blocked = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 2\nMórning!'
  })
  expect(blocked.conflicts[0].kind).toBe('performance_conflict')
  expect(blocked.doc.structure).toEqual(doc.structure)
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    resolveConflicts: 'remove',
    lyrics: 'Verse 2\nMórning!'
  })
  expect(result.doc.structure.occurrences[0].performance?.cue).toBe('second')
})

it.each([0, 1])('preserves both cues and shared chords when repeat %i is edited', (index) => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nChorus\nLight'
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[0].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  doc.structure.occurrences[0].performance = { cue: 'First' }
  doc.structure.occurrences[1].performance = { cue: 'Lift' }
  const lyrics = ['Light', 'Light']
    .map((word, i) => 'Chorus\n' + word + (i === index ? '!' : ''))
    .join('\n')
  const result = applySongEditorCommand(doc, { type: 'apply_bulk_lyrics', lyrics })
  expect(result.conflicts).toEqual([])
  const s = result.doc.structure
  expect(s.occurrences.map((o) => o.performance?.cue)).toEqual(['First', 'Lift'])
  expect(s.chords.map((c) => c.lineId)).toEqual(s.lines.map((l) => l.id))
  expect(new Set(s.chords.map((c) => c.id)).size).toBe(2)
  expect(
    applySongEditorCommand(result.doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nLight\nChorus\nLight'
    }).conflicts.length
  ).toBeGreaterThan(0)
})

it('reserves unchanged repeat variants before assigning the edited slot and checks joins', () => {
  const lyrics = (words: string[]): string => words.map((word) => 'Chorus\n' + word).join('\n')
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: lyrics(['Light', 'Light', 'Light!'])
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[0].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  doc.structure.occurrences.forEach((o, i) => {
    o.performance = { cue: String(i) }
  })
  for (const words of [
    ['Light?', 'Light', 'Light!'],
    ['Light', 'Light?', 'Light!'],
    ['Light!', 'Light', 'Light']
  ]) {
    const result = applySongEditorCommand(doc, { type: 'apply_bulk_lyrics', lyrics: lyrics(words) })
    expect(result.conflicts).toEqual([])
    const s = result.doc.structure
    expect(s.occurrences.map((o) => o.performance?.cue)).toEqual(
      words[0] === 'Light!' ? ['2', '1', '0'] : ['0', '1', '2']
    )
    const chordLines = s.chords.map((c) => s.lines.find((l) => l.id === c.lineId)?.displayText)
    expect(chordLines.sort()).toEqual([...new Set(words.filter((w) => w !== 'Light!'))].sort())
  }
  const joined = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: lyrics(['Light!', 'Light', 'Light!'])
  })
  expect(joined.conflicts).toHaveLength(1)
  expect(joined.doc.structure).toEqual(doc.structure)
})

it('keeps chords on unchanged lines when the adjacent lyric changes in a repeated section', () => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nToday\nChorus\nLight\nToday'
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[0].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  doc.structure.occurrences.forEach((o, i) => {
    o.performance = { cue: String(i) }
  })
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nTomorrow\nChorus\nLight\nToday'
  })
  expect(result.conflicts).toEqual([])
  expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(['0', '1'])
  expect(result.doc.structure.chords).toHaveLength(2)
})

it.each([8, 13])(
  'remounts the chord over the same word or point with end offset %i on edited repeats',
  (endOffset) => {
    let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nAmazing grace\nChorus\nAmazing grace'
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: doc.structure.lines[0].id,
      sourceToken: 'G',
      chordId: 'G',
      anchor: { kind: 'lyric_range', startOffset: 8, endOffset }
    }).doc
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nAmazing, grace!\nChorus\nAmazing grace'
    })
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.chords.map((c) => c.anchor)).toEqual([
      { kind: 'lyric_range', startOffset: 9, endOffset: endOffset + 1 },
      { kind: 'lyric_range', startOffset: 8, endOffset }
    ])
    const reverse = applySongEditorCommand(result.doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nAmazing grace!\nChorus\nAmazing grace'
    })
    expect(reverse.conflicts).toEqual([])
    expect(reverse.doc.structure.chords[0].anchor).toEqual({
      kind: 'lyric_range',
      startOffset: 8,
      endOffset
    })
  }
)

it.each(['Verse 2\n', ''])(
  'keeps chords on their original line when punctuation switches %s',
  (header) => {
    let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Verse 1\nNorth\nLight\n' + header + 'South\nLight!'
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: doc.structure.lines[1].id,
      sourceToken: 'G',
      chordId: 'G',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
    }).doc
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Verse 1\nNorth\nLight!\n' + header + 'South\nLight'
    })
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.chords[0].lineId).toBe(result.doc.structure.lines[1].id)
  }
)

it.each(['Today!', 'Tomorrow'])(
  'preserves parts when appending a chorus while editing a shared repeat to %s',
  (word) => {
    let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nLight\nToday\nChorus\nLight\nToday'
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: doc.structure.lines[0].id,
      sourceToken: 'G',
      chordId: 'G',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
    }).doc
    doc.structure.occurrences.forEach((o, i) => {
      o.performance = { cue: String(i) }
    })
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nLight\n' + word + '\nChorus\nLight\nToday\nChorus\nNew'
    })
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual([
      '0',
      '1',
      undefined
    ])
    expect(result.doc.structure.chords.map((c) => c.lineId)).toEqual(
      result.doc.structure.lines.filter((l) => l.displayText === 'Light').map((l) => l.id)
    )
  }
)

it.each([0, 1, 2])('keeps normalized repeats aligned across unrelated insertion at %i', (index) => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nChorus\nLight'
  }).doc
  doc.structure.occurrences.forEach((o, i) => {
    o.performance = { cue: String(i) }
  })
  const words = ['Light!', 'Light']
  words.splice(index, 0, 'New')
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: words.map((word) => 'Chorus\n' + word).join('\n')
  })
  const cues: (string | undefined)[] = ['0', '1']
  cues.splice(index, 0, undefined)
  expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(cues)
})

it.each([0, 1, 2])('aligns wording changes to shared lines across insertion at %i', (index) => {
  for (const edited of [0, 1]) {
    const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nLight\nToday\nChorus\nLight\nToday'
    }).doc
    doc.structure.occurrences.forEach((o, i) => {
      o.performance = { cue: String(i) }
    })
    const words = ['Light\nToday', 'Light\nToday']
    words[edited] = 'Light\nTomorrow'
    words.splice(index, 0, 'New')
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: words.map((word) => 'Chorus\n' + word).join('\n')
    })
    const cues: (string | undefined)[] = ['0', '1']
    cues.splice(index, 0, undefined)
    expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(cues)
  }
})
it.each(['South', 'South\nSouth'])(
  'keeps the final chord across manual page breaks before %s',
  (tail) => {
    let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Verse 1\nNorth\n' + tail
    }).doc
    doc = applySongEditorCommand(doc, {
      type: 'insert_chord',
      lineId: doc.structure.lines.at(-1)!.id,
      sourceToken: 'G',
      chordId: 'G',
      anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
    }).doc
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Verse 1\nNorth\n\n' + tail
    })
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.chords[0].lineId).toBe(result.doc.structure.lines.at(-1)!.id)
  }
)

it.each([0, 1, 2])('aligns all edited repeats across unrelated insertion at %i', (index) => {
  for (const [original, updated] of [
    ['Light', ['Light!', 'Light?']],
    ['Light\nToday', ['Light\nTomorrow', 'Light\nTomorrow']]
  ] as const) {
    const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\n' + original + '\nChorus\n' + original
    }).doc
    doc.structure.occurrences.forEach((o, i) => {
      o.performance = { cue: String(i) }
    })
    const words: string[] = [...updated]
    words.splice(index, 0, 'New')
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: words.map((word) => 'Chorus\n' + word).join('\n')
    })
    const cues: (string | undefined)[] = ['0', '1']
    cues.splice(index, 0, undefined)
    expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(cues)
  }
})

it('uses distinct lines to match edited verses with a common refrain after reordering', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nLight\nVerse 2\nSouth\nLight'
  }).doc
  doc.structure.occurrences[0].performance = { cue: 'North' }
  doc.structure.occurrences[1].performance = { cue: 'South' }
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nSouth\nLight\nWind\nVerse 2\nNorth\nLight\nWind'
  })
  expect(result.conflicts).toEqual([])
  expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual([
    'South',
    'North'
  ])
  const ambiguous = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nEast\nLight\nVerse 2\nWest\nLight'
  })
  expect(ambiguous.conflicts[0].kind).toBe('performance_conflict')
  expect(ambiguous.doc.structure).toEqual(doc.structure)
})

it('repaginates moved verses instead of exchanging their reviewed breaks', () => {
  const doc = emptySongEditorDocument({ songId: 'fresh' })
  doc.structure = structureWithReviewedPages(
    doc.structure,
    [['A'], ['B', 'C', 'D'], ['E', 'F', 'G'], ['H']],
    true,
    { text: 'Verse 1\nA\nB\nC\nD\nVerse 2\nE\nF\nG\nH', marker: '' }
  )
  const next = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    preferredLines: 2,
    lyrics: 'Verse 1\nE\nF\nG\nH\nVerse 2\nA\nB\nC\nD'
  }).doc
  expect(editorLyricPageText(next.structure)).toBe('E\nF\n\nG\nH\n\nA\nB\n\nC\nD')
})

it('blocks moving an occurrence-only cue when identical choruses are added or removed', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nChorus\nLight\nVerse 2\nSouth\nChorus\nLight'
  }).doc
  doc.structure.occurrences[1].performance = { cue: 'First only' }
  for (const lyrics of [
    'Verse 1\nNorth\nVerse 2\nSouth\nChorus\nLight',
    'Chorus\nLight\n' + doc.projectedLyrics
  ]) {
    const result = applySongEditorCommand(doc, { type: 'apply_bulk_lyrics', lyrics })
    expect(result.conflicts[0].kind).toBe('performance_conflict')
    expect(result.doc.structure).toEqual(doc.structure)
  }
})

it('does not use a shared refrain as evidence after another verse is matched', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nLight\nVerse 2\nSouth\nLight'
  }).doc
  doc.structure.occurrences[0].performance = { cue: 'North only' }
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nSouth\nLight\nVerse 2\nEast\nLight'
  })
  expect(result.conflicts[0].kind).toBe('performance_conflict')
})

it('retains explicit verse pagination when the entire chorus wording changes in place', () => {
  const doc = emptySongEditorDocument({ songId: 'fresh' })
  doc.structure = structureWithReviewedPages(
    doc.structure,
    [['One'], ['Two', 'Three'], ['Holy']],
    true,
    { text: 'Verse 1\nOne\n\nTwo\nThree\nChorus\nHoly', marker: '' }
  )
  const next = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    preferredLines: 3,
    lyrics: '[verse]\nOne\nTwo\nThree\n[chorus]\nHallelujah'
  }).doc
  expect(editorLyricPageText(next.structure)).toBe('One\n\nTwo\nThree\n\nHallelujah')
})

it.each([0, 1, 2])(
  'aligns distinct normalized variants when both change across insertion at %i',
  (index) => {
    const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nLight\nChorus\nLight!'
    }).doc
    doc.structure.occurrences.forEach((o, i) => {
      o.performance = { cue: String(i) }
    })
    const words = ['Light?', 'Light...']
    words.splice(index, 0, 'New')
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: words.map((word) => 'Chorus\n' + word).join('\n')
    })
    const cues: (string | undefined)[] = ['0', '1']
    cues.splice(index, 0, undefined)
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(cues)
  }
)

it('preserves line-shape identity when punctuation-edited choruses move', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nToday\nChorus\nLight Today'
  }).doc
  doc.structure.occurrences.forEach((o, i) => {
    o.performance = { cue: String(i) }
  })
  for (const reverse of [false, true]) {
    const words = ['Light\nToday!', 'Light Today!']
    if (reverse) words.reverse()
    const result = applySongEditorCommand(doc, {
      type: 'apply_bulk_lyrics',
      lyrics: 'Chorus\nNew\n' + words.map((word) => 'Chorus\n' + word).join('\n')
    })
    expect(result.conflicts).toEqual([])
    expect(result.doc.structure.occurrences.map((o) => o.performance?.cue)).toEqual(
      reverse ? [undefined, '1', '0'] : [undefined, '0', '1']
    )
  }
})

it('blocks moving an occurrence-only cue on removal and repunctuation of repeated variants', () => {
  const doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nChorus\nLight\nVerse 2\nSouth\nChorus\nLight!'
  }).doc
  doc.structure.occurrences[1].performance = { cue: 'First only' }
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Verse 1\nNorth\nVerse 2\nSouth\nChorus\nLight?'
  })
  expect(result.conflicts[0].kind).toBe('performance_conflict')
  expect(result.doc.structure).toEqual(doc.structure)
})

it('blocks moving an isolated chord after removing and editing similar repeats', () => {
  let doc = applySongEditorCommand(emptySongEditorDocument({ songId: 'fresh' }), {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight\nChorus\nLight!'
  }).doc
  doc = applySongEditorCommand(doc, {
    type: 'insert_chord',
    lineId: doc.structure.lines[0].id,
    sourceToken: 'G',
    chordId: 'G',
    anchor: { kind: 'lyric_range', startOffset: 0, endOffset: 0 }
  }).doc
  const result = applySongEditorCommand(doc, {
    type: 'apply_bulk_lyrics',
    lyrics: 'Chorus\nLight?'
  })
  expect(result.conflicts[0].kind).toBe('chord_anchor_conflict')
  expect(result.doc.structure).toEqual(doc.structure)
})
