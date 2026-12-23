/**
 * Real slide-deck document adapter (VRS-200).
 */

import { parseNativeDeckDocument, validateNativeDeckDocument } from '../../../shared/slideDocuments'
import type { SlideInfo } from '../../../shared/types'
import type {
  DocumentCommandState,
  DocumentResourceRef,
  DocumentSessionId
} from '../../../shared/documentSession'
import type { DocumentSessionAdapter } from './types'
import {
  getSlideDeckEditorHandle,
  promptSlideDeckDocumentClose,
  registerSlideDeckEditorHandle
} from './slideDeckDocumentController'
import {
  isNativeEditableSlideDeck,
  slideDeckSessionMode,
  type SlideDeckSessionMode
} from './slideDeckDocumentUtils'

type SlideDeckSessionData = {
  recovered?: boolean
  deck: SlideInfo | null
  mode: SlideDeckSessionMode
  activeSlideId: string
  baselineUpdatedAt: number | null
  externalRevisionConflict: string | null
}

export function deckUpdatedAtMs(deck: SlideInfo): number | null {
  if (!deck.updatedAt) return null
  const ms = new Date(deck.updatedAt).getTime()
  return Number.isSafeInteger(ms) && ms >= 0 && ms % 1000 === 0 ? ms : null
}

function emptySessionData(overrides?: Partial<SlideDeckSessionData>): SlideDeckSessionData {
  return {
    deck: null,
    mode: 'native-editable',
    activeSlideId: '',
    baselineUpdatedAt: null,
    externalRevisionConflict: null,
    ...overrides
  }
}

const sessions = new Map<DocumentSessionId, SlideDeckSessionData>()

export function isRecoveredSlideDeck(sessionId: DocumentSessionId): boolean {
  return sessions.get(sessionId)?.recovered === true
}

export function getSlideDeckForSession(sessionId: DocumentSessionId): SlideInfo | null {
  return sessions.get(sessionId)?.deck ?? null
}

export function getSlideDeckSessionModeForSession(
  sessionId: DocumentSessionId
): SlideDeckSessionMode | null {
  return sessions.get(sessionId)?.mode ?? null
}

export function getSlideDeckActiveSlideId(sessionId: DocumentSessionId): string {
  return sessions.get(sessionId)?.activeSlideId ?? ''
}

export function setSlideDeckActiveSlideId(sessionId: DocumentSessionId, slideId: string): void {
  const data = sessions.get(sessionId)
  if (!data) return
  sessions.set(sessionId, { ...data, activeSlideId: slideId })
}

export function getSlideDeckBaselineUpdatedAt(sessionId: DocumentSessionId): number | null {
  return sessions.get(sessionId)?.baselineUpdatedAt ?? null
}

export function getSlideDeckConflictMessage(sessionId: DocumentSessionId): string | null {
  return sessions.get(sessionId)?.externalRevisionConflict ?? null
}

export function clearSlideDeckConflict(sessionId: DocumentSessionId): void {
  const data = sessions.get(sessionId)
  if (!data) return
  sessions.set(sessionId, { ...data, externalRevisionConflict: null })
}

export function markSlideDeckSessionConflict(sessionId: DocumentSessionId, message: string): void {
  const data = sessions.get(sessionId)
  if (!data) return
  sessions.set(sessionId, { ...data, externalRevisionConflict: message })
}

export function refreshSlideDeckSession(sessionId: DocumentSessionId, deck: SlideInfo): void {
  const data = sessions.get(sessionId)
  if (!data) return
  sessions.set(sessionId, {
    deck,
    mode: slideDeckSessionMode(deck),
    activeSlideId: data.activeSlideId,
    baselineUpdatedAt: deckUpdatedAtMs(deck),
    externalRevisionConflict: null
  })
}

export async function reloadSlideDeckDocumentSession(
  sessionId: DocumentSessionId,
  confirmDiscard: () => boolean
): Promise<boolean> {
  const data = sessions.get(sessionId)
  const deckId = data?.deck?.id
  if (!deckId || data?.recovered) return false
  try {
    const res = await window.api.slides.getById(deckId)
    if (sessions.get(sessionId) !== data) return false
    if (!res.success || res.data?.id !== deckId || deckUpdatedAtMs(res.data) === null) {
      markSlideDeckSessionConflict(sessionId, 'This slide deck was deleted or is unavailable.')
      return false
    }
    if (!confirmDiscard()) return false
    refreshSlideDeckSession(sessionId, res.data)
    return true
  } catch {
    markSlideDeckSessionConflict(sessionId, 'Could not reload the library deck. Try again.')
    return false
  }
}

