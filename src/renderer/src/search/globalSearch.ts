import type { MediaInfo, SlideInfo, SongWithTags } from '../../../shared/types'

export type GlobalSearchResultType =
  | 'song'
  | 'media'
  | 'slideDeck'
  | 'agenda'
  | 'agendaSlide'
  | 'recent'
  | 'action'

export type RecentKind = 'song' | 'media'

export type SearchTypeFilter = 'song' | 'media' | 'slide' | 'agenda' | 'action' | 'all'

export interface GlobalSearchResult {
  id: string
  type: GlobalSearchResultType
  title: string
  subtitle: string
  score: number
  /** When type is recent, which open path to use */
  recentKind?: RecentKind
  /** Stable action id when type is action (VRS-060 will execute these) */
  actionId?: string
  songId?: string
  mediaId?: string
  mediaPath?: string
  media?: MediaInfo
  song?: SongWithTags
  slideDeckId?: string
  itemId?: string
  slideId?: string
  slideIndex?: number
}

/** Optional usage signals — VRS-061 will populate; 059 applies boosts when present */
export interface SearchUsageSignals {
  /** Entity keys e.g. `song:id`, `media:id`, `deck:id` */
  recentIds?: ReadonlySet<string>
  favoriteIds?: ReadonlySet<string>
  /** Higher = more frequent */
  usageCounts?: ReadonlyMap<string, number>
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
  recentMedia: MediaInfo[]
  usage?: SearchUsageSignals
  perSourceLimit?: number
}

export interface GlobalSearchFetchers {
  searchMedia?: (query: string, limit: number) => Promise<MediaInfo[]>
  /** FTS-backed song search — preferred over scanning ctx.songs lyrics. */
  searchSongs?: (query: string, limit: number) => Promise<SongWithTags[]>
}

const PREFIX_MAP: Record<string, SearchTypeFilter> = {
  song: 'song',
  songs: 'song',
  media: 'media',
  slide: 'slide',
  slides: 'slide',
  deck: 'slide',
  agenda: 'agenda',
  action: 'action',
  actions: 'action'
}

export interface ParsedSearchQuery {
  filter: SearchTypeFilter
  text: string
}

/** Parse `song:grace` / `media: loop` style prefixes. Unknown prefixes leave text unchanged. */
export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const trimmed = raw.trim()
  const match = /^([a-z]+)\s*:\s*(.*)$/i.exec(trimmed)
  if (!match) return { filter: 'all', text: trimmed }
  const key = match[1].toLowerCase()
  const filter = PREFIX_MAP[key]
  if (!filter) return { filter: 'all', text: trimmed }
  return { filter, text: match[2].trim() }
}

