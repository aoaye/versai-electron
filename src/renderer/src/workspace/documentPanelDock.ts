/**
 * Dockview document panel lifecycle helpers (VRS-199).
 */

import type { DockviewApi } from 'dockview-react'
import type { DocumentKind } from '../../../shared/documentKinds'
import { getDocumentPanelDefinition } from '../../../shared/documentPanels'
import { documentPanelIdForSession, type DocumentSessionId } from '../../../shared/documentSession'

let dockApi: DockviewApi | null = null

export function bindDocumentPanelDock(api: DockviewApi | null): void {
  dockApi = api
}

export function revealDocumentPanel(
  sessionId: DocumentSessionId,
  kind: DocumentKind,
  title: string
): void {
  if (!dockApi) return
  const panelId = documentPanelIdForSession(sessionId)
  const def = getDocumentPanelDefinition(kind)
  const existing = dockApi.getPanel(panelId)
  if (existing) {
    existing.api.setTitle(title)
    existing.api.setActive()
    return
  }

  const referencePanel =
    dockApi.getPanel('editor-viewer') ??
    dockApi.getPanel('output-preview') ??
    dockApi.getPanel('service-flow')

  dockApi.addPanel({
    id: panelId,
    component: def.componentKey,
    title,
    minimumWidth: def.minWidthPx,
    minimumHeight: def.minHeightPx,
    ...(referencePanel
      ? { position: { referencePanel: referencePanel.id, direction: 'right' } }
      : {})
  })
}

export function focusDocumentPanel(sessionId: DocumentSessionId): void {
  const panel = dockApi?.getPanel(documentPanelIdForSession(sessionId))
  panel?.api.setActive()
}

export function updateDocumentPanelTitle(sessionId: DocumentSessionId, title: string): void {
  dockApi?.getPanel(documentPanelIdForSession(sessionId))?.api.setTitle(title)
}

export function closeDocumentPanel(sessionId: DocumentSessionId): void {
  dockApi?.getPanel(documentPanelIdForSession(sessionId))?.api.close()
}
