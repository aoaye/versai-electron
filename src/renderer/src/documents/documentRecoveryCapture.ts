/**
 * Capture bounded document recovery snapshots (VRS-201).
 */

import {
  boundDocumentRecoverySnapshot,
  DOCUMENT_RECOVERY_MAX_SESSIONS,
  createEmptyDocumentRecoverySnapshot,
  type DocumentRecoveryEntry,
  type DocumentSessionRecoverySnapshot
} from '../../../shared/documentSessionRecovery'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { readDraft } from './useRecoveryDraft'

export function buildDocumentRecoverySnapshot(): DocumentSessionRecoverySnapshot {
  const store = useDocumentWorkspaceStore.getState()
  const entries: DocumentRecoveryEntry[] = []

  const ordered = Object.values(store.sessions).sort(
    (a, b) => Number(b.isDirty) - Number(a.isDirty)
  )
  for (const session of ordered) {
    if (entries.length >= DOCUMENT_RECOVERY_MAX_SESSIONS) break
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
