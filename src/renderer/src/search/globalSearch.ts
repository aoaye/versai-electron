import type {
  FavoriteScriptureInfo,
  MediaInfo,
  ScriptureVerseInfo,
  SlideInfo,
  SongWithTags
} from '../../../shared/types'

export type GlobalSearchResultType =
  | 'song'
  | 'scripture'
  | 'media'
  | 'slideDeck'
  | 'agenda'
  | 'agendaSlide'
  | 'recent'

export type RecentKind = 'song' | 'scripture' | 'media'

export interface GlobalSearchResult {
  id: string
  type: GlobalSearchResultType
  title: string
  subtitle: string
  score: number
  /** When type is recent, which open path to use */
  recentKind?: RecentKind
  songId?: string
  mediaId?: string
  mediaPath?: string
  slideDeckId?: string
  itemId?: string
  slideId?: string
  slideIndex?: number
  scripture?: {
    bookNumber: number
    bookName: string
    chapter: number
    verse: number
    translationId: string
    text: string
  }
}

export interface AgendaItemRef {
  id: string
  title: string
  type: string
}

export interface AgendaSlideRef {
  id: string
  text: string
}

export interface GlobalSearchContext {
  query: string
  songs: SongWithTags[]
  slideDecks: SlideInfo[]
  agendaItems: AgendaItemRef[]
  agendaSlides: Record<string, AgendaSlideRef[]>
  recentSongs: SongWithTags[]
  recentScriptures: FavoriteScriptureInfo[]
  recentMedia: MediaInfo[]
  perSourceLimit?: number
}

export interface GlobalSearchFetchers {
  searchBible?: (query: string, limit: number) => Promise<ScriptureVerseInfo[]>
  searchMedia?: (query: string, limit: number) => Promise<MediaInfo[]>
}

function scoreMatch(query: string, ...fields: (string | null | undefined)[]): number {
  const q = query.toLowerCase()
  let best = 0
  for (const field of fields) {
    if (!field) continue
    const value = field.toLowerCase()
    if (value === q) best = Math.max(best, 100)
    else if (value.startsWith(q)) best = Math.max(best, 80)
    else if (value.includes(q)) best = Math.max(best, 50)
  }
  return best
}

