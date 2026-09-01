/**
 * Fake slide-deck document adapter for VRS-198 contract tests.
 */

import type { DocumentSessionAdapter } from '../types'
import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentResourceRef,
  DocumentSessionId
} from '../../../../shared/documentSession'

type FakeDeckState = {
  title: string
  dirty: boolean
  undoStack: number
  redoStack: number
  closeDecision?: DocumentCloseDecision
  saveShouldFail?: boolean
}

const sessions = new Map<DocumentSessionId, FakeDeckState>()
const missingResourceIds = new Set<string>()

function stateFor(sessionId: DocumentSessionId): FakeDeckState {
  const s = sessions.get(sessionId)
  if (!s) throw new Error(`Fake slide-deck session missing: ${sessionId}`)
  return s
}

export const fakeSlideDeckAdapter: DocumentSessionAdapter = {
  kind: 'slide-deck',

  defaultUnsavedTitle(): string {
    return 'Untitled Deck'
  },

  async load(sessionId, resourceRef) {
    if (resourceRef.resourceId && missingResourceIds.has(resourceRef.resourceId)) {
      sessions.set(sessionId, { title: 'Missing Deck', dirty: false, undoStack: 0, redoStack: 0 })
      return {
        title: 'Missing Deck',
        errorMessage: 'This slide deck was deleted or is unavailable.'
      }
    }
    const title = resourceRef.resourceId ? `Deck ${resourceRef.resourceId}` : 'Untitled Deck'
    sessions.set(sessionId, { title, dirty: false, undoStack: 0, redoStack: 0 })
    return { title }
  },

  async save(sessionId) {
    const s = stateFor(sessionId)
    if (s.saveShouldFail) return false
    s.dirty = false
    return true
  },

  undo(sessionId) {
    const s = stateFor(sessionId)
    if (s.undoStack <= 0) return false
    s.undoStack -= 1
    s.redoStack += 1
    return true
  },

  redo(sessionId) {
    const s = stateFor(sessionId)
    if (s.redoStack <= 0) return false
    s.redoStack -= 1
    s.undoStack += 1
    return true
  },

  getCommandState(sessionId): DocumentCommandState {
    const s = stateFor(sessionId)
    return {
      canSave: s.dirty,
      canUndo: s.undoStack > 0,
      canRedo: s.redoStack > 0
    }
  },

  isDirty(sessionId) {
    return stateFor(sessionId).dirty
  },

  setDirty(sessionId, dirty) {
    stateFor(sessionId).dirty = dirty
  },

  async resolveClose(sessionId, isDirty) {
    const override = stateFor(sessionId).closeDecision
    if (override) return override
    if (!isDirty) return 'discarded'
    return 'cancelled'
  },

  dispose(sessionId) {
    sessions.delete(sessionId)
  }
}

export function fakeSlideDeckResetSessions(): void {
  sessions.clear()
  missingResourceIds.clear()
}

export function fakeSlideDeckSetResourceMissing(resourceId: string): void {
  missingResourceIds.add(resourceId)
}

export function fakeSlideDeckSetSaveFails(sessionId: DocumentSessionId, fails: boolean): void {
  stateFor(sessionId).saveShouldFail = fails
}

export function fakeSlideDeckSetCloseDecision(
  sessionId: DocumentSessionId,
  decision: DocumentCloseDecision
): void {
  stateFor(sessionId).closeDecision = decision
}

export function fakeSlideDeckActiveSessionCount(): number {
  return sessions.size
}

export function fakeSlideDeckOpenResourceRef(resourceId: string): DocumentResourceRef {
  return { kind: 'slide-deck', resourceId }
}
