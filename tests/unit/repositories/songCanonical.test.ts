import { eq } from 'drizzle-orm'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb, getSqlite } from '../../../src/db/db'
import { songVersions, songs } from '../../../src/db/schema'
import {
  createSong,
  importServiceSongs,
  getSongById,
  updateSong,
  listSongVersions,
  getSongStructure,
  saveContentVersion
} from '../../../src/db/repositories/songRepository'
import {
  ensureSongsCanonicalMigrated,
  migrateSongsCanonicalBatch
} from '../../../src/db/migrateSongsCanonical'

describe('VRS-172 song versioning + canonical migration', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('rolls back both song records and search rows if a later service song fails', () => {
    const db = getSqlite()
    db.exec(
      "CREATE TRIGGER reject_late_song BEFORE INSERT ON songs WHEN NEW.title = 'Fail' BEGIN SELECT RAISE(ABORT, 'fixture failure'); END"
    )
    expect(() =>
      importServiceSongs([
        { title: 'First', lyrics: 'Opening' },
        { title: 'Fail', lyrics: 'Closing' }
      ])
    ).toThrow(/fixture failure/)
    expect(db.prepare("SELECT id FROM songs WHERE title='First'").all()).toEqual([])
    expect(db.prepare("SELECT id FROM songs_fts WHERE title='First'").all()).toEqual([])
  })

  it('reopens reviewed pages in the pinned song version after the tip changes', async () => {
    const { buildPersistedStructureFromLyrics } =
      await import('../../../src/shared/songModel/buildFromLyrics')
    const { structureWithReviewedPages, editorLyricPageText } =
      await import('../../../src/shared/songModel/prepareLyrics')
    const structure = buildPersistedStructureFromLyrics({
      songId: 'prepared',
      lyrics: '[chorus]\nFirst\nLast\n[chorus]\nFirst\nLast'
    })
    const input = {
      songId: 'prepared',
      title: 'Prepared',
      projectedLyrics: structure.version.projectedLyrics,
      projectedVerseArrangement: null,
      createIfMissing: true
    }
    structure.lyricReview = {
      original: 'Original performance',
      recording: { source: 'OCR', cues: [{ startMs: 1500, endMs: 2900, lines: ['First'] }] },
      notes: [{ row: 0, role: 'leader', text: 'First' }]
    }
    const first = await saveContentVersion({
      ...input,
      structure: structureWithReviewedPages(structure, [['First', 'Last'], ['First'], ['Last']])
    })
    const pinnedReview = structuredClone(structure.lyricReview)
    structure.lyricReview = { original: 'Second source', notes: [] }
    await saveContentVersion({
      ...input,
      structure: structureWithReviewedPages(structure, [['First'], ['Last'], ['First', 'Last']])
    })
    expect(
      (await getSongStructure('prepared', { versionId: first.versionId }))?.lyricReview
    ).toEqual(pinnedReview)
    expect((await getSongStructure('prepared'))?.lyricReview?.original).toBe('Second source')
    expect(
      editorLyricPageText((await getSongStructure('prepared', { versionId: first.versionId }))!)
    ).toBe('First\nLast\n\nFirst\n\nLast')
    expect(editorLyricPageText((await getSongStructure('prepared'))!)).toBe(
      'First\n\nLast\n\nFirst\nLast'
    )
  })
  it('creates an initial version and tip pointer on createSong', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Song',
        lyrics: '[verse]\nHello',
        verseArrangement: 'V1',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const song = await getSongById('s1')
    expect(song?.latestVersionId).toBeTruthy()
    expect(song?.lyrics).toBe('[verse]\nHello')
    const versions = await listSongVersions('s1')
    expect(versions).toHaveLength(1)
  })

  it('creates a new version on lyrics edit but not on metadata-only edit', async () => {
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
    const before = await getSongById('s1')
    await updateSong('s1', { title: 'Renamed' })
    expect((await listSongVersions('s1')).length).toBe(1)
    expect((await getSongById('s1'))?.latestVersionId).toBe(before?.latestVersionId)

    await updateSong('s1', { lyrics: '[verse]\nHello\nWorld' })
    const versions = await listSongVersions('s1')
    expect(versions.length).toBe(2)
    const after = await getSongById('s1')
    expect(after?.latestVersionId).not.toBe(before?.latestVersionId)
    expect(after?.lyrics).toBe('[verse]\nHello\nWorld')
  })

  it('migrates flat songs without changing lyrics or arrangement projection', async () => {
    const db = getDb()
    db.insert(songs)
      .values({
        id: 'legacy',
        title: 'Legacy',
        artist: null,
        composer: null,
        lyrics: '[chorus]\nSing',
        verseArrangement: 'C1',
        latestVersionId: null,
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date()
      })
      .run()

    const result = migrateSongsCanonicalBatch(10)
    expect(result.complete).toBe(true)
    const song = db.select().from(songs).where(eq(songs.id, 'legacy')).get()
    expect(song?.lyrics).toBe('[chorus]\nSing')
    expect(song?.verseArrangement).toBe('C1')
    expect(song?.latestVersionId).toBeTruthy()
    const versionCount = db
      .select()
      .from(songVersions)
      .where(eq(songVersions.songId, 'legacy'))
      .all()
    expect(versionCount).toHaveLength(1)

    // Idempotent
    ensureSongsCanonicalMigrated()
    expect(
      db.select().from(songVersions).where(eq(songVersions.songId, 'legacy')).all()
    ).toHaveLength(1)
  })

  it('projects pinned historical lyrics after tip moves on', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Song',
        lyrics: 'Line A\nLine B',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const v1 = (await getSongById('s1'))!.latestVersionId!
    await updateSong('s1', { lyrics: 'Line C' })
    const tip = await getSongById('s1')
    expect(tip?.lyrics).toBe('Line C')
    const pinned = await getSongById('s1', { versionId: v1 })
    expect(pinned?.lyrics).toBe('Line A\nLine B')
  })

  it.each([
    ['empty', '', null],
    ['unicode', 'Jésus\nélève\n🎵', 'V1'],
    ['malformed marker', '[notasection]\nStill text', null],
    ['repeated sections', '[verse]\nA\n\n[chorus]\nC\n\n[verse]\nA\n\n[chorus]\nC', 'V1 C1 V2 C2']
  ])('migrates %s songs without changing projection bytes', async (_label, lyrics, arrangement) => {
    const db = getDb()
    db.insert(songs)
      .values({
        id: `legacy-${_label}`,
        title: 'Legacy',
        artist: null,
        composer: null,
        lyrics,
        verseArrangement: arrangement,
        latestVersionId: null,
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date()
      })
      .run()

    migrateSongsCanonicalBatch(10)
    const song = db
      .select()
      .from(songs)
      .where(eq(songs.id, `legacy-${_label}`))
      .get()
    expect(song?.lyrics).toBe(lyrics)
    expect(song?.verseArrangement).toBe(arrangement)
    expect(song?.latestVersionId).toBeTruthy()
  })

  it('persists chord_events on definition lines across DB round-trip', async () => {
    await createSong(
      {
        id: 's-chord',
        title: 'Chorded',
        lyrics: '[verse]\nHello',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const song = await getSongById('s-chord')
    const { loadPersistedSongStructure } =
      await import('../../../src/db/repositories/songVersionRepository')
    const { insertPersistedSongStructure } = await import('../../../src/db/migrateSongsCanonical')
    const structure = await loadPersistedSongStructure(song!.latestVersionId!)
    expect(structure).toBeTruthy()
    const lineId = structure!.lines[0]!.id
    structure!.chords = [
      {
        id: 'chord-1',
        lineId,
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
    // Write a new version with the chord attached
    const { buildPersistedStructureFromLyrics } =
      await import('../../../src/shared/songModel/buildFromLyrics')
    const next = buildPersistedStructureFromLyrics({
      songId: 's-chord',
      lyrics: '[verse]\nHello',
      verseArrangement: null
    })
    next.chords = [
      {
        id: 'chord-2',
        lineId: next.lines[0]!.id,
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
    const db = getDb()
    db.transaction((tx) => {
      insertPersistedSongStructure(tx, next, {
        dualWriteLyrics: '[verse]\nHello',
        dualWriteArrangement: null
      })
    })
    const reloaded = await loadPersistedSongStructure(next.version.id)
    expect(reloaded?.chords).toHaveLength(1)
    expect(reloaded?.chords[0]?.chord.sourceToken).toBe('C')
    expect(reloaded?.chords[0]?.lineId).toBe(next.lines[0]!.id)
  })
})
