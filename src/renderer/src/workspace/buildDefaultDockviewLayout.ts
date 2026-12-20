/**
 * Build the first-run Dockview layout (VRS-191 / VRS-193).
 * Serialization ownership is VRS-193 (`WorkspaceLayoutSnapshot`).
 */

import type { DockviewApi } from 'dockview-react'
import type { PanelStates } from '../../../shared/types'
import {
  defaultWorkspacePanelPlacement,
  ensureSingletonPanelIds,
  getWorkspacePanelDefinition,
  type WorkspacePanelId
} from '../../../shared/workspacePanels'
import type { WorkspaceLayoutLeftPanelId } from '../../../shared/workspaceLayoutSnapshot'
import { setPanelGroupConstraints, setWorkspacePanelCollapsed } from './workspacePanelActions'

export type BuildDefaultDockviewLayoutOptions = {
  /** When false, Live transcript is collapsed to ~0 height. */
  liveTranscriptVisible?: boolean
  /** Legacy left-stack order (migration). */
  leftPanelOrder?: readonly WorkspaceLayoutLeftPanelId[]
  /** Legacy pane collapse/size hints (migration). */
  panelStates?: PanelStates
}

export function addOnce(
  api: DockviewApi,
  id: WorkspacePanelId,
  position?: {
    referencePanel: string
    direction: 'left' | 'right' | 'above' | 'below' | 'within'
  }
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
  const leftOrder =
    options.leftPanelOrder && options.leftPanelOrder.length === 3
      ? [...options.leftPanelOrder]
      : placement.left

  ensureSingletonPanelIds([
    ...leftOrder,
    ...placement.center,
    ...placement.right,
    ...placement.bottom
  ])

  addOnce(api, 'editor-viewer')
  addOnce(api, 'output-preview', {
    referencePanel: 'editor-viewer',
    direction: 'right'
  })
  addOnce(api, 'media-browser', {
    referencePanel: 'editor-viewer',
    direction: 'below'
  })

  const [leftTop, leftMid, leftBottom] = leftOrder as [
    WorkspacePanelId,
    WorkspacePanelId,
    WorkspacePanelId
  ]
  addOnce(api, leftTop, {
    referencePanel: 'editor-viewer',
    direction: 'left'
  })
  addOnce(api, leftMid, {
    referencePanel: leftTop,
    direction: 'below'
  })
  const liveOrBottom = addOnce(api, leftBottom, {
    referencePanel: leftMid,
    direction: 'below'
  })

  const live = api.getPanel('live-transcript') ?? liveOrBottom
  const liveDef = getWorkspacePanelDefinition('live-transcript')
  const panelStates = options.panelStates

  if (!liveTranscriptVisible) {
    setPanelGroupConstraints(live, { minimumHeight: 0, maximumHeight: 0 })
    live.api.setSize({ height: 0 })
  } else if (panelStates?.left.collapsed || liveDef.defaultCollapsed) {
    // Collapse live-transcript via group constraints before sizing siblings so Library receives freed height.
    setWorkspacePanelCollapsed(live, true)
  }

  if (panelStates) {
    applyLegacySizeHints(api, panelStates)
  } else {
    applyBalancedDefaultSizes(api, leftTop, leftMid)
  }

  api.getPanel('editor-viewer')?.api.setActive?.()
}

function applyBalancedDefaultSizes(
  api: DockviewApi,
  leftTopId: WorkspacePanelId,
  leftMidId: WorkspacePanelId
): void {
  const width = api.width || 1200
  const height = api.height || 800

  const leftTop = api.getPanel(leftTopId)
  const leftMid = api.getPanel(leftMidId)
  const preview = api.getPanel('output-preview')
  const media = api.getPanel('media-browser')

  const leftWidth = Math.max(220, Math.min(340, Math.round(width * 0.23)))
  const rightWidth = Math.max(240, Math.min(340, Math.round(width * 0.22)))
  const mediaHeight = Math.max(168, Math.min(280, Math.round(height * 0.26)))
  const leftTopHeight = Math.max(160, Math.min(260, Math.round(height * 0.28)))
  const leftMidHeight = Math.max(220, Math.round(height * 0.48))

  leftTop?.api.setSize({ width: leftWidth })
  preview?.api.setSize({ width: rightWidth })
  media?.api.setSize({ height: mediaHeight })
  leftTop?.api.setSize({ height: leftTopHeight })
  leftMid?.api.setSize({ height: leftMidHeight })
}

function applyLegacySizeHints(api: DockviewApi, panelStates: PanelStates): void {
  const editor = api.getPanel('editor-viewer')
  const preview = api.getPanel('output-preview')
  const media = api.getPanel('media-browser')
  const leftTop = api.getPanel('service-flow') ?? api.getPanel('library-browser')

  // Approximate prior percentage splits as pixel heights/widths when container known.
  const width = api.width || 1200
  const height = api.height || 800

  if (preview && !panelStates.right.collapsed) {
    preview.api.setSize({ width: Math.round((width * panelStates.right.sizePct) / 100) })
  }
  if (preview && panelStates.right.collapsed) {
    preview.api.setSize({ width: 40 })
  }
  if (media && !panelStates.bottom.collapsed) {
    media.api.setSize({ height: Math.round((height * panelStates.bottom.sizePct) / 100) })
  }
  if (media && panelStates.bottom.collapsed) {
    media.api.setSize({ height: 40 })
  }
  if (leftTop && !panelStates.left.collapsed) {
    leftTop.api.setSize({ width: Math.round((width * panelStates.left.sizePct) / 100) })
  }
  if (leftTop && panelStates.left.collapsed) {
    leftTop.api.setSize({ width: 40 })
  }
  void editor
}
