/**
 * Session-scoped slide deck save orchestration (VRS-200).
 */

import type { SlideInfo } from '../../../shared/types'
import type { DocumentSessionId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { useSlideStore } from '../stores/slideStore'
import {
  getSlideDeckBaselineUpdatedAt,
  getSlideDeckForSession,
  isRecoveredSlideDeck,
  deckUpdatedAtMs,
  unknownDeckRevision,
  markSlideDeckSessionConflict,
  refreshSlideDeckSession
} from './slideDeckDocumentAdapter'
import { updateDocumentPanelTitle } from '../workspace/documentPanelDock'
import { reconcileAgendaDeckUpdate } from '../agenda/reconcileAgendaWithLibrary'

export interface SlideDeckDocumentSaveToast {
  (message: string, variant: 'success' | 'danger'): void
}

export function syncDeckTitle(sessionId: DocumentSessionId, title: string): void {
  useDocumentWorkspaceStore.getState().updateSessionTitle(sessionId, title)
  updateDocumentPanelTitle(sessionId, title)
}

export async function persistDeck(
  deckId: string,
  baseline: number | null,
  content: string,
  toast: SlideDeckDocumentSaveToast,
  sessionId?: DocumentSessionId | null,
  title?: string
): Promise<SlideInfo | null> {
  if (baseline === null) {
    if (sessionId) markSlideDeckSessionConflict(sessionId, unknownDeckRevision)
    toast(unknownDeckRevision, 'danger')
    return null
  }
  const res = await window.api.slides.update(deckId, {
    expectedUpdatedAtMs: baseline,
    content,
    title
  })
  const saved = res.data
  if (
    !res.success ||
    !saved ||
    saved.id !== deckId ||
    (deckUpdatedAtMs(saved) ?? 0) <= baseline ||
    saved.content !== content ||
    (title !== undefined && saved.title !== title.trim())
  ) {
    const message = res.error?.message || 'Could not verify the saved slide deck.'
    if (sessionId && res.error?.code === 'DECK_CONFLICT')
      markSlideDeckSessionConflict(sessionId, message)
    toast(message, 'danger')
    return null
  }
  if (sessionId) {
    refreshSlideDeckSession(sessionId, saved)
    syncDeckTitle(sessionId, saved.title)
  }
  reconcileAgendaDeckUpdate(saved)
  await useSlideStore.getState().fetchSlides()
  return saved
}

export async function saveSlideDeckDocumentSession(
  sessionId: DocumentSessionId,
  deckId: string,
  deckTitle: string,
  deckContent: string,
  toast: SlideDeckDocumentSaveToast
): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const session = store.sessions[sessionId]
  const deck = getSlideDeckForSession(sessionId)
  if (!session || deck?.id !== deckId) return false
  try {
    if (isRecoveredSlideDeck(sessionId)) {
      // createSlideDeck generates its own ID and inserts without updating existing rows.
      const copy = await useSlideStore.getState().createSlideDeck(deckTitle, deckContent)
      if (!copy) {
        toast('Could not save a copy. Your recovered edits are still open.', 'danger')
        return false
      }
      const result = await window.api.slides.getById(copy.id)
      const saved = result.data
      if (
        !result.success ||
        !saved ||
        saved.id !== copy.id ||
        saved.title !== deckTitle ||
        saved.content !== deckContent ||
        deckUpdatedAtMs(saved) === null
      ) {
        toast('Could not verify the new copy. Check the library before retrying.', 'danger')
        return false
      }
      if (getSlideDeckForSession(sessionId) !== deck) return false
      refreshSlideDeckSession(sessionId, saved)
      store.adoptSessionResource(sessionId, { kind: 'slide-deck', resourceId: copy.id }, copy.title)
      updateDocumentPanelTitle(sessionId, copy.title)
      store.setSessionDirty(sessionId, false)
      toast(`Saved a copy of "${copy.title}"`, 'success')
      return true
    }
    const saved = await persistDeck(
      deckId,
      getSlideDeckBaselineUpdatedAt(sessionId),
      deckContent,
      toast,
      sessionId,
      deckTitle
    )
    if (!saved) return false
    store.setSessionDirty(sessionId, false)
    toast(`Saved slide deck "${saved.title}"`, 'success')
    return true
  } catch (err) {
    console.error('Failed to save slide deck:', err)
    toast('An error occurred while saving', 'danger')
    return false
  }
}
