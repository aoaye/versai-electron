/**
 * Open/focus slide-deck document sessions (VRS-200).
 */

import type { SlideInfo } from '../../../shared/types'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { focusDocumentPanel, revealDocumentPanel } from '../workspace/documentPanelDock'
import { finalizeDocumentSessionClose } from './documentSessionLifecycle'

export async function openSlideDeckDocument(input: {
  resourceId?: string
  titleHint?: string
  deck?: SlideInfo
}): Promise<string> {
  const store = useDocumentWorkspaceStore.getState()
  const sessionId = await store.openDocument({
    kind: 'slide-deck',
    resourceId: input.resourceId,
    titleHint: input.titleHint ?? input.deck?.title
  })
  const session = useDocumentWorkspaceStore.getState().sessions[sessionId]
  if (!session) return sessionId

  if (session.lifecycle !== 'error') {
    revealDocumentPanel(sessionId, 'slide-deck', session.title)
    focusDocumentPanel(sessionId)
    store.focusSession(sessionId)
  }
  return sessionId
}

export async function openSlideDeckDocumentFromLibrary(deck: SlideInfo): Promise<string> {
  const store = useDocumentWorkspaceStore.getState()
  const existing = store.findSessionByResource({ kind: 'slide-deck', resourceId: deck.id })
  if (existing) {
    const session = store.sessions[existing]
    if (session) {
      revealDocumentPanel(existing, 'slide-deck', session.title)
      focusDocumentPanel(existing)
      store.focusSession(existing)
    }
    return existing
  }
  return openSlideDeckDocument({ resourceId: deck.id, deck })
}

export function closeSlideDeckSessionsForResource(deckId: string): void {
  const store = useDocumentWorkspaceStore.getState()
  for (const session of Object.values(store.sessions)) {
    if (session.kind === 'slide-deck' && session.resourceRef.resourceId === deckId) {
      finalizeDocumentSessionClose(session.id, 'discarded')
    }
  }
}
