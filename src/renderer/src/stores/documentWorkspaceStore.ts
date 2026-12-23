/**
 * Multi-document workspace store (VRS-198).
 */

import { forgetDraft } from '../documents/useRecoveryDraft'
import { create } from 'zustand'
import type { DocumentKind } from '../../../shared/documentKinds'
import { getDocumentPanelDefinition } from '../../../shared/documentPanels'
import type {
  DocumentCloseDecision,
  DocumentResourceRef,
  DocumentSessionId,
  DocumentSessionRecord
} from '../../../shared/documentSession'
import {
  createDocumentSessionId,
  createUnsavedResourceToken,
  documentPanelIdForSession,
  resourceRefsEqual
} from '../../../shared/documentSession'
import type {
  DocumentSessionSnapshot,
  RestorableDocumentDescriptor
} from '../../../shared/documentSessionSnapshot'
import {
  createEmptyDocumentSessionSnapshot,
  normalizeDocumentSessionSnapshot
} from '../../../shared/documentSessionSnapshot'
import { getDocumentAdapter } from '../documents/registry'

export interface OpenDocumentInput {
  kind: DocumentKind
  resourceId?: string
  /** Explicit unsaved draft token when restoring a session without a saved resource. */
  unsavedToken?: string
  titleHint?: string
  /** Stable session id when restoring from layout/recovery snapshots. */
  sessionId?: DocumentSessionId
}

export interface DocumentWorkspaceState {
  sessions: Record<DocumentSessionId, DocumentSessionRecord>
  activeSessionId: DocumentSessionId | null
  sessionSnapshot: DocumentSessionSnapshot

  openDocument: (input: OpenDocumentInput) => Promise<DocumentSessionId>
  focusSession: (sessionId: DocumentSessionId) => void
  activateSession: (sessionId: DocumentSessionId) => void
  setSessionDirty: (sessionId: DocumentSessionId, dirty: boolean) => void
  refreshSessionCommands: (sessionId: DocumentSessionId) => void
  requestClose: (sessionId: DocumentSessionId) => Promise<DocumentCloseDecision>
  finalizeClose: (sessionId: DocumentSessionId, decision: DocumentCloseDecision) => void
  removeSession: (sessionId: DocumentSessionId) => void
  getActiveSession: () => DocumentSessionRecord | null
  findSessionByResource: (resourceRef: DocumentResourceRef) => DocumentSessionId | null
  buildSessionSnapshot: () => DocumentSessionSnapshot
  hydrateSessionSnapshot: (input: unknown) => void
  createPlaceholderSession: (descriptor: RestorableDocumentDescriptor) => DocumentSessionId
  adoptSessionResource: (
    sessionId: DocumentSessionId,
    resourceRef: DocumentResourceRef,
    title?: string
  ) => void
  updateSessionTitle: (sessionId: DocumentSessionId, title: string) => void
  resetDocumentWorkspace: () => void
}

function defaultCommands(): DocumentSessionRecord['commands'] {
  return { canSave: false, canUndo: false, canRedo: false }
}

function buildResourceRef(input: OpenDocumentInput): DocumentResourceRef {
  if (input.resourceId) return { kind: input.kind, resourceId: input.resourceId }
  return { kind: input.kind, unsavedToken: input.unsavedToken ?? createUnsavedResourceToken() }
}

function makeRecord(
  sessionId: DocumentSessionId,
  kind: DocumentKind,
  resourceRef: DocumentResourceRef,
  title: string,
  lifecycle: DocumentSessionRecord['lifecycle'],
  isActive: boolean,
  nowMs: number,
  extra?: Partial<DocumentSessionRecord>
): DocumentSessionRecord {
  const adapter = getDocumentAdapter(kind)
  let commands = defaultCommands()
  try {
    commands = adapter.getCommandState(sessionId)
  } catch {
    commands = defaultCommands()
  }
  return {
    id: sessionId,
    kind,
    title,
    resourceRef,
    lifecycle,
    isDirty: false,
    isActive,
    commands,
    dockviewPanelId: documentPanelIdForSession(sessionId),
    lastFocusedAt: nowMs,
    ...extra
  }
}

function markActiveSessions(
  sessions: Record<DocumentSessionId, DocumentSessionRecord>,
  activeId: DocumentSessionId | null
): Record<DocumentSessionId, DocumentSessionRecord> {
  const out: Record<DocumentSessionId, DocumentSessionRecord> = {}
  for (const [id, session] of Object.entries(sessions)) {
    out[id] = { ...session, isActive: id === activeId }
  }
  return out
}

