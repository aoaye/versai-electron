import { runGlobalSearch, GlobalSearchContext } from '../../src/renderer/src/search/globalSearch'
import type {
  SongWithTags,
  SlideInfo,
  MediaInfo,
  FavoriteScriptureInfo
} from '../../src/shared/types'

function baseCtx(overrides: Partial<GlobalSearchContext> = {}): GlobalSearchContext {
  return {
    query: '',
    songs: [],
    slideDecks: [],
    agendaItems: [],
    agendaSlides: {},
    recentSongs: [],
    recentScriptures: [],
    recentMedia: [],
    perSourceLimit: 5,
    ...overrides
  }
}

describe('runGlobalSearch', () => {
  it('returns empty for blank query', async () => {
    const results = await runGlobalSearch(
      baseCtx({
        query: '   ',
        songs: [{ id: '1', title: 'Amazing Grace', tags: [] } as SongWithTags]
      })
    )
    expect(results).toEqual([])
  })

  it('matches songs by title and tags', async () => {
    const songs = [
      {
        id: 's1',
        title: 'Amazing Grace',
        artist: 'Newton',
        lyrics: 'how sweet the sound',
        tags: [{ id: 't1', name: 'Hymn' }]
      },
      {
        id: 's2',
        title: 'Build My Life',
        artist: 'Housefires',
        lyrics: '',
        tags: []
      }
    ] as SongWithTags[]

    const results = await runGlobalSearch(baseCtx({ query: 'grace', songs }))
    expect(results.some((r) => r.type === 'song' && r.songId === 's1')).toBe(true)
    expect(results.some((r) => r.songId === 's2')).toBe(false)
  })

  it('matches agenda and agenda slides', async () => {
    const results = await runGlobalSearch(
      baseCtx({
        query: 'worship',
        agendaItems: [{ id: 'a1', title: 'Opening Worship', type: 'song' }],
        agendaSlides: {
          a1: [{ id: 'sl1', text: 'We worship You Lord' }]
        }
      })
    )
    expect(results.some((r) => r.type === 'agenda')).toBe(true)
    expect(results.some((r) => r.type === 'agendaSlide' && r.slideId === 'sl1')).toBe(true)
  })

  it('matches slide decks by title', async () => {
    const decks = [{ id: 'd1', title: 'Easter Sermon', content: '[]' }] as SlideInfo[]
    const results = await runGlobalSearch(baseCtx({ query: 'easter', slideDecks: decks }))
    expect(results).toHaveLength(1)
    expect(results[0].type).toBe('slideDeck')
    expect(results[0].slideDeckId).toBe('d1')
  })

  it('includes filtered recents', async () => {
    const recentSongs = [{ id: 'rs1', title: 'Recent Anthem', tags: [] }] as SongWithTags[]
    const recentScriptures = [
      {
        id: 'rf1',
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verseStart: 16,
        verseEnd: 16,
        createdAt: new Date()
      }
    ] as FavoriteScriptureInfo[]
    const recentMedia = [
      {
        id: 'rm1',
        title: 'Loop Background',
        filePath: 'C:/media/loop.mp4',
        mediaType: 'video',
        folderId: null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ] as MediaInfo[]

    const results = await runGlobalSearch(
      baseCtx({
        query: 'loop',
        recentSongs,
        recentScriptures,
        recentMedia
      })
    )
    expect(results.some((r) => r.type === 'recent' && r.recentKind === 'media')).toBe(true)
  })

  it('fans out to bible and media fetchers and caps per source', async () => {
    const searchBible = jest.fn().mockResolvedValue([
      {
        id: 'v1',
        translationId: 'kjv',
        bookNumber: 43,
        bookName: 'John',
        bookAbbreviation: 'Jhn',
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world'
      }
    ])
    const searchMedia = jest.fn().mockResolvedValue([
      {
        id: 'm1',
        title: 'Loved Ones Video',
        filePath: 'C:/a.mp4',
        mediaType: 'video',
        folderId: null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ])

    const results = await runGlobalSearch(baseCtx({ query: 'loved', perSourceLimit: 5 }), {
      searchBible,
      searchMedia
    })

    expect(searchBible).toHaveBeenCalledWith('loved', 5)
    expect(searchMedia).toHaveBeenCalledWith('loved', 5)
    expect(results.some((r) => r.type === 'scripture')).toBe(true)
    expect(results.some((r) => r.type === 'media' && r.mediaPath?.includes('a.mp4'))).toBe(true)
  })

  it('ranks title prefix matches above body matches', async () => {
    const songs = [
      {
        id: 'body',
        title: 'Other Song',
        lyrics: 'grace appears in the body',
        tags: []
      },
      {
        id: 'title',
        title: 'Grace Overflowing',
        lyrics: '',
        tags: []
      }
    ] as SongWithTags[]

    const results = await runGlobalSearch(baseCtx({ query: 'grace', songs }))
    const songResults = results.filter((r) => r.type === 'song')
    expect(songResults[0].songId).toBe('title')
  })
})
