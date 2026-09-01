/**
 * Merge document session metadata into workspace layout snapshots (VRS-201).
 */

import type { DocumentSessionLayoutBinding } from '../../../shared/documentSessionSnapshot'
import type { WorkspaceLayoutSnapshot } from '../../../shared/workspaceLayoutSnapshot'
import { documentPanelIdForSession } from '../../../shared/documentSession'
import { getDocumentPanelDefinition } from '../../../shared/documentPanels'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'

export function buildDocumentLayoutBindings(): DocumentSessionLayoutBinding[] {
  const sessions = useDocumentWorkspaceStore.getState().sessions
  const bindings: DocumentSessionLayoutBinding[] = []
  for (const session of Object.values(sessions)) {
    if (session.lifecycle === 'error') continue
    const def = getDocumentPanelDefinition(session.kind)
    bindings.push({
      sessionId: session.id,
      dockviewPanelId: documentPanelIdForSession(session.id),
      kind: session.kind,
      componentKey: def.componentKey
    })
  }
  return bindings
}

export function enrichWorkspaceLayoutSnapshot(
  snapshot: WorkspaceLayoutSnapshot
): WorkspaceLayoutSnapshot {
  const store = useDocumentWorkspaceStore.getState()
  const documentBindings = buildDocumentLayoutBindings()
  const documentSessions = store.buildSessionSnapshot()
  if (documentBindings.length === 0 && documentSessions.descriptors.length === 0) {
    return snapshot
  }
  return {
    ...snapshot,
    documentBindings,
    documentSessions
  }
}