function truncate(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1)}…`
}

/**
 * Fan-out search across library sources. Sync sources run immediately;
 * bible/media use optional async fetchers.
 */
export async function runGlobalSearch(
  ctx: GlobalSearchContext,
  fetchers: GlobalSearchFetchers = {}
): Promise<GlobalSearchResult[]> {
  const query = ctx.query.trim()
  if (!query) return []

  const limit = ctx.perSourceLimit ?? 5
  const results: GlobalSearchResult[] = []

  // Songs
  for (const song of ctx.songs) {
    const score = scoreMatch(
      query,
      song.title,
      song.artist,
      song.lyrics,
      ...song.tags.map((t) => t.name)
    )
    if (score <= 0) continue
    results.push({
      id: `song-${song.id}`,
      type: 'song',
      title: song.title,
      subtitle: song.artist ? `Song · ${song.artist}` : 'Song',
      score,
      songId: song.id
    })
  }

  // Slide decks
  for (const deck of ctx.slideDecks) {
    const score = scoreMatch(query, deck.title, deck.content)
    if (score <= 0) continue
    results.push({
      id: `deck-${deck.id}`,
      type: 'slideDeck',
      title: deck.title,
      subtitle: 'Slide deck',
      score,
      slideDeckId: deck.id
    })
  }

  // Agenda items
  for (const item of ctx.agendaItems) {
    const score = scoreMatch(query, item.title)
    if (score <= 0) continue
    results.push({
      id: `agenda-${item.id}`,
      type: 'agenda',
      title: item.title,
      subtitle: `Agenda · ${item.type}`,
      score,
      itemId: item.id
    })
  }

  // Agenda slide text
  for (const [itemId, slides] of Object.entries(ctx.agendaSlides)) {
    const item = ctx.agendaItems.find((i) => i.id === itemId)
    const itemTitle = item?.title || 'Agenda item'
    slides.forEach((slide, index) => {
      const score = scoreMatch(query, slide.text)
      if (score <= 0) return
      results.push({
        id: `agenda-slide-${itemId}-${slide.id}`,
        type: 'agendaSlide',
        title: itemTitle,
        subtitle: `Slide ${index + 1} · ${truncate(slide.text)}`,
        score: score - 5,
        itemId,
        slideId: slide.id,
        slideIndex: index
      })
    })
  }

  // Recents (filter by query)
  for (const song of ctx.recentSongs) {
    const score = scoreMatch(query, song.title, song.artist)
    if (score <= 0) continue
    results.push({
      id: `recent-song-${song.id}`,
      type: 'recent',
      title: song.title,
      subtitle: 'Recent · Song',
      score: score - 2,
      recentKind: 'song',
      songId: song.id
    })
  }

  for (const ref of ctx.recentScriptures) {
    const label = `${ref.bookName} ${ref.chapter}:${ref.verseStart}${
      ref.verseEnd && ref.verseEnd !== ref.verseStart ? `-${ref.verseEnd}` : ''
    }`
    const score = scoreMatch(query, label, ref.bookName)
    if (score <= 0) continue
    results.push({
      id: `recent-scripture-${ref.id}`,
      type: 'recent',
      title: label,
      subtitle: 'Recent · Scripture',
      score: score - 2,
      recentKind: 'scripture',
      scripture: {
        bookNumber: ref.bookNumber,
        bookName: ref.bookName,
        chapter: ref.chapter,
        verse: ref.verseStart,
        translationId: '',
        text: label
      }
    })
  }

  for (const mediaItem of ctx.recentMedia) {
    const score = scoreMatch(query, mediaItem.title, mediaItem.filePath)
    if (score <= 0) continue
    results.push({
      id: `recent-media-${mediaItem.id}`,
      type: 'recent',
      title: mediaItem.title,
      subtitle: `Recent · ${mediaItem.mediaType}`,
      score: score - 2,
      recentKind: 'media',
      mediaId: mediaItem.id,
      mediaPath: mediaItem.filePath
    })
  }

  // Async: bible + full media library
  const asyncJobs: Promise<void>[] = []

  if (fetchers.searchBible) {
    asyncJobs.push(
      fetchers.searchBible(query, limit).then((verses) => {
        for (const v of verses.slice(0, limit)) {
          const score = scoreMatch(query, v.text, v.bookName)
          if (score <= 0) continue
          results.push({
            id: `scripture-${v.id}`,
            type: 'scripture',
            title: `${v.bookName} ${v.chapter}:${v.verse}`,
            subtitle: truncate(v.text),
            score,
            scripture: {
              bookNumber: v.bookNumber,
              bookName: v.bookName,
              chapter: v.chapter,
              verse: v.verse,
              translationId: v.translationId,
              text: v.text
            }
          })
        }
      })
    )
  }

  if (fetchers.searchMedia) {
    asyncJobs.push(
      fetchers.searchMedia(query, limit).then((items) => {
        for (const m of items.slice(0, limit)) {
          const score = scoreMatch(query, m.title, m.filePath)
          if (score <= 0) continue
          // Skip duplicates already added via recents
          if (results.some((r) => r.mediaId === m.id)) continue
          results.push({
            id: `media-${m.id}`,
            type: 'media',
            title: m.title,
            subtitle: `Media · ${m.mediaType}`,
            score,
            mediaId: m.id,
            mediaPath: m.filePath
          })
        }
      })
    )
  }

  await Promise.all(asyncJobs)

  // Per-type cap then global sort
  const byType = new Map<GlobalSearchResultType, GlobalSearchResult[]>()
  for (const r of results) {
    const list = byType.get(r.type) || []
    list.push(r)
    byType.set(r.type, list)
  }

  const capped: GlobalSearchResult[] = []
  for (const [, list] of byType) {
    list.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    capped.push(...list.slice(0, limit))
  }

  capped.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  return capped.slice(0, limit * 5)
}

/** Label for result type pills */
export function globalSearchTypeLabel(type: GlobalSearchResultType): string {
  switch (type) {
    case 'song':
      return 'Song'
    case 'scripture':
      return 'Scripture'
    case 'media':
      return 'Media'
    case 'slideDeck':
      return 'Slides'
    case 'agenda':
      return 'Agenda'
    case 'agendaSlide':
      return 'Agenda slide'
    case 'recent':
      return 'Recent'
    default:
      return 'Result'
  }
}
