import type { ProjectItem, ProjectSlide, SongWithTags } from '../../../shared/types'
import type { LyricTrackingSessionSnapshot } from '../../../shared/lyricTracking/coordinator'
import { setStageChordSongStructure } from '../outputs/stageChordContextCache'

/**
 * Agenda song items use `song-${librarySongId}-${timestamp}` (see buildSongAgendaItem).
 * Blank / non-library songs do not match and cannot bind tracking.
 */
export function parseLibrarySongIdFromAgendaItemId(itemId: string): string | null {
  const match = /^song-(.+)-(\d+)$/.exec(itemId)
  return match?.[1] ?? null
}

function resolveLibrarySongId(item: ProjectItem): string | null {
  if (item.librarySongId) return item.librarySongId
  return parseLibrarySongIdFromAgendaItemId(item.id)
}

/**
 * Resolve which song version lyrics to bind for Live tracking (VRS-172).
 * pinned → songVersionId (fallback latest if missing); follow_latest → latestVersionId tip.
 */
export function resolveSongVersionForLiveBind(
  item: ProjectItem,
  song: Pick<SongWithTags, 'id' | 'lyrics' | 'latestVersionId'>
): { songId: string; lyrics: string | null; songVersionId: string | null } {
  const policy = item.songVersionPolicy ?? 'pinned'
  if (policy === 'follow_latest') {
    return {
      songId: song.id,
      lyrics: song.lyrics,
      songVersionId: song.latestVersionId ?? null
    }
  }
  // pinned: lyrics come from getById({ versionId }) which returns the version snapshot.
  return {
    songId: song.id,
    lyrics: song.lyrics,
    songVersionId: item.songVersionId ?? song.latestVersionId ?? null
  }
}

/**
 * Bind or unbind the main-process lyric coordinator after a Live transition.
 * Await this before appending factual service events so operator+slide pairs are not dropped.
 * Never throws into the UI path; Preview callers must not invoke this.
 */
export async function syncLyricTrackingForLiveItem(args: {
  runId: string
  nextItem: ProjectItem | undefined
  /** Confirmed Live slide after take — seeds manual anchor after bind. */
  initialSlideId?: string
  /** Final Live/agenda deck so tracking slide IDs match operator slides. */
  slides?: ProjectSlide[]
}): Promise<LyricTrackingSessionSnapshot | null> {
  const api = window.api?.lyricTracking
  if (!api) return null

  const next = args.nextItem
  if (!next || next.type !== 'song') {
    try {
      setStageChordSongStructure(null, null)
      const res = await api.unbindLiveSong('not_live_song')
      return res.success ? (res.data ?? null) : null
    } catch {
      return null
    }
  }

  const songId = resolveLibrarySongId(next)
  if (!songId) {
    try {
      setStageChordSongStructure(null, null)
      const res = await api.unbindLiveSong('no_library_song')
      return res.success ? (res.data ?? null) : null
    } catch {
      return null
    }
  }

  try {
    if (next.serviceLyrics !== undefined) {
      setStageChordSongStructure(null, null)
      const bound = await api.bindLiveSong({
        serviceRunId: args.runId,
        itemId: next.id,
        songId,
        title: next.title,
        lyrics: next.serviceLyrics,
        initialSlideId: args.initialSlideId,
        slides: args.slides?.map(({ id, text, sourceSlideId, pageIndex, pageCount }) => ({
          id,
          text,
          sourceSlideId,
          pageIndex,
          pageCount
        }))
      })
      return bound.success ? (bound.data ?? null) : null
    }
    const versionId =
      next.songVersionPolicy === 'follow_latest' ? undefined : (next.songVersionId ?? undefined)
    const res = await window.api.songs.getById(songId, versionId ? { versionId } : undefined)
    if (!res.success || !res.data?.lyrics) {
      setStageChordSongStructure(null, null)
      const unbound = await api.unbindLiveSong('lyrics_unavailable')
      return unbound.success ? (unbound.data ?? null) : null
    }

    const resolved = resolveSongVersionForLiveBind(next, res.data)
    if (!resolved.lyrics) {
      setStageChordSongStructure(null, null)
      const unbound = await api.unbindLiveSong('lyrics_unavailable')
      return unbound.success ? (unbound.data ?? null) : null
    }

    const slides = (args.slides ?? []).map((slide) => ({
      id: slide.id,
      text: slide.text,
      sourceSlideId: slide.sourceSlideId,
      pageIndex: slide.pageIndex,
      pageCount: slide.pageCount
    }))

    let structure: Awaited<ReturnType<typeof window.api.songs.getStructure>>['data'] = null
    try {
      const structureRes = await window.api.songs.getStructure(
        resolved.songId,
        resolved.songVersionId ? { versionId: resolved.songVersionId } : undefined
      )
      if (structureRes.success && structureRes.data) {
        structure = structureRes.data
      }
    } catch {
      structure = null
    }

    setStageChordSongStructure(structure ?? null, resolved.songId)

    const bound = await api.bindLiveSong({
      serviceRunId: args.runId,
      itemId: next.id,
      songId: resolved.songId,
      title: next.title,
      lyrics: resolved.lyrics,
      sourceRevision: resolved.songVersionId ?? undefined,
      songUpdatedAt: res.data.updatedAt,
      initialSlideId: args.initialSlideId,
      slides: slides.length > 0 ? slides : undefined,
      structure: structure ?? undefined
    })
    return bound.success ? (bound.data ?? null) : null
  } catch {
    return null
  }
}
