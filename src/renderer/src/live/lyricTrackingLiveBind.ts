import type { ProjectItem } from '../../../shared/types'
import type { LyricTrackingSessionSnapshot } from '../../../shared/lyricTracking/coordinator'

/**
 * Agenda song items use `song-${librarySongId}-${timestamp}` (see buildSongAgendaItem).
 * Blank / non-library songs do not match and cannot bind tracking.
 */
export function parseLibrarySongIdFromAgendaItemId(itemId: string): string | null {
  const match = /^song-(.+)-(\d+)$/.exec(itemId)
  return match?.[1] ?? null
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
}): Promise<LyricTrackingSessionSnapshot | null> {
  const api = window.api?.lyricTracking
  if (!api) return null

  const next = args.nextItem
  if (!next || next.type !== 'song') {
    try {
      const res = await api.unbindLiveSong('not_live_song')
      return res.success ? (res.data ?? null) : null
    } catch {
      return null
    }
  }

  const songId = parseLibrarySongIdFromAgendaItemId(next.id)
  if (!songId) {
    try {
      const res = await api.unbindLiveSong('no_library_song')
      return res.success ? (res.data ?? null) : null
    } catch {
      return null
    }
  }

  try {
    const res = await window.api.songs.getById(songId)
    if (!res.success || !res.data?.lyrics) {
      const unbound = await api.unbindLiveSong('lyrics_unavailable')
      return unbound.success ? (unbound.data ?? null) : null
    }
    const bound = await api.bindLiveSong({
      serviceRunId: args.runId,
      itemId: next.id,
      songId: res.data.id,
      title: next.title,
      lyrics: res.data.lyrics,
      songUpdatedAt: res.data.updatedAt,
      initialSlideId: args.initialSlideId
    })
    return bound.success ? (bound.data ?? null) : null
  } catch {
    return null
  }
}
