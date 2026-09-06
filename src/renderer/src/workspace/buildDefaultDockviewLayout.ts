/**
 * Build the first-run Dockview layout (VRS-191 / VRS-193).
 * Serialization ownership is VRS-193 (`WorkspaceLayoutSnapshot`).
 */

import type { DockviewApi } from 'dockview-react'
import { DEFAULT_PANEL_STATES } from '../../../shared/panelStates'
import type { PanelStates } from '../../../shared/types'
import {
  defaultWorkspacePanelPlacement,
  ensureSingletonPanelIds,
  getWorkspacePanelDefinition,
  type WorkspacePanelId
} from '../../../shared/workspacePanels'
import type { WorkspaceLayoutLeftPanelId } from '../../../shared/workspaceLayoutSnapshot'

export type BuildDefaultDockviewLayoutOptions = {
  /** When false, Live transcript is collapsed to ~0 height. */
  liveTranscriptVisible?: boolean
  /** Legacy left-stack order (migration). */
  leftPanelOrder?: readonly WorkspaceLayoutLeftPanelId[]
  /** Legacy pane collapse/size hints (migration). */
  panelStates?: PanelStates
}

/** First-run proportions as a share of the Dockview viewport. */
const DEFAULT_LAYOUT_LEFT_WIDTH_PCT = DEFAULT_PANEL_STATES.left.sizePct
/** Half the legacy 24% right column — compact output preview on the right. */
const DEFAULT_LAYOUT_OUTPUT_WIDTH_PCT = DEFAULT_PANEL_STATES.right.sizePct / 2
const DEFAULT_LAYOUT_MEDIA_HEIGHT_PCT = DEFAULT_PANEL_STATES.bottom.sizePct

function addOnce(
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
 *
 * Panel add order matters for Dockview's grid: anchor the left stack first so it
 * spans the full workspace height, then place editor / output on the right, with
 * media below the editor column only (not under the left stack).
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

  const [leftTop, leftMid, leftBottom] = leftOrder as [
    WorkspacePanelId,
    WorkspacePanelId,
    WorkspacePanelId
  ]

  addOnce(api, leftTop)
  addOnce(api, 'editor-viewer', {
    referencePanel: leftTop,
    direction: 'right'
  })
  addOnce(api, 'output-preview', {
    referencePanel: 'editor-viewer',
    direction: 'right'
  })
  addOnce(api, 'media-browser', {
    referencePanel: 'editor-viewer',
    direction: 'below'
  })
  addOnce(api, leftMid, {
    referencePanel: leftTop,
    direction: 'below'
  })
  const liveOrBottom = addOnce(api, leftBottom, {
    referencePanel: leftMid,
    direction: 'below'
  })

  const panelStates = options.panelStates
  if (panelStates) {
    applyLegacySizeHints(api, panelStates)
  } else {
    applyDefaultSizeHints(api)
  }

  const live = api.getPanel('live-transcript') ?? liveOrBottom
  const liveDef = getWorkspacePanelDefinition('live-transcript')
  if (!liveTranscriptVisible) {
    live.api.setConstraints({ minimumHeight: 0, maximumHeight: 0 })
    live.api.setSize({ height: 0 })
  } else if (panelStates?.left.collapsed) {
    // Collapsed left stack → keep transcript compact like prior accordion chrome.
    live.api.setSize({ height: 40 })
  } else if (liveDef.defaultCollapsed) {
    live.api.setSize({ height: 40 })
  }
}

function applyDefaultSizeHints(api: DockviewApi): void {
  const width = api.width || 1200
  const height = api.height || 800
  const preview = api.getPanel('output-preview')
  const media = api.getPanel('media-browser')
  const leftTop = api.getPanel('service-flow') ?? api.getPanel('library-browser')

  if (preview) {
    preview.api.setSize({
      width: Math.round((width * DEFAULT_LAYOUT_OUTPUT_WIDTH_PCT) / 100)
    })
  }
  if (media) {
    media.api.setSize({
      height: Math.round((height * DEFAULT_LAYOUT_MEDIA_HEIGHT_PCT) / 100)
    })
  }
  if (leftTop) {
    leftTop.api.setSize({
      width: Math.round((width * DEFAULT_LAYOUT_LEFT_WIDTH_PCT) / 100)
    })
  }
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
