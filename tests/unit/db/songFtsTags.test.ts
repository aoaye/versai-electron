import { createTestDatabase, closeActiveTestDatabase, getActiveTestSqlite } from './testDatabase'
import {
  createSong,
  deleteSong,
  getSongStructure,
  saveContentVersion,
  searchSongs,
  updateSong
} from '../../../src/db/repositories/songRepository'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import { ensureSongsFtsReady, searchSongIdsViaFts } from '../../../src/db/songFts'

describe('songs_fts tag indexing & 4-col upgrade', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('indexes tags on createSong, preserves tags on metadata/content edits, and searches by tag', async () => {
    await createSong(
      {
        id: 'song-tag-1',
        title: 'Grace Hymn',
        artist: 'Hymn Writer',
        lyrics: '[verse]\nSweet sound',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      ['Easter', 'Worship']
    )

    expect(searchSongIdsViaFts('Easter')).toEqual(['song-tag-1'])
    const found = await searchSongs('Worship')
    expect(found).toHaveLength(1)
    expect(found[0]?.id).toBe('song-tag-1')

    // Metadata-only update without tagNames must keep existing tags in songs_fts
    await updateSong('song-tag-1', { title: 'Amazing Grace Hymn' })
    expect(searchSongIdsViaFts('Easter')).toEqual(['song-tag-1'])

    // saveContentVersion without tags must keep existing tags in songs_fts
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-tag-1',
      lyrics: '[verse]\nNew lyrics line',
      verseArrangement: null
    })
    await saveContentVersion({
      songId: 'song-tag-1',
      title: 'Amazing Grace Hymn',
      structure,
      projectedLyrics: '[verse]\nNew lyrics line',
      projectedVerseArrangement: null
    })
    expect(searchSongIdsViaFts('Easter')).toEqual(['song-tag-1'])
    expect(searchSongIdsViaFts('New')).toEqual(['song-tag-1'])
  })

  it('round-trips musical arrangement defaults and individual occurrence overrides', async () => {
    const songId = 'performance-song'
    const lyrics = '[chorus]\nSing with joy\n[verse]\nHope returns\n[chorus]\nSing with joy'
    const structure = buildPersistedStructureFromLyrics({ songId, lyrics })
    structure.arrangements[0]!.performance = { tempoBpm: 90, timeSignature: '6/8' }
    structure.occurrences.at(-1)!.performance = {
      concertKey: 'D',
      bars: 8,
      cue: 'Hold final chord'
    }
    await saveContentVersion({
      songId,
      title: 'Sing with joy',
      structure,
      projectedLyrics: lyrics,
      projectedVerseArrangement: null,
      createIfMissing: true
    })
    const loaded = await getSongStructure(songId)
    expect(loaded?.arrangements[0]?.performance).toEqual({ tempoBpm: 90, timeSignature: '6/8' })
    expect(loaded?.occurrences[0]?.performance).toBeUndefined()
    expect(loaded?.occurrences.at(-1)?.performance).toEqual({
      concertKey: 'D',
      bars: 8,
      cue: 'Hold final chord'
    })
  })

  it('upgrades legacy 4-column songs_fts table without tags column on ensureSongsFtsReady', async () => {
    await createSong(
      {
        id: 'song-upgrade-1',
        title: 'Upgrade Song',
        lyrics: '[verse]\nLine',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      ['Pentecost']
    )

    // Simulate legacy 4-col table with matching row count
    const sqlite = getActiveTestSqlite()!
    sqlite.exec('DROP TABLE IF EXISTS songs_fts')
    sqlite.exec(
      "CREATE VIRTUAL TABLE songs_fts USING fts5(id UNINDEXED, title, artist, lyrics, tokenize = 'porter unicode61')"
    )
    sqlite
      .prepare('INSERT INTO songs_fts (id, title, artist, lyrics) VALUES (?, ?, ?, ?)')
      .run('song-upgrade-1', 'Upgrade Song', '', '[verse]\nLine')

    ensureSongsFtsReady()

    const cols = sqlite.prepare('PRAGMA table_info(songs_fts)').all() as Array<{ name: string }>
    expect(cols.some((c) => c.name === 'tags')).toBe(true)
    expect(searchSongIdsViaFts('Pentecost')).toEqual(['song-upgrade-1'])
  })

  it('supports hyphenated tags and removes deleted songs from songs_fts', async () => {
    await createSong(
      {
        id: 'song-hyphen-1',
        title: 'Joyful Song',
        lyrics: '[verse]\nClap your hands',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      ['Up-Tempo']
    )

    expect(searchSongIdsViaFts('Up-Tempo')).toEqual(['song-hyphen-1'])
    await deleteSong('song-hyphen-1')
    expect(searchSongIdsViaFts('Up-Tempo')).toEqual([])
  })

  it('exposes song search via RetrievalEngine.searchSongs', async () => {
    const { createRetrievalEngine } = await import('../../../src/main/retrieval/retrievalEngine')
    await createSong(
      {
        id: 'song-ret-1',
        title: 'How Great',
        lyrics: '[verse]\nThen sings my soul',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      ['Anthem']
    )

    const engine = createRetrievalEngine({
      profileFor: jest.fn(),
      parse: jest.fn(),
      lexicalSearch: jest.fn().mockReturnValue([]),
      semanticSearch: jest.fn().mockResolvedValue([]),
      getOrdinal: jest.fn().mockReturnValue(null),
      searchSongs
    })
    const hits = await engine.searchSongs('Anthem')
    expect(hits.map((s) => s.id)).toEqual(['song-ret-1'])
  })
})
