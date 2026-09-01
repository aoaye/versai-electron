/**
 * Capture bounded document recovery snapshots (VRS-201).
 */

import type { DocumentSessionId } from '../../../shared/documentSession'
import {
  boundDocumentRecoverySnapshot,
  createEmptyDocumentRecoverySnapshot,
  type DocumentRecoveryDraft,
  type DocumentRecoveryEntry,
  type DocumentSessionRecoverySnapshot
} from '../../../shared/documentSessionRecovery'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { getSongForSession } from './songDocumentAdapter'
import { getSlideDeckForSession } from './slideDeckDocumentAdapter'

function exportDraftForSession(
  sessionId: DocumentSessionId,
  kind: 'song' | 'slide-deck',
  title: string
): DocumentRecoveryDraft | undefined {
  if (kind === 'song') {
    const song = getSongForSession(sessionId)
    if (!song) return { kind, title }
    return {
      kind,
      title: song.title,
      payload: JSON.stringify({
        title: song.title,
        artist: song.artist,
        composer: song.composer,
        lyrics: song.lyrics,
        verseArrangement: song.verseArrangement,
        isFavorite: song.isFavorite
      })
    }
  }
  const deck = getSlideDeckForSession(sessionId)
  if (!deck) return { kind, title }
  return {
    kind,
    title: deck.title,
    payload: deck.content ?? undefined
  }
}

export function buildDocumentRecoverySnapshot(): DocumentSessionRecoverySnapshot {
  const store = useDocumentWorkspaceStore.getState()
  const entries: DocumentRecoveryEntry[] = []

  for (const session of Object.values(store.sessions)) {
    if (session.lifecycle === 'error') continue
    const resourceId = session.resourceRef.resourceId
    const unsavedToken = session.resourceRef.unsavedToken
    entries.push({
      sessionId: session.id,
      kind: session.kind,
      title: session.title,
      resourceId,
      unsavedToken,
      isDirty: session.isDirty,
      draft: session.isDirty
        ? exportDraftForSession(session.id, session.kind, session.title)
        : undefined
    })
  }

  return boundDocumentRecoverySnapshot({
    ...createEmptyDocumentRecoverySnapshot(),
    savedAt: Date.now(),
    sessions: entries
  })
}

export function hasRecoverableDocumentSessions(
  snapshot: DocumentSessionRecoverySnapshot | null | undefined
): boolean {
  return Boolean(snapshot?.sessions.some((s) => s.isDirty))
}