export const useDocumentWorkspaceStore = create<DocumentWorkspaceState>((set, get) => ({
  sessions: {},
  activeSessionId: null,
  sessionSnapshot: createEmptyDocumentSessionSnapshot(),

  openDocument: async (input) => {
    const resourceRef = buildResourceRef(input)
    if (input.sessionId && get().sessions[input.sessionId]) {
      get().focusSession(input.sessionId)
      return input.sessionId
    }
    const existingId = input.sessionId ? null : get().findSessionByResource(resourceRef)
    if (existingId) {
      get().focusSession(existingId)
      return existingId
    }

    const sessionId = input.sessionId ?? createDocumentSessionId()
    const adapter = getDocumentAdapter(input.kind)
    const nowMs = Date.now()
    const loading = makeRecord(
      sessionId,
      input.kind,
      resourceRef,
      input.titleHint ?? adapter.defaultUnsavedTitle(),
      'loading',
      true,
      nowMs
    )

    set((state) => ({
      sessions: markActiveSessions({ ...state.sessions, [sessionId]: loading }, sessionId),
      activeSessionId: sessionId
    }))

    try {
      const loaded = await adapter.load(sessionId, resourceRef)
      set((state) => {
        const current = state.sessions[sessionId]
        if (!current) return state
        const ready = makeRecord(
          sessionId,
          input.kind,
          resourceRef,
          loaded.title,
          loaded.errorMessage ? 'error' : 'ready',
          true,
          nowMs,
          {
            isDirty: adapter.isDirty(sessionId),
            commands: adapter.getCommandState(sessionId),
            errorMessage: loaded.errorMessage
          }
        )
        return {
          sessions: markActiveSessions({ ...state.sessions, [sessionId]: ready }, sessionId),
          activeSessionId: sessionId,
          sessionSnapshot: get().buildSessionSnapshot()
        }
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load document'
      set((state) => {
        const current = state.sessions[sessionId]
        if (!current) return state
        return {
          sessions: {
            ...state.sessions,
            [sessionId]: {
              ...current,
              lifecycle: 'error',
              errorMessage: message
            }
          }
        }
      })
    }

    return sessionId
  },

  focusSession: (sessionId) => {
    const session = get().sessions[sessionId]
    if (!session) return
    const nowMs = Date.now()
    set((state) => ({
      activeSessionId: sessionId,
      sessions: markActiveSessions(
        {
          ...state.sessions,
          [sessionId]: { ...session, lastFocusedAt: nowMs }
        },
        sessionId
      )
    }))
  },

  activateSession: (sessionId) => {
    get().focusSession(sessionId)
  },

  setSessionDirty: (sessionId, dirty) => {
    const session = get().sessions[sessionId]
    if (!session) return
    const adapter = getDocumentAdapter(session.kind)
    adapter.setDirty(sessionId, dirty)
    set((state) => {
      const current = state.sessions[sessionId]
      if (!current) return state
      return {
        sessions: {
          ...state.sessions,
          [sessionId]: {
            ...current,
            isDirty: dirty,
            commands: adapter.getCommandState(sessionId)
          }
        },
        sessionSnapshot: get().buildSessionSnapshot()
      }
    })
  },

  refreshSessionCommands: (sessionId) => {
    const session = get().sessions[sessionId]
    if (!session || session.lifecycle === 'error') return
    const adapter = getDocumentAdapter(session.kind)
    try {
      set((state) => ({
        sessions: {
          ...state.sessions,
          [sessionId]: {
            ...session,
            commands: adapter.getCommandState(sessionId),
            isDirty: adapter.isDirty(sessionId)
          }
        }
      }))
    } catch {
      // Adapter has no backing state yet (e.g. load still pending).
    }
  },

  requestClose: async (sessionId) => {
    const session = get().sessions[sessionId]
    if (!session) return 'discarded'
    if (session.lifecycle === 'error') return 'discarded'

    const adapter = getDocumentAdapter(session.kind)
    set((state) => {
      const current = state.sessions[sessionId]
      if (!current) return state
      return {
        sessions: {
          ...state.sessions,
          [sessionId]: { ...current, lifecycle: 'closing' }
        }
      }
    })

    let decision: DocumentCloseDecision
    try {
      decision = await adapter.resolveClose(sessionId, session.isDirty)
    } catch {
      set((state) => {
        const current = state.sessions[sessionId]
        if (!current) return state
        return {
          sessions: {
            ...state.sessions,
            [sessionId]: { ...current, lifecycle: 'ready' }
          }
        }
      })
      return 'cancelled'
    }

    if (decision === 'saved' && get().sessions[sessionId]?.isDirty) {
      const ok = await adapter.save(sessionId)
      if (!ok) {
        set((state) => {
          const current = state.sessions[sessionId]
          if (!current) return state
          return {
            sessions: {
              ...state.sessions,
              [sessionId]: { ...current, lifecycle: 'ready' }
            }
          }
        })
        return 'cancelled'
      }
    }
    if (decision === 'cancelled') {
      set((state) => {
        const current = state.sessions[sessionId]
        if (!current) return state
        return {
          sessions: {
            ...state.sessions,
            [sessionId]: { ...current, lifecycle: 'ready' }
          }
        }
      })
    }
    return decision
  },

  finalizeClose: (sessionId, decision) => {
    if (decision === 'cancelled') return
    get().removeSession(sessionId)
  },

  removeSession: (sessionId) => {
    const session = get().sessions[sessionId]
    if (!session) return
    const adapter = getDocumentAdapter(session.kind)
    try {
      forgetDraft(sessionId)
      adapter.dispose(sessionId)
    } catch {
      // Placeholder/error sessions may never have loaded adapter state.
    }
    set((state) => {
      const next = { ...state.sessions }
      delete next[sessionId]
      const remainingIds = Object.keys(next)
      const nextActive =
        state.activeSessionId === sessionId
          ? (remainingIds.sort(
              (a, b) => (next[b]?.lastFocusedAt ?? 0) - (next[a]?.lastFocusedAt ?? 0)
            )[0] ?? null)
          : state.activeSessionId
      return {
        sessions: markActiveSessions(next, nextActive),
        activeSessionId: nextActive,
        sessionSnapshot: get().buildSessionSnapshot()
      }
    })
  },

  getActiveSession: () => {
    const id = get().activeSessionId
    return id ? (get().sessions[id] ?? null) : null
  },

  findSessionByResource: (resourceRef) => {
    for (const session of Object.values(get().sessions)) {
      if (resourceRefsEqual(session.resourceRef, resourceRef)) return session.id
    }
    return null
  },

  buildSessionSnapshot: () => {
    const descriptors: RestorableDocumentDescriptor[] = Object.values(get().sessions)
      .filter((s) => s.lifecycle !== 'closing')
      .map((s) => ({
        schemaVersion: 1 as const,
        sessionId: s.id,
        kind: s.kind,
        title: s.title,
        resourceRef: { ...s.resourceRef },
        updatedAt: s.lastFocusedAt
      }))
    return { schemaVersion: 1, descriptors }
  },

  hydrateSessionSnapshot: (input) => {
    const normalized = normalizeDocumentSessionSnapshot(input)
    if (!normalized) return
    set({ sessionSnapshot: normalized })
  },

  createPlaceholderSession: (descriptor) => {
    const existing = get().sessions[descriptor.sessionId]
    if (existing) return descriptor.sessionId
    const nowMs = Date.now()
    const panelDef = getDocumentPanelDefinition(descriptor.kind)
    const record = makeRecord(
      descriptor.sessionId,
      descriptor.kind,
      descriptor.resourceRef,
      descriptor.title || panelDef.defaultTitle,
      'error',
      false,
      nowMs,
      { errorMessage: 'Document is unavailable or was moved.' }
    )
    set((state) => ({
      sessions: { ...state.sessions, [descriptor.sessionId]: record }
    }))
    return descriptor.sessionId
  },

  adoptSessionResource: (sessionId, resourceRef, title) => {
    set((state) => {
      const session = state.sessions[sessionId]
      if (!session) return state
      return {
        sessions: {
          ...state.sessions,
          [sessionId]: {
            ...session,
            resourceRef,
            ...(title ? { title } : {})
          }
        },
        sessionSnapshot: get().buildSessionSnapshot()
      }
    })
  },

  updateSessionTitle: (sessionId, title) => {
    set((state) => {
      const session = state.sessions[sessionId]
      if (!session) return state
      return {
        sessions: {
          ...state.sessions,
          [sessionId]: { ...session, title }
        },
        sessionSnapshot: get().buildSessionSnapshot()
      }
    })
  },

  resetDocumentWorkspace: () => {
    for (const session of Object.values(get().sessions)) {
      forgetDraft(session.id)
      getDocumentAdapter(session.kind).dispose(session.id)
    }
    set({
      sessions: {},
      activeSessionId: null,
      sessionSnapshot: createEmptyDocumentSessionSnapshot()
    })
  }
}))
