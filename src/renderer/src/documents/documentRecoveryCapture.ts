/**
 * Capture bounded document recovery snapshots (VRS-201).
 */

import {
  boundDocumentRecoverySnapshot,
  createEmptyDocumentRecoverySnapshot,
  type DocumentRecoveryEntry,
  type DocumentSessionRecoverySnapshot
} from '../../../shared/documentSessionRecovery'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { readDraft } from './useRecoveryDraft'

export function buildDocumentRecoverySnapshot(): DocumentSessionRecoverySnapshot {
  const store = useDocumentWorkspaceStore.getState()
  const entries: DocumentRecoveryEntry[] = []

  for (const session of Object.values(store.sessions)) {
    if (session.lifecycle === 'error') continue
    const resourceId = session.resourceRef.resourceId
    const unsavedToken = session.resourceRef.unsavedToken
    entries.push({
      sessionId: session.id,
      kind: session.kind,
      title: session.title,
      resourceId,
      unsavedToken,
      isDirty: session.isDirty,
      draft: session.isDirty ? readDraft(session.id) : undefined
    })
  }

  return boundDocumentRecoverySnapshot({
    ...createEmptyDocumentRecoverySnapshot(),
    savedAt: Date.now(),
    sessions: entries
  })
}

export function hasRecoverableDocumentSessions(
  snapshot: DocumentSessionRecoverySnapshot | null | undefined
): boolean {
  return Boolean(snapshot?.sessions.some((s) => s.isDirty))
}
