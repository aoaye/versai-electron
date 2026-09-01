/**
 * Fake song document adapter for VRS-198 contract tests.
 */

import type { DocumentSessionAdapter } from '../types'
import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentResourceRef,
  DocumentSessionId
} from '../../../../shared/documentSession'

type FakeSongState = {
  title: string
  dirty: boolean
  undoStack: number
  redoStack: number
  closeDecision?: DocumentCloseDecision
  saveShouldFail?: boolean
}

const sessions = new Map<DocumentSessionId, FakeSongState>()
const missingResourceIds = new Set<string>()

function stateFor(sessionId: DocumentSessionId): FakeSongState {
  const s = sessions.get(sessionId)
  if (!s) throw new Error(`Fake song session missing: ${sessionId}`)
  return s
}

export const fakeSongAdapter: DocumentSessionAdapter = {
  kind: 'song',

  defaultUnsavedTitle(): string {
    return 'Untitled Song'
  },

  async load(sessionId, resourceRef) {
    if (resourceRef.resourceId && missingResourceIds.has(resourceRef.resourceId)) {
      sessions.set(sessionId, { title: 'Missing Song', dirty: false, undoStack: 0, redoStack: 0 })
      return {
        title: 'Missing Song',
        errorMessage: 'This song was deleted or is unavailable.'
      }
    }
    const title = resourceRef.resourceId ? `Song ${resourceRef.resourceId}` : 'Untitled Song'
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

/** Test helper — inject deterministic close decisions. */
export function fakeSongSetCloseDecision(
  sessionId: DocumentSessionId,
  decision: DocumentCloseDecision
): void {
  stateFor(sessionId).closeDecision = decision
}

export function fakeSongResetSessions(): void {
  sessions.clear()
  missingResourceIds.clear()
}

export function fakeSongSetResourceMissing(resourceId: string): void {
  missingResourceIds.add(resourceId)
}

export function fakeSongSetSaveFails(sessionId: DocumentSessionId, fails: boolean): void {
  stateFor(sessionId).saveShouldFail = fails
}

export function fakeSongActiveSessionCount(): number {
  return sessions.size
}

export function fakeSongMarkUndoAvailable(sessionId: DocumentSessionId): void {
  stateFor(sessionId).undoStack += 1
}

export function fakeSongGetTitle(sessionId: DocumentSessionId): string {
  return stateFor(sessionId).title
}

export function fakeSongOpenResourceRef(resourceId: string): DocumentResourceRef {
  return { kind: 'song', resourceId }
}
