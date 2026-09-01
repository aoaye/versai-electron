/**
 * Coordinated document session close + Dockview panel removal (VRS-199).
 */

import type { DocumentCloseDecision, DocumentSessionId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { closeDocumentPanel } from '../workspace/documentPanelDock'

export function finalizeDocumentSessionClose(
  sessionId: DocumentSessionId,
  decision: DocumentCloseDecision
): void {
  const store = useDocumentWorkspaceStore.getState()
  store.finalizeClose(sessionId, decision)
  if (decision !== 'cancelled') {
    closeDocumentPanel(sessionId)
  }
}
