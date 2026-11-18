/**
 * Session-scoped song save orchestration (VRS-199).
 */

import type { SongWithTags } from '../../../shared/types'
import type { DocumentSessionId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { useSongStore } from '../stores/songStore'
import { adoptSongSession, getSongForSession, isSongSessionNew } from './songDocumentAdapter'
import { updateDocumentPanelTitle } from '../workspace/documentPanelDock'
import { reconcileAgendaSongUpdate } from '../agenda/reconcileAgendaWithLibrary'

export interface SongDocumentSaveToast {
  (message: string, variant: 'success' | 'danger'): void
}

export async function saveSongDocumentSession(
  sessionId: DocumentSessionId,
  songData: {
    title: string
    artist: string | null
    composer: string | null
    lyrics?: string | null
    verseArrangement?: string | null
    isFavorite: boolean
  },
  tags: string[],
  options: { songId: string; usedContentVersion: boolean; versionId?: string | null } | undefined,
  toast: SongDocumentSaveToast
): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const session = store.sessions[sessionId]
  if (!session) return false

  const { createSong, updateSong, fetchSongs } = useSongStore.getState()
  const existingSong = getSongForSession(sessionId)
  const wasNew = isSongSessionNew(sessionId)

  if (options?.usedContentVersion) {
    await fetchSongs()
    const saved: SongWithTags = {
      id: options.songId,
      title: songData.title,
      artist: songData.artist,
      composer: songData.composer,
      lyrics: songData.lyrics ?? null,
      verseArrangement: songData.verseArrangement ?? null,
      isFavorite: songData.isFavorite,
      createdAt: existingSong?.createdAt ?? new Date(),
      updatedAt: new Date(),
      tags: tags.map((t, idx) => ({
        id: `tag-${idx}-${Date.now()}`,
        name: t,
        createdAt: new Date()
      })),
      latestVersionId: options.versionId ?? existingSong?.latestVersionId ?? null
    }
    adoptSongSession(sessionId, saved)
    store.adoptSessionResource(sessionId, { kind: 'song', resourceId: saved.id }, saved.title)
    store.setSessionDirty(sessionId, false)
    updateDocumentPanelTitle(sessionId, saved.title)
    await reconcileAgendaSongUpdate(saved, { respectPinnedPolicy: false })
    toast(
      wasNew ? `Created song "${songData.title}"` : `Updated song "${songData.title}"`,
      'success'
    )
    return true
  }

  if (wasNew) {
    const newId = options?.songId ?? `song-${Date.now()}`
    const newSongData = {
      title: songData.title,
      artist: songData.artist,
      composer: songData.composer,
      lyrics: songData.lyrics ?? null,
      verseArrangement: songData.verseArrangement ?? null,
      isFavorite: songData.isFavorite,
      id: newId,
      createdAt: new Date(),
      updatedAt: new Date()
    }
    const success = await createSong(newSongData, tags)
    if (!success) {
      toast('Failed to create song', 'danger')
      return false
    }
    const createdSong: SongWithTags = {
      ...newSongData,
      tags: tags.map((t, idx) => ({
        id: `tag-${idx}-${Date.now()}`,
        name: t,
        createdAt: new Date()
      }))
    }
    adoptSongSession(sessionId, createdSong)
    store.adoptSessionResource(
      sessionId,
      { kind: 'song', resourceId: createdSong.id },
      createdSong.title
    )
    store.setSessionDirty(sessionId, false)
    updateDocumentPanelTitle(sessionId, createdSong.title)
    toast(`Created song "${songData.title}"`, 'success')
    return true
  }

  if (!existingSong) return false

  const metadataOnly: Partial<{
    title: string
    artist: string | null
    composer: string | null
    lyrics: string | null
    verseArrangement: string | null
    isFavorite: boolean
  }> = {
    title: songData.title,
    artist: songData.artist,
    composer: songData.composer,
    isFavorite: songData.isFavorite
  }
  if (songData.lyrics !== undefined) metadataOnly.lyrics = songData.lyrics
  if (songData.verseArrangement !== undefined) {
    metadataOnly.verseArrangement = songData.verseArrangement
  }

  const success = await updateSong(existingSong.id, metadataOnly, tags)
  if (!success) {
    toast('Failed to update song', 'danger')
    return false
  }

  const updatedSong: SongWithTags = {
    ...existingSong,
    ...songData,
    lyrics: songData.lyrics !== undefined ? songData.lyrics : existingSong.lyrics,
    verseArrangement:
      songData.verseArrangement !== undefined
        ? songData.verseArrangement
        : existingSong.verseArrangement,
    tags: tags.map((t, idx) => ({
      id: `tag-${idx}-${Date.now()}`,
      name: t,
      createdAt: new Date()
    })),
    updatedAt: new Date()
  }
  adoptSongSession(sessionId, updatedSong)
  store.updateSessionTitle(sessionId, updatedSong.title)
  store.setSessionDirty(sessionId, false)
  updateDocumentPanelTitle(sessionId, updatedSong.title)
  await reconcileAgendaSongUpdate(updatedSong, { respectPinnedPolicy: false })
  toast(`Updated song "${songData.title}"`, 'success')
  return true
}
