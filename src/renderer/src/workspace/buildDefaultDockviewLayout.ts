/**
 * Build the first-run Dockview layout (VRS-191).
 * Does not persist — VRS-193 owns serialization.
 */

import type { DockviewApi } from 'dockview-react'
import {
  defaultWorkspacePanelPlacement,
  ensureSingletonPanelIds,
  getWorkspacePanelDefinition,
  type WorkspacePanelId
} from '../../../shared/workspacePanels'

export type BuildDefaultDockviewLayoutOptions = {
  /** When false, Live transcript is collapsed to ~0 height. */
  liveTranscriptVisible?: boolean
}

function addOnce(
  api: DockviewApi,
  id: WorkspacePanelId,
  position?: { referencePanel: string; direction: 'left' | 'right' | 'above' | 'below' }
): ReturnType<DockviewApi['addPanel']> {
  if (api.getPanel(id)) {
    throw new Error(`Duplicate workspace panel id: ${id}`)
  }
  const def = getWorkspacePanelDefinition(id)
  return api.addPanel({
    id: def.id,
    component: def.componentKey,
    title: def.title,
    minimumWidth: def.minWidthPx,
    minimumHeight: def.minHeightPx,
    position
  })
}

/**
 * Deterministic default layout matching the pre-Dockview workspace regions.
 */
export function buildDefaultDockviewLayout(
  api: DockviewApi,
  options: BuildDefaultDockviewLayoutOptions = {}
): void {
  const liveTranscriptVisible = options.liveTranscriptVisible !== false
  const placement = defaultWorkspacePanelPlacement()
  ensureSingletonPanelIds([
    ...placement.left,
    ...placement.center,
    ...placement.right,
    ...placement.bottom
  ])

  addOnce(api, 'editor-viewer')
  addOnce(api, 'output-preview', {
    referencePanel: 'editor-viewer',
    direction: 'right'
  })
  // Bottom band under the editor/preview row (reference editor so the split
  // attaches to the upper band that already contains preview to the right).
  addOnce(api, 'media-browser', {
    referencePanel: 'editor-viewer',
    direction: 'below'
  })
  addOnce(api, 'service-flow', {
    referencePanel: 'editor-viewer',
    direction: 'left'
  })
  addOnce(api, 'library-browser', {
    referencePanel: 'service-flow',
    direction: 'below'
  })
  const live = addOnce(api, 'live-transcript', {
    referencePanel: 'library-browser',
    direction: 'below'
  })

  const liveDef = getWorkspacePanelDefinition('live-transcript')
  if (!liveTranscriptVisible) {
    live.api.setConstraints({ minimumHeight: 0, maximumHeight: 0 })
    live.api.setSize({ height: 0 })
  } else if (liveDef.defaultCollapsed) {
    live.api.setSize({ height: 40 })
  }
}
