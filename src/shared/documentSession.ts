/**
 * Document workspace session identity and lifecycle (VRS-198).
 */

import type { DocumentKind } from './documentKinds'
import { isDocumentKind } from './documentKinds'

export type DocumentSessionId = string

export type DocumentLifecycleState = 'loading' | 'ready' | 'error' | 'closing'

export type DocumentCloseDecision = 'saved' | 'discarded' | 'cancelled'

export type DocumentCommand = 'save' | 'close' | 'close-others' | 'close-all' | 'undo' | 'redo'

/** Saved resource identity or unsaved draft token — never embed editor payloads. */
export interface DocumentResourceRef {
  kind: DocumentKind
  /** Persisted library/plan resource id when saved. */
  resourceId?: string
  /** Stable token for unsaved drafts (distinct from session id). */
  unsavedToken?: string
}

export interface DocumentCommandState {
  canSave: boolean
  canUndo: boolean
  canRedo: boolean
}

export interface DocumentSessionRecord {
  id: DocumentSessionId
  kind: DocumentKind
  title: string
  resourceRef: DocumentResourceRef
  lifecycle: DocumentLifecycleState
  isDirty: boolean
  isActive: boolean
  commands: DocumentCommandState
  /** Dockview panel id (`doc-{sessionId}`). */
  dockviewPanelId: string
  lastFocusedAt: number
  errorMessage?: string
}

export function documentPanelIdForSession(sessionId: DocumentSessionId): string {
  return `doc-${sessionId}`
}

export function parseDocumentPanelId(panelId: string): DocumentSessionId | null {
  if (!panelId.startsWith('doc-')) return null
  const sessionId = panelId.slice(4)
  return sessionId.length > 0 ? sessionId : null
}

export function isDocumentPanelId(panelId: string): boolean {
  return parseDocumentPanelId(panelId) !== null
}

export function resourceRefsEqual(a: DocumentResourceRef, b: DocumentResourceRef): boolean {
  if (a.kind !== b.kind) return false
  if (a.resourceId && b.resourceId) return a.resourceId === b.resourceId
  if (a.unsavedToken && b.unsavedToken) return a.unsavedToken === b.unsavedToken
  return false
}

export function normalizeDocumentResourceRef(input: unknown): DocumentResourceRef | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<DocumentResourceRef>
  if (!isDocumentKind(raw.kind)) return null
  if (raw.resourceId != null && typeof raw.resourceId !== 'string') return null
  if (raw.unsavedToken != null && typeof raw.unsavedToken !== 'string') return null
  if (!raw.resourceId && !raw.unsavedToken) return null
  return {
    kind: raw.kind,
    ...(raw.resourceId ? { resourceId: raw.resourceId } : {}),
    ...(raw.unsavedToken ? { unsavedToken: raw.unsavedToken } : {})
  }
}

let sessionCounter = 0

export function createDocumentSessionId(nowMs: number = Date.now()): DocumentSessionId {
  sessionCounter += 1
  return `sess-${nowMs}-${sessionCounter}`
}

export function createUnsavedResourceToken(nowMs: number = Date.now()): string {
  sessionCounter += 1
  return `unsaved-${nowMs}-${sessionCounter}`
}
