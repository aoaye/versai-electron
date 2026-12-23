import type { ProjectItem, ProjectSlide, SongWithTags } from '../../../shared/types'
import type { LyricTrackingSessionSnapshot } from '../../../shared/lyricTracking/coordinator'
import { setStageChordSongStructure } from '../outputs/stageChordContextCache'

import { parseLibrarySongIdFromAgendaItemId } from '../../../shared/songIdentity'
export { parseLibrarySongIdFromAgendaItemId }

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
  current?: () => boolean
}): Promise<LyricTrackingSessionSnapshot | null> {
  const api = window.api?.lyricTracking
  const current = args.current ?? (() => true)
  if (!api || !current()) return null
  const unbind = async (reason: string): Promise<LyricTrackingSessionSnapshot | null> => {
    if (!current()) return null
    setStageChordSongStructure(null, null)
    try {
      const res = await api.unbindLiveSong(reason)
      return res.success ? (res.data ?? null) : null
    } catch {
      return null
    }
  }
  const next = args.nextItem
  if (next?.type !== 'song') return unbind('not_live_song')
  const songId = next.librarySongId ?? parseLibrarySongIdFromAgendaItemId(next.id)
  const slides = args.slides?.map(({ id, text, sourceSlideId, pageIndex, pageCount }) => ({
    id,
    text,
    sourceSlideId,
    pageIndex,
    pageCount
  }))
  const base = {
    serviceRunId: args.runId,
    itemId: next.id,
    songId: songId ?? next.id,
    title: next.title,
    initialSlideId: args.initialSlideId,
    slides: slides?.length ? slides : undefined
  }
  try {
    if (next.serviceLyrics !== undefined || !songId) {
      const lyrics = next.serviceLyrics ?? slides?.map((s) => s.text).join('\n\n')
      if (!lyrics?.trim()) return unbind('lyrics_unavailable')
      setStageChordSongStructure(null, null)
      const result = await api.bindLiveSong({ ...base, lyrics })
      return result.success ? (result.data ?? null) : unbind('bind_failed')
    }
    const versionId = next.songVersionPolicy === 'follow_latest' ? undefined : next.songVersionId
    const res = await window.api.songs.getById(songId, versionId ? { versionId } : undefined)
    if (!current()) return null
    if (!res.success || !res.data?.lyrics?.trim()) return unbind('lyrics_unavailable')
    const resolved = resolveSongVersionForLiveBind(next, res.data)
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

    if (!current()) return null
    const bound = await api.bindLiveSong({
      ...base,
      lyrics: res.data.lyrics,
      sourceRevision: resolved.songVersionId ?? undefined,
      songUpdatedAt: res.data.updatedAt,
      structure: structure ?? undefined
    })
    if (!current()) return null
    if (!bound.success) return unbind('bind_failed')
    setStageChordSongStructure(structure ?? null, resolved.songId)
    return bound.data ?? null
  } catch {
    return unbind('lyrics_unavailable')
  }
}
