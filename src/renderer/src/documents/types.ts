/**
 * Document session adapter contract (VRS-198).
 * Real Song/Slide editors implement this in VRS-199/200.
 */

import type { DocumentKind } from '../../../shared/documentKinds'
import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentResourceRef,
  DocumentSessionId
} from '../../../shared/documentSession'

export interface DocumentSessionAdapter {
  readonly kind: DocumentKind

  /** Synchronous title for new unsaved sessions before async load completes. */
  defaultUnsavedTitle(): string

  load(
    sessionId: DocumentSessionId,
    resourceRef: DocumentResourceRef
  ): Promise<{ title: string; errorMessage?: string }>

  save(sessionId: DocumentSessionId): Promise<boolean>

  undo(sessionId: DocumentSessionId): boolean

  redo(sessionId: DocumentSessionId): boolean

  getCommandState(sessionId: DocumentSessionId): DocumentCommandState

  isDirty(sessionId: DocumentSessionId): boolean

  setDirty(sessionId: DocumentSessionId, dirty: boolean): void

  resolveClose(sessionId: DocumentSessionId, isDirty: boolean): Promise<DocumentCloseDecision>

  dispose(sessionId: DocumentSessionId): void
}

export type DocumentAdapterRegistry = ReadonlyMap<DocumentKind, DocumentSessionAdapter>
