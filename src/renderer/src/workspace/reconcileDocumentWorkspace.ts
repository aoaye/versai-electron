/**
 * Ordered reconciliation of document sessions with layout restore (VRS-201).
 */

import type { DocumentSessionId } from '../../../shared/documentSession'
import type {
  DocumentRecoveryEntry,
  DocumentSessionRecoverySnapshot
} from '../../../shared/documentSessionRecovery'
import type { WorkspaceLayoutSnapshot } from '../../../shared/workspaceLayoutSnapshot'
import { seedDraft } from '../documents/useRecoveryDraft'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { hydrateSongRecoveryDraft } from '../documents/songDocumentAdapter'
import { hydrateSlideDeckRecoveryDraft } from '../documents/slideDeckDocumentAdapter'
import { revealDocumentPanel, focusDocumentPanel } from './documentPanelDock'

export interface ReconcileDocumentWorkspaceResult {
  restoredSessionIds: DocumentSessionId[]
  placeholderSessionIds: DocumentSessionId[]
  skippedBindings: number
}

async function restoreCopy(entry: DocumentRecoveryEntry): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const { sessionId, kind, draft } = entry
  if (!entry.isDirty || !draft?.payload || draft.kind !== kind || store.sessions[sessionId])
    return false
  const hydrated =
    kind === 'song'
      ? hydrateSongRecoveryDraft(sessionId, draft.payload)
      : hydrateSlideDeckRecoveryDraft(sessionId, draft.payload, draft.title)
  if (!hydrated) return false
  seedDraft(sessionId, draft)
  await store.openDocument({
    kind,
    sessionId,
    unsavedToken: 'recovered-' + sessionId,
    titleHint: draft.title
  })
  store.setSessionDirty(sessionId, true)
  return true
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
    if (recovery?.isDirty && recovery.kind === descriptor.kind && (await restoreCopy(recovery))) {
      restoredSessionIds.push(recovery.sessionId)
      revealDocumentPanel(recovery.sessionId, recovery.kind, recovery.draft!.title)
      continue
    }
    const sessionId = await store.openDocument({
      kind: descriptor.kind,
      resourceId: descriptor.resourceRef.resourceId,
      unsavedToken: descriptor.resourceRef.unsavedToken,
      titleHint: descriptor.title,
      sessionId: descriptor.sessionId
    })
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
    if (!(await restoreCopy(entry))) continue
    restoredSessionIds.push(entry.sessionId)
    revealDocumentPanel(entry.sessionId, entry.kind, entry.draft!.title)
  }

  if (input.layoutSnapshot?.documentBindings) {
    for (const binding of input.layoutSnapshot.documentBindings) {
      if (!restoredSessionIds.includes(binding.sessionId)) {
        skippedBindings += 1
      }
    }
  }

  const activeId = input.activeDocumentSessionId
  if (
    typeof activeId === 'string' &&
    Object.hasOwn(useDocumentWorkspaceStore.getState().sessions, activeId)
  ) {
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
