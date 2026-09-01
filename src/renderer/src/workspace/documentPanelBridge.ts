/**
 * Dockview ↔ document session close interception (VRS-198).
 */

import { parseDocumentPanelId, isDocumentPanelId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'

export type DocumentPanelRemoveHandler = (panelId: string) => Promise<boolean>

/**
 * Returns true when the panel may be removed from Dockview.
 * Dirty sessions that resolve to cancelled leave the panel intact.
 */
export async function requestDocumentPanelRemoval(panelId: string): Promise<boolean> {
  if (!isDocumentPanelId(panelId)) return true
  const sessionId = parseDocumentPanelId(panelId)
  if (!sessionId) return true

  const store = useDocumentWorkspaceStore.getState()
  if (!store.sessions[sessionId]) {
    return true
  }

  const decision = await store.requestClose(sessionId)
  if (decision === 'cancelled') return false
  store.finalizeClose(sessionId, decision)
  return true
}

export function createDocumentPanelRemoveHandler(): DocumentPanelRemoveHandler {
  return requestDocumentPanelRemoval
}