export const unknownDeckRevision =
  'Original version unknown. Copy your edits before reloading the library deck.'

export function hydrateSlideDeckRecoveryDraft(
  sessionId: DocumentSessionId,
  payload: string,
  title: string
): boolean {
  try {
    const parsed = parseNativeDeckDocument(JSON.parse(payload))
    if (!parsed.ok || !validateNativeDeckDocument(parsed.value).ok) return false
    const now = new Date()
    const deck: SlideInfo = {
      id: `recovery-${sessionId}`,
      title,
      content: payload,
      createdAt: now,
      updatedAt: now
    }
    if (!isNativeEditableSlideDeck(deck)) return false
    sessions.set(sessionId, emptySessionData({ deck, recovered: true }))
    return true
  } catch {
    return false
  }
}

export function resetSlideDeckDocumentSessions(): void {
  sessions.clear()
}

export const slideDeckDocumentAdapter: DocumentSessionAdapter = {
  kind: 'slide-deck',

  defaultUnsavedTitle(): string {
    return 'Untitled Deck'
  },

  async load(sessionId, resourceRef) {
    const draft = sessions.get(sessionId)
    if (draft?.recovered && draft.deck) return { title: draft.deck.title }
    if (!resourceRef.resourceId) {
      sessions.set(sessionId, emptySessionData())
      return { title: 'Untitled Deck' }
    }

    try {
      const res = await window.api.slides.getById(resourceRef.resourceId)
      if (!res.success || !res.data) {
        sessions.set(sessionId, emptySessionData())
        return {
          title: 'Missing Deck',
          errorMessage: 'This slide deck was deleted or is unavailable.'
        }
      }
      const deck = res.data
      const mode = slideDeckSessionMode(deck)
      sessions.set(sessionId, {
        deck,
        mode,
        activeSlideId: '',
        baselineUpdatedAt: deckUpdatedAtMs(deck),
        externalRevisionConflict: null
      })
      return { title: deck.title }
    } catch {
      sessions.set(sessionId, emptySessionData())
      return {
        title: 'Missing Deck',
        errorMessage: 'Failed to load this slide deck.'
      }
    }
  },

  async save(sessionId) {
    const mode = sessions.get(sessionId)?.mode
    if (mode !== 'native-editable') return false
    const handle = getSlideDeckEditorHandle(sessionId)
    if (!handle) return false
    return handle.save()
  },

  undo(sessionId) {
    const mode = sessions.get(sessionId)?.mode
    if (mode !== 'native-editable') return false
    return getSlideDeckEditorHandle(sessionId)?.undo() ?? false
  },

  redo(sessionId) {
    const mode = sessions.get(sessionId)?.mode
    if (mode !== 'native-editable') return false
    return getSlideDeckEditorHandle(sessionId)?.redo() ?? false
  },

  getCommandState(sessionId): DocumentCommandState {
    const mode = sessions.get(sessionId)?.mode
    if (mode !== 'native-editable') {
      return { canSave: false, canUndo: false, canRedo: false }
    }
    const handle = getSlideDeckEditorHandle(sessionId)
    if (!handle) return { canSave: false, canUndo: false, canRedo: false }
    return handle.getCommandState()
  },

  isDirty(sessionId) {
    const data = sessions.get(sessionId)
    if (data?.mode !== 'native-editable') return false
    if (data.deck && data.baselineUpdatedAt === null) return true
    return getSlideDeckEditorHandle(sessionId)?.isDirty() ?? false
  },

  setDirty(sessionId, dirty) {
    void sessionId
    void dirty
  },

  async resolveClose(sessionId, isDirty) {
    const data = sessions.get(sessionId)
    const title = data?.deck?.title ?? 'Untitled Deck'
    return promptSlideDeckDocumentClose(sessionId, title, isDirty)
  },

  dispose(sessionId) {
    registerSlideDeckEditorHandle(sessionId, null)
    sessions.delete(sessionId)
  }
}

export function slideDeckSessionResourceRef(
  sessionId: DocumentSessionId
): DocumentResourceRef | null {
  const data = sessions.get(sessionId)
  if (!data?.deck || data.recovered) return null
  return { kind: 'slide-deck', resourceId: data.deck.id }
}

export function isSlideDeckSessionEditable(sessionId: DocumentSessionId): boolean {
  const deck = getSlideDeckForSession(sessionId)
  return deck ? isNativeEditableSlideDeck(deck) : false
}