function scoreMatch(query: string, ...fields: (string | null | undefined)[]): number {
  const q = query.toLowerCase()
  if (!q) return 0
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

/** Apply recent / favorite / frequency boosts (exact > recent > favorite > frequency > body). */
export function applyUsageBoost(
  baseScore: number,
  entityKey: string,
  usage?: SearchUsageSignals
): number {
  if (baseScore <= 0 || !usage) return baseScore
  let score = baseScore
  if (usage.recentIds?.has(entityKey)) score += 15
  if (usage.favoriteIds?.has(entityKey)) score += 12
  const count = usage.usageCounts?.get(entityKey) ?? 0
  if (count > 0) score += Math.min(10, Math.floor(Math.log2(count + 1) * 3))
  return score
}

function truncate(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1)}…`
}

function allows(filter: SearchTypeFilter, type: GlobalSearchResultType): boolean {
  if (filter === 'all') return type !== 'action' // actions only when action: or explicit registry later
  if (filter === 'song') return type === 'song' || type === 'recent'
  if (filter === 'media') return type === 'media' || type === 'recent'
  if (filter === 'slide') return type === 'slideDeck'
  if (filter === 'agenda') return type === 'agenda' || type === 'agendaSlide'
  if (filter === 'action') return type === 'action'
  return true
}

/**
 * Built-in action stubs for `action:` queries. VRS-060 wires execution;
 * 059 only surfaces matching action titles so the result model is ready.
 */
const BUILTIN_ACTIONS: { id: string; title: string; subtitle: string }[] = [
  { id: 'themes', title: 'Open Theme & Style Editor', subtitle: 'Output themes and lower thirds' },
  { id: 'scripture-format', title: 'Bible text style', subtitle: 'Scripture formatting' },
  { id: 'editor-viewer', title: 'Content editor', subtitle: 'Open the editor and viewer' },
  { id: 'live-transcript', title: 'Live transcript', subtitle: 'Show the transcript panel' },
  { id: 'new-song', title: 'New Song', subtitle: 'Create a song' },
  { id: 'new-slide-deck', title: 'New Slide Deck', subtitle: 'Create a presentation' },
  { id: 'preview', title: 'Preview selection', subtitle: 'Action · Enter' },
  { id: 'go-live', title: 'Go Live', subtitle: 'Action · Shift+Enter' },
  { id: 'add-to-flow', title: 'Add to Agenda', subtitle: 'Action · Ctrl+Enter' },
  { id: 'edit', title: 'Edit', subtitle: 'Action · Alt+Enter' }
]

/**
 * Fan-out search across library sources. Sync sources run immediately;
 * media uses an optional async fetcher. Scripture is excluded (own search bar).
 */
export async function runGlobalSearch(
  ctx: GlobalSearchContext,
  fetchers: GlobalSearchFetchers = {}
): Promise<GlobalSearchResult[]> {
  const { filter, text: query } = parseSearchQuery(ctx.query)
  if (!query && filter !== 'action') return []

  const limit = ctx.perSourceLimit ?? 5
  const results: GlobalSearchResult[] = []
  const usage = ctx.usage

  const pushIfAllowed = (result: GlobalSearchResult): void => {
    if (!allows(filter, result.type)) return
    if (filter === 'song' && result.type === 'recent' && result.recentKind !== 'song') return
    if (filter === 'media' && result.type === 'recent' && result.recentKind !== 'media') return
    results.push(result)
  }

  if (filter === 'all' && query.length >= 2) {
    for (const action of BUILTIN_ACTIONS.filter(
      (a) =>
        (a.id.startsWith('new-') ||
          ['themes', 'scripture-format', 'editor-viewer', 'live-transcript'].includes(a.id)) &&
        (a.title.toLowerCase().includes(query.toLowerCase()) ||
          a.subtitle.toLowerCase().includes(query.toLowerCase()))
    ))
      results.push({
        ...action,
        id: 'action-' + action.id,
        actionId: action.id,
        type: 'action',
        score: 120
      })
  }
  // Actions (prefix `action:` or empty text with action filter)
  if (filter === 'action' || filter === 'all') {
    // Only list actions when filter is action: (all leaves them out to avoid noise)
    if (filter === 'action') {
      const q = query.toLowerCase()
      for (const action of BUILTIN_ACTIONS) {
        const score = q ? scoreMatch(q, action.title, action.id) : 60
        if (score <= 0) continue
        pushIfAllowed({
          id: `action-${action.id}`,
          type: 'action',
          title: action.title,
          subtitle: action.subtitle,
          score,
          actionId: action.id
        })
      }
    }
  }

  if (filter === 'action') {
    results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    return results.slice(0, limit)
  }

  const asyncJobs: Promise<void>[] = []

  // Songs — prefer FTS IPC; fall back to title/artist/tags only (never lyrics in-memory)
  if (fetchers.searchSongs && (filter === 'all' || filter === 'song')) {
    asyncJobs.push(
      fetchers.searchSongs(query, limit).then((items) => {
        for (const song of items.slice(0, limit)) {
          const base = scoreMatch(query, song.title, song.artist, ...song.tags.map((t) => t.name))
          // FTS already matched (incl. lyrics); give a floor score if title/artist miss
          const floored = base > 0 ? base : 45
          const score = applyUsageBoost(floored, `song:${song.id}`, usage)
          pushIfAllowed({
            id: `song-${song.id}`,
            type: 'song',
            title: song.title,
            subtitle: song.artist ? `Song · ${song.artist}` : 'Song',
            score,
            song: song,
            songId: song.id
          })
        }
      })
    )
  } else if (allows(filter, 'song')) {
    for (const song of ctx.songs) {
      const base = scoreMatch(query, song.title, song.artist, ...song.tags.map((t) => t.name))
      if (base <= 0) continue
      const score = applyUsageBoost(base, `song:${song.id}`, usage)
      pushIfAllowed({
        id: `song-${song.id}`,
        type: 'song',
        title: song.title,
        subtitle: song.artist ? `Song · ${song.artist}` : 'Song',
        score,
        song: song,
        songId: song.id
      })
    }
  }

  // Slide decks
  if (allows(filter, 'slideDeck'))
    for (const deck of ctx.slideDecks) {
      const base = scoreMatch(query, deck.title, deck.content)
      if (base <= 0) continue
      const score = applyUsageBoost(base, `deck:${deck.id}`, usage)
      pushIfAllowed({
        id: `deck-${deck.id}`,
        type: 'slideDeck',
        title: deck.title,
        subtitle: 'Slide deck',
        score,
        slideDeckId: deck.id
      })
    }

  if (allows(filter, 'agenda')) {
    // Visit each item and its slides once. Orphaned slides cannot be cued.
    for (const item of ctx.agendaItems) {
      const base = scoreMatch(query, item.title)
      if (base > 0)
        pushIfAllowed({
          id: 'agenda-' + item.id,
          type: 'agenda',
          title: item.title,
          subtitle: 'Agenda · ' + item.type,
          score: base,
          itemId: item.id
        })
      const slides = ctx.agendaSlides[item.id]
      if (!Array.isArray(slides)) continue
      slides.forEach((slide, index) => {
        const score = scoreMatch(query, slide.text)
        if (score <= 0) return
        pushIfAllowed({
          id: 'agenda-slide-' + item.id + '-' + slide.id,
          type: 'agendaSlide',
          title: item.title,
          subtitle: 'Slide ' + (index + 1) + ' · ' + truncate(slide.text),
          score: score - 5,
          itemId: item.id,
          slideId: slide.id,
          slideIndex: index
        })
      })
    }
  }

  // Recents (filter by query) — songs + media only
  if (allows(filter, 'song'))
    for (const song of ctx.recentSongs) {
      const base = scoreMatch(query, song.title, song.artist)
      if (base <= 0) continue
      pushIfAllowed({
        id: `recent-song-${song.id}`,
        type: 'recent',
        title: song.title,
        subtitle: 'Recent · Song',
        score: applyUsageBoost(base - 2, `song:${song.id}`, usage),
        recentKind: 'song',
        song: song,
        songId: song.id
      })
    }

  if (allows(filter, 'media'))
    for (const mediaItem of ctx.recentMedia) {
      const base = scoreMatch(query, mediaItem.title, mediaItem.filePath)
      if (base <= 0) continue
      pushIfAllowed({
        id: `recent-media-${mediaItem.id}`,
        type: 'recent',
        title: mediaItem.title,
        subtitle: `Recent · ${mediaItem.mediaType}`,
        score: applyUsageBoost(base - 2, `media:${mediaItem.id}`, usage),
        recentKind: 'media',
        media: mediaItem,
        mediaId: mediaItem.id,
        mediaPath: mediaItem.filePath
      })
    }

  // Async: full media library
  if (fetchers.searchMedia && (filter === 'all' || filter === 'media')) {
    asyncJobs.push(
      fetchers.searchMedia(query, limit).then((items) => {
        for (const m of items.slice(0, limit)) {
          const base = scoreMatch(query, m.title, m.filePath)
          if (base <= 0) continue
          if (results.some((r) => r.mediaId === m.id)) continue
          const score = applyUsageBoost(base, `media:${m.id}`, usage)
          pushIfAllowed({
            id: `media-${m.id}`,
            type: 'media',
            title: m.title,
            subtitle: `Media · ${m.mediaType}`,
            score,
            media: m,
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
  const songHits = new Set(results.filter((r) => r.type === 'song').map((r) => r.songId))
  for (const r of results) {
    if (r.recentKind === 'song' && r.songId && songHits.has(r.songId)) continue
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

/** Build usage signals from current library state (VRS-061). */
export function buildUsageSignals(input: {
  songs?: SongWithTags[]
  recentSongs?: SongWithTags[]
  mostUsedSongs?: SongWithTags[]
  recentMedia?: MediaInfo[]
  mostUsedMedia?: MediaInfo[]
  favoriteMediaIds?: string[]
}): SearchUsageSignals {
  const recentIds = new Set<string>()
  for (const s of input.recentSongs || []) recentIds.add(`song:${s.id}`)
  for (const m of input.recentMedia || []) recentIds.add(`media:${m.id}`)

  const favoriteIds = new Set<string>()
  for (const s of input.songs || []) {
    if (s.isFavorite) favoriteIds.add(`song:${s.id}`)
  }
  for (const id of input.favoriteMediaIds || []) favoriteIds.add(`media:${id}`)

  // mostUsed* lists are ordered by frequency desc; synthesize relative counts
  const usageCounts = new Map<string, number>()
  const mostUsedSongs = input.mostUsedSongs || []
  mostUsedSongs.forEach((s, index) => {
    usageCounts.set(`song:${s.id}`, mostUsedSongs.length - index)
  })
  const mostUsedMedia = input.mostUsedMedia || []
  mostUsedMedia.forEach((m, index) => {
    usageCounts.set(`media:${m.id}`, mostUsedMedia.length - index)
  })

  return { recentIds, favoriteIds, usageCounts }
}

/** @deprecated Prefer buildUsageSignals — kept for call sites that only have recents */
export function usageFromRecents(
  recentSongs: SongWithTags[],
  recentMedia: MediaInfo[]
): SearchUsageSignals {
  return buildUsageSignals({ recentSongs, recentMedia })
}

/** Label for result type pills */
export function globalSearchTypeLabel(type: GlobalSearchResultType): string {
  switch (type) {
    case 'song':
      return 'Song'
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
    case 'action':
      return 'Action'
    default:
      return 'Result'
  }
}
