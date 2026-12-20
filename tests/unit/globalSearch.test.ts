import {
  runGlobalSearch,
  parseSearchQuery,
  applyUsageBoost,
  usageFromRecents,
  buildUsageSignals,
  GlobalSearchContext
} from '../../src/renderer/src/search/globalSearch'
import type { SongWithTags, SlideInfo, MediaInfo } from '../../src/shared/types'

function baseCtx(overrides: Partial<GlobalSearchContext> = {}): GlobalSearchContext {
  return {
    query: '',
    songs: [],
    slideDecks: [],
    agendaItems: [],
    agendaSlides: {},
    recentSongs: [],
    recentMedia: [],
    perSourceLimit: 5,
    ...overrides
  }
}

describe('parseSearchQuery', () => {
  it('parses known prefixes', () => {
    expect(parseSearchQuery('song:grace')).toEqual({ filter: 'song', text: 'grace' })
    expect(parseSearchQuery('media: loop')).toEqual({ filter: 'media', text: 'loop' })
    expect(parseSearchQuery('slide:easter')).toEqual({ filter: 'slide', text: 'easter' })
    expect(parseSearchQuery('agenda:worship')).toEqual({ filter: 'agenda', text: 'worship' })
    expect(parseSearchQuery('action:')).toEqual({ filter: 'action', text: '' })
  })

  it('leaves unknown prefixes as plain text', () => {
    expect(parseSearchQuery('foo:bar')).toEqual({ filter: 'all', text: 'foo:bar' })
  })
})

