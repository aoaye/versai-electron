/**
 * Ordered reconciliation of document sessions with layout restore (VRS-201).
 */

import type { DocumentSessionId } from '../../../shared/documentSession'
import type {
  DocumentRecoveryEntry,
  DocumentSessionRecoverySnapshot
} from '../../../shared/documentSessionRecovery'
import type { WorkspaceLayoutSnapshot } from '../../../shared/workspaceLayoutSnapshot'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { hydrateSongRecoveryDraft } from '../documents/songDocumentAdapter'
import { hydrateSlideDeckRecoveryDraft } from '../documents/slideDeckDocumentAdapter'
import { revealDocumentPanel, focusDocumentPanel } from './documentPanelDock'

export interface ReconcileDocumentWorkspaceResult {
  restoredSessionIds: DocumentSessionId[]
  placeholderSessionIds: DocumentSessionId[]
  skippedBindings: number
}

function hydrateRecoveryDraft(entry: DocumentRecoveryEntry): void {
  if (!entry.isDirty || !entry.draft?.payload) return
  const hydrated =
    entry.kind === 'song'
      ? hydrateSongRecoveryDraft(entry.sessionId, entry.draft.payload)
      : hydrateSlideDeckRecoveryDraft(
          entry.sessionId,
          entry.draft.payload,
          entry.title,
          entry.resourceId
        )
  if (hydrated) {
    useDocumentWorkspaceStore.getState().setSessionDirty(entry.sessionId, true)
  }
}

export async function reconcileDocumentWorkspace(input: {
  layoutSnapshot?: WorkspaceLayoutSnapshot | null
  recoverySnapshot?: DocumentSessionRecoverySnapshot | null
  activeDocumentSessionId?: DocumentSessionId | null
}): Promise<ReconcileDocumentWorkspaceResult> {
  const store = useDocumentWorkspaceStore.getState()
  const restoredSessionIds: DocumentSessionId[] = []
  const placeholderSessionIds: DocumentSessionId[] = []
  let skippedBindings = 0

  const descriptors = input.layoutSnapshot?.documentSessions?.descriptors ?? []
  const recoveryBySession = new Map(
    (input.recoverySnapshot?.sessions ?? []).map((entry) => [entry.sessionId, entry])
  )

  for (const descriptor of descriptors) {
    const recovery = recoveryBySession.get(descriptor.sessionId)
    const sessionId = await store.openDocument({
      kind: descriptor.kind,
      resourceId: descriptor.resourceRef.resourceId,
      unsavedToken: descriptor.resourceRef.unsavedToken,
      titleHint: descriptor.title,
      sessionId: descriptor.sessionId
    })
    if (recovery) {
      hydrateRecoveryDraft(recovery)
    }
    restoredSessionIds.push(sessionId)
    const session = useDocumentWorkspaceStore.getState().sessions[sessionId]
    if (session?.lifecycle === 'error') {
      placeholderSessionIds.push(sessionId)
    } else {
      revealDocumentPanel(sessionId, descriptor.kind, session?.title ?? descriptor.title)
    }
  }

  for (const entry of input.recoverySnapshot?.sessions ?? []) {
    if (restoredSessionIds.includes(entry.sessionId)) continue
    if (!entry.isDirty) continue
    const sessionId = await store.openDocument({
      kind: entry.kind,
      resourceId: entry.resourceId,
      unsavedToken: entry.unsavedToken,
      titleHint: entry.title,
      sessionId: entry.sessionId
    })
    hydrateRecoveryDraft(entry)
    restoredSessionIds.push(sessionId)
    revealDocumentPanel(sessionId, entry.kind, entry.title)
  }

  if (input.layoutSnapshot?.documentBindings) {
    for (const binding of input.layoutSnapshot.documentBindings) {
      if (!restoredSessionIds.includes(binding.sessionId)) {
        skippedBindings += 1
      }
    }
  }

  const activeId = input.activeDocumentSessionId
  if (activeId && useDocumentWorkspaceStore.getState().sessions[activeId]) {
    focusDocumentPanel(activeId)
    store.focusSession(activeId)
  }

  return { restoredSessionIds, placeholderSessionIds, skippedBindings }
}

export async function closeAllDirtyDocumentSessions(): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const dirtySessions = Object.values(store.sessions).filter((s) => s.isDirty)
  for (const session of dirtySessions) {
    const decision = await store.requestClose(session.id)
    if (decision === 'cancelled') return false
    store.finalizeClose(session.id, decision)
  }
  const remainingDirty = Object.values(useDocumentWorkspaceStore.getState().sessions).filter(
    (s) => s.isDirty
  )
  return remainingDirty.length === 0
}
