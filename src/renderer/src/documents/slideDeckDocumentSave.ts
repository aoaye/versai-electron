/**
 * Session-scoped slide deck save orchestration (VRS-200).
 */

import type { SlideInfo } from '../../../shared/types'
import type { DocumentSessionId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { useSlideStore } from '../stores/slideStore'
import {
  getSlideDeckBaselineUpdatedAt,
  markSlideDeckSessionConflict,
  refreshSlideDeckSession
} from './slideDeckDocumentAdapter'
import { updateDocumentPanelTitle } from '../workspace/documentPanelDock'
import { reconcileAgendaDeckUpdate } from '../agenda/reconcileAgendaWithLibrary'

export interface SlideDeckDocumentSaveToast {
  (message: string, variant: 'success' | 'danger'): void
}

function deckUpdatedAtMs(deck: SlideInfo): number {
  return deck.updatedAt ? new Date(deck.updatedAt).getTime() : Date.now()
}

export async function saveSlideDeckDocumentSession(
  sessionId: DocumentSessionId,
  deckId: string,
  deckTitle: string,
  deckContent: string,
  existingDeck: SlideInfo | null,
  toast: SlideDeckDocumentSaveToast
): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const session = store.sessions[sessionId]
  if (!session) return false

  const baseline = getSlideDeckBaselineUpdatedAt(sessionId)
  if (baseline !== null) {
    try {
      const current = await window.api.slides.getById(deckId)
      if (current.success && current.data) {
        const remoteUpdatedAt = deckUpdatedAtMs(current.data)
        if (remoteUpdatedAt !== baseline) {
          const message =
            'This deck was changed elsewhere. Reload the latest version before saving again.'
          markSlideDeckSessionConflict(sessionId, message)
          toast(message, 'danger')
          return false
        }
      }
    } catch {
      toast('Failed to verify the latest deck revision.', 'danger')
      return false
    }
  }

  try {
    const res = await window.api.slides.update(deckId, {
      title: deckTitle,
      content: deckContent
    })
    if (!res.success) {
      toast(res.error?.message || 'Failed to save slide deck', 'danger')
      return false
    }

    toast(`Saved slide deck "${deckTitle}"`, 'success')
    await useSlideStore.getState().fetchSlides()

    const updatedDeck: SlideInfo = {
      ...(existingDeck ?? { id: deckId, createdAt: new Date(), category: 'General' }),
      id: deckId,
      title: deckTitle,
      content: deckContent,
      updatedAt: new Date()
    }
    refreshSlideDeckSession(sessionId, updatedDeck)
    store.updateSessionTitle(sessionId, deckTitle)
    store.setSessionDirty(sessionId, false)
    updateDocumentPanelTitle(sessionId, deckTitle)
    reconcileAgendaDeckUpdate(updatedDeck)
    return true
  } catch (err) {
    console.error('Failed to save slide deck:', err)
    toast('An error occurred while saving', 'danger')
    return false
  }
}
