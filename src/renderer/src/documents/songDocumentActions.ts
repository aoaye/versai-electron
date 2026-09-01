/**
 * Open/focus song document sessions (VRS-199).
 */

import type { SongWithTags } from '../../../shared/types'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { focusDocumentPanel, revealDocumentPanel } from '../workspace/documentPanelDock'

export async function openSongDocument(input: {
  resourceId?: string
  unsavedToken?: string
  titleHint?: string
  song?: SongWithTags
}): Promise<string> {
  const store = useDocumentWorkspaceStore.getState()
  const sessionId = await store.openDocument({
    kind: 'song',
    resourceId: input.resourceId,
    unsavedToken: input.unsavedToken,
    titleHint: input.titleHint ?? input.song?.title
  })
  const session = useDocumentWorkspaceStore.getState().sessions[sessionId]
  if (!session) return sessionId

  if (session.lifecycle !== 'error') {
    revealDocumentPanel(sessionId, 'song', session.title)
    focusDocumentPanel(sessionId)
    store.focusSession(sessionId)
  }
  return sessionId
}

export async function openSongDocumentFromLibrary(song: SongWithTags): Promise<string> {
  const store = useDocumentWorkspaceStore.getState()
  const existing = store.findSessionByResource({ kind: 'song', resourceId: song.id })
  if (existing) {
    const session = store.sessions[existing]
    if (session) {
      revealDocumentPanel(existing, 'song', session.title)
      focusDocumentPanel(existing)
      store.focusSession(existing)
    }
    return existing
  }
  return openSongDocument({ resourceId: song.id, song })
}

export function openNewSongDocument(): Promise<string> {
  return openSongDocument({ titleHint: 'Untitled Song' })
}
