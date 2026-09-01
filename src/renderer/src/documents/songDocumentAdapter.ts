/**
 * Real song document adapter (VRS-199).
 */

import type { SongWithTags } from '../../../shared/types'
import type {
  DocumentCommandState,
  DocumentResourceRef,
  DocumentSessionId
} from '../../../shared/documentSession'
import type { DocumentSessionAdapter } from './types'
import {
  getSongEditorHandle,
  promptSongDocumentClose,
  registerSongEditorHandle
} from './songDocumentController'

type SongSessionData = {
  song: SongWithTags | null
  isNew: boolean
  baselineUpdatedAt: number | null
}

const sessions = new Map<DocumentSessionId, SongSessionData>()

export function getSongForSession(sessionId: DocumentSessionId): SongWithTags | null {
  return sessions.get(sessionId)?.song ?? null
}

export function isSongSessionNew(sessionId: DocumentSessionId): boolean {
  return sessions.get(sessionId)?.isNew ?? false
}

export function adoptSongSession(sessionId: DocumentSessionId, song: SongWithTags): void {
  const data = sessions.get(sessionId)
  if (!data) return
  sessions.set(sessionId, {
    song,
    isNew: false,
    baselineUpdatedAt: song.updatedAt ? new Date(song.updatedAt).getTime() : Date.now()
  })
}

export function markSongSessionConflict(sessionId: DocumentSessionId, message: string): void {
  void message
  const data = sessions.get(sessionId)
  if (!data?.song) return
  // Conflict handling surfaced via store lifecycle in SongDocumentPanel reload path.
}

export function hydrateSongRecoveryDraft(sessionId: DocumentSessionId, payload: string): boolean {
  try {
    const parsed = JSON.parse(payload) as Partial<SongWithTags>
    const now = new Date()
    const song: SongWithTags = {
      id: parsed.id ?? `recovery-${sessionId}`,
      title: parsed.title ?? 'Untitled Song',
      artist: parsed.artist ?? null,
      composer: parsed.composer ?? null,
      lyrics: parsed.lyrics ?? null,
      verseArrangement: parsed.verseArrangement ?? null,
      isFavorite: parsed.isFavorite ?? false,
      tags: parsed.tags ?? [],
      createdAt: parsed.createdAt ? new Date(parsed.createdAt) : now,
      updatedAt: parsed.updatedAt ? new Date(parsed.updatedAt) : now
    }
    sessions.set(sessionId, {
      song,
      isNew: !parsed.id,
      baselineUpdatedAt: song.updatedAt ? new Date(song.updatedAt).getTime() : Date.now()
    })
    return true
  } catch {
    return false
  }
}

export function resetSongDocumentSessions(): void {
  sessions.clear()
}

export const songDocumentAdapter: DocumentSessionAdapter = {
  kind: 'song',

  defaultUnsavedTitle(): string {
    return 'Untitled Song'
  },

  async load(sessionId, resourceRef) {
    if (resourceRef.resourceId) {
      try {
        const res = await window.api.songs.getById(resourceRef.resourceId)
        if (!res.success || !res.data) {
          sessions.set(sessionId, { song: null, isNew: false, baselineUpdatedAt: null })
          return {
            title: 'Missing Song',
            errorMessage: 'This song was deleted or is unavailable.'
          }
        }
        const song = res.data
        sessions.set(sessionId, {
          song,
          isNew: false,
          baselineUpdatedAt: song.updatedAt ? new Date(song.updatedAt).getTime() : null
        })
        return { title: song.title }
      } catch {
        sessions.set(sessionId, { song: null, isNew: false, baselineUpdatedAt: null })
        return {
          title: 'Missing Song',
          errorMessage: 'Failed to load this song.'
        }
      }
    }

    sessions.set(sessionId, { song: null, isNew: true, baselineUpdatedAt: null })
    return { title: 'Untitled Song' }
  },

  async save(sessionId) {
    const handle = getSongEditorHandle(sessionId)
    if (!handle) return false
    return handle.save()
  },

  undo(sessionId) {
    const handle = getSongEditorHandle(sessionId)
    if (!handle) return false
    const ok = handle.undo()
    return ok
  },

  redo(sessionId) {
    const handle = getSongEditorHandle(sessionId)
    if (!handle) return false
    return handle.redo()
  },

  getCommandState(sessionId): DocumentCommandState {
    const handle = getSongEditorHandle(sessionId)
    if (!handle) return { canSave: false, canUndo: false, canRedo: false }
    return handle.getCommandState()
  },

  isDirty(sessionId) {
    return getSongEditorHandle(sessionId)?.isDirty() ?? false
  },

  setDirty(sessionId, dirty) {
    void sessionId
    void dirty
  },

  async resolveClose(sessionId, isDirty) {
    const data = sessions.get(sessionId)
    const title = data?.song?.title ?? 'Untitled Song'
    return promptSongDocumentClose(sessionId, title, isDirty)
  },

  dispose(sessionId) {
    registerSongEditorHandle(sessionId, null)
    sessions.delete(sessionId)
  }
}

export function songSessionResourceRef(sessionId: DocumentSessionId): DocumentResourceRef | null {
  const data = sessions.get(sessionId)
  if (!data) return null
  if (data.song) return { kind: 'song', resourceId: data.song.id }
  return { kind: 'song', unsavedToken: sessionId }
}