describe('applyUsageBoost', () => {
  it('boosts recent and favorite entity keys', () => {
    const usage = {
      recentIds: new Set(['song:1']),
      favoriteIds: new Set(['song:1']),
      usageCounts: new Map([['song:1', 8]])
    }
    expect(applyUsageBoost(50, 'song:1', usage)).toBeGreaterThan(50)
    expect(applyUsageBoost(50, 'song:2', usage)).toBe(50)
  })
})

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

  it('uses searchSongs fetcher instead of scanning lyrics in memory', async () => {
    const songs = [
      {
        id: 's1',
        title: 'Quiet Song',
        artist: null,
        lyrics: null,
        tags: []
      }
    ] as SongWithTags[]

    const searchSongs = jest.fn().mockResolvedValue([
      {
        id: 's9',
        title: 'Lyric Hit',
        artist: 'A',
        lyrics: null,
        tags: []
      }
    ])

    // Without FTS fetcher, lyric-only query would miss (no title match)
    const without = await runGlobalSearch(baseCtx({ query: 'sweet', songs }))
    expect(without.some((r) => r.type === 'song')).toBe(false)

    const withFts = await runGlobalSearch(baseCtx({ query: 'sweet', songs }), { searchSongs })
    expect(searchSongs).toHaveBeenCalled()
    expect(withFts.some((r) => r.songId === 's9')).toBe(true)
  })

  it('respects song: prefix and excludes media', async () => {
    const songs = [{ id: 's1', title: 'Grace Song', tags: [] }] as SongWithTags[]
    const searchMedia = jest.fn().mockResolvedValue([
      {
        id: 'm1',
        title: 'Grace Video',
        filePath: 'C:/a.mp4',
        mediaType: 'video',
        folderId: null,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ])

    const results = await runGlobalSearch(baseCtx({ query: 'song:grace', songs }), {
      searchMedia
    })

    expect(searchMedia).not.toHaveBeenCalled()
    expect(
      results.every((r) => r.type === 'song' || (r.type === 'recent' && r.recentKind === 'song'))
    ).toBe(true)
    expect(results.some((r) => r.type === 'media')).toBe(false)
  })

  it.each(['New Song', 'New Slide Deck'])('finds %s without a prefix', async (query) => {
    expect((await runGlobalSearch(baseCtx({ query })))[0]).toMatchObject({
      title: query,
      type: 'action'
    })
  })
  it('lists action stubs for action: prefix', async () => {
    const results = await runGlobalSearch(baseCtx({ query: 'action:live' }))
    expect(results.some((r) => r.type === 'action' && r.actionId === 'go-live')).toBe(true)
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

  it('includes filtered recents for songs and media only', async () => {
    const recentSongs = [{ id: 'rs1', title: 'Recent Anthem', tags: [] }] as SongWithTags[]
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
        recentMedia
      })
    )
    expect(results.some((r) => r.type === 'recent' && r.recentKind === 'media')).toBe(true)
  })

  it('does not include scripture results and fans out to media only', async () => {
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
      searchMedia
    })

    expect(searchMedia).toHaveBeenCalledWith('loved', 5)
    expect(results.map((r) => r.type)).not.toContain('scripture')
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

  it('boosts songs present in usage recentIds', async () => {
    const songs = [
      { id: 'cold', title: 'Good News', lyrics: '', tags: [] },
      { id: 'hot', title: 'Goodness of God', lyrics: '', tags: [] }
    ] as SongWithTags[]

    const results = await runGlobalSearch(
      baseCtx({
        query: 'good',
        songs,
        usage: { recentIds: new Set(['song:hot']) }
      })
    )
    const songResults = results.filter((r) => r.type === 'song')
    expect(songResults[0].songId).toBe('hot')
  })

  it('usageFromRecents builds song and media keys', () => {
    const signals = usageFromRecents([{ id: 's1', title: 'A', tags: [] }] as SongWithTags[], [
      { id: 'm1' } as MediaInfo
    ])
    expect(signals.recentIds?.has('song:s1')).toBe(true)
    expect(signals.recentIds?.has('media:m1')).toBe(true)
  })

  it('buildUsageSignals includes song favorites and most-used ranks', () => {
    const signals = buildUsageSignals({
      songs: [
        { id: 'fav', title: 'F', isFavorite: true, tags: [] },
        { id: 'plain', title: 'P', isFavorite: false, tags: [] }
      ] as SongWithTags[],
      mostUsedSongs: [
        { id: 'hot', title: 'H', tags: [] },
        { id: 'warm', title: 'W', tags: [] }
      ] as SongWithTags[]
    })
    expect(signals.favoriteIds?.has('song:fav')).toBe(true)
    expect(signals.favoriteIds?.has('song:plain')).toBe(false)
    expect(signals.usageCounts?.get('song:hot')).toBeGreaterThan(
      signals.usageCounts?.get('song:warm') ?? 0
    )
  })

  it('buildUsageSignals includes media favorites and most-used', () => {
    const signals = buildUsageSignals({
      songs: [{ id: 'fav', title: 'F', isFavorite: true, tags: [] }] as SongWithTags[],
      mostUsedMedia: [
        { id: 'hot', title: 'H' } as MediaInfo,
        { id: 'warm', title: 'W' } as MediaInfo
      ],
      favoriteMediaIds: ['pin']
    })
    expect(signals.favoriteIds?.has('song:fav')).toBe(true)
    expect(signals.favoriteIds?.has('media:pin')).toBe(true)
    expect(signals.usageCounts?.get('media:hot')).toBeGreaterThan(
      signals.usageCounts?.get('media:warm') ?? 0
    )
  })
})

it('skips unrelated libraries and keeps one selectable result for a recent song', async () => {
  const song = { id: 's', title: 'Hymn', tags: [] } as unknown as SongWithTags
  const ctx = baseCtx({ query: 'song:hymn', recentSongs: [song], songs: [song] })
  const read = jest.fn(() => [])
  Object.defineProperty(ctx, 'slideDecks', { get: read })
  Object.defineProperty(ctx, 'agendaItems', { get: read })
  const result = await runGlobalSearch(ctx)
  expect(read).not.toHaveBeenCalled()
  expect(result.map((item) => item.songId)).toEqual(['s'])
})

it.each([
  ['theme', 'themes'],
  ['Bible text style', 'scripture-format'],
  ['Live transcript', 'live-transcript'],
  ['Content editor', 'editor-viewer']
])('finds %s without an action prefix', async (query, id) => {
  expect((await runGlobalSearch(baseCtx({ query }))).some((row) => row.actionId === id)).toBe(true)
})
