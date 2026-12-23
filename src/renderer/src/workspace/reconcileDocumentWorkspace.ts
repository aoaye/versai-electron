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
  failedDrafts: string[]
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
  if (useDocumentWorkspaceStore.getState().sessions[sessionId]?.lifecycle !== 'ready') {
    store.removeSession(sessionId)
    return false
  }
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
  const failedDrafts: string[] = []
  const visited = new Set<DocumentSessionId>()
  async function recover(entry: DocumentRecoveryEntry, compatible = true): Promise<void> {
    if (visited.has(entry.sessionId)) return
    visited.add(entry.sessionId)
    const title =
      entry.draft?.title.trim() ||
      entry.title.trim() ||
      (entry.kind === 'song' ? 'Untitled song' : 'Untitled deck')
    if (!compatible || !(await restoreCopy(entry))) {
      failedDrafts.push(title.slice(0, 80))
      return
    }
    restoredSessionIds.push(entry.sessionId)
    revealDocumentPanel(entry.sessionId, entry.kind, title)
  }

  const descriptors = input.layoutSnapshot?.documentSessions?.descriptors ?? []
  const recoveryBySession = new Map(
    (input.recoverySnapshot?.sessions ?? []).map((entry) => [entry.sessionId, entry])
  )

  for (const descriptor of descriptors) {
    const recovery = recoveryBySession.get(descriptor.sessionId)
    if (recovery?.isDirty) {
      // A library original is not the interrupted draft, even when it still exists.
      await recover(recovery, recovery.kind === descriptor.kind)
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
    if (entry.isDirty) await recover(entry)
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

  return { restoredSessionIds, placeholderSessionIds, skippedBindings, failedDrafts }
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
