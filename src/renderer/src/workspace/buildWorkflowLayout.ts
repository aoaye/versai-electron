/**
 * Built-in workflow layout factories (VRS-194).
 */

import type { DockviewApi } from 'dockview-react'
import type { BuiltinWorkflowPresetId } from '../../../shared/workspaceLayoutPresets'
import {
  buildDefaultDockviewLayout,
  type BuildDefaultDockviewLayoutOptions
} from './buildDefaultDockviewLayout'
import { focusOrRevealWorkspacePanel } from './workspacePanelActions'

export type BuildWorkflowLayoutOptions = BuildDefaultDockviewLayoutOptions

function hideIfPresent(api: DockviewApi, id: Parameters<DockviewApi['getPanel']>[0]): void {
  const panel = api.getPanel(id)
  if (panel) panel.api.close()
}

function setWidthIfPresent(
  api: DockviewApi,
  id: Parameters<DockviewApi['getPanel']>[0],
  width: number
): void {
  const panel = api.getPanel(id)
  if (panel) panel.api.setSize({ width: Math.max(1, width) })
}

function setHeightIfPresent(
  api: DockviewApi,
  id: Parameters<DockviewApi['getPanel']>[0],
  height: number
): void {
  const panel = api.getPanel(id)
  if (panel) panel.api.setSize({ height: Math.max(1, height) })
}

/**
 * Apply a built-in workflow arrangement onto a cleared or fresh Dockview api.
 */
export function buildWorkflowLayout(
  api: DockviewApi,
  presetId: BuiltinWorkflowPresetId,
  options: BuildWorkflowLayoutOptions = {}
): void {
  const width = api.width || 1200
  const height = api.height || 800

  switch (presetId) {
    case 'default-live':
      buildDefaultDockviewLayout(api, options)
      return

    case 'planning-editing': {
      buildDefaultDockviewLayout(api, options)
      hideIfPresent(api, 'media-browser')
      // Agenda and Library share a column. Size the outer Preview split last
      // because Dockview redistributes adjacent space when a column changes.
      setWidthIfPresent(api, 'service-flow', Math.round(width * 0.22))
      setWidthIfPresent(api, 'output-preview', Math.round(width * 0.18))
      focusOrRevealWorkspacePanel(api, 'editor-viewer')
      return
    }

    case 'scripture': {
      buildDefaultDockviewLayout(api, options)
      hideIfPresent(api, 'service-flow')
      hideIfPresent(api, 'media-browser')
      setWidthIfPresent(api, 'library-browser', Math.round(width * 0.3))
      setWidthIfPresent(api, 'output-preview', Math.round(width * 0.22))
      focusOrRevealWorkspacePanel(api, 'library-browser')
      return
    }

    case 'media': {
      buildDefaultDockviewLayout(api, options)
      hideIfPresent(api, 'live-transcript')
      setHeightIfPresent(api, 'media-browser', Math.round(height * 0.38))
      setWidthIfPresent(api, 'output-preview', Math.round(width * 0.2))
      focusOrRevealWorkspacePanel(api, 'media-browser')
      return
    }

    default: {
      const _exhaustive: never = presetId
      void _exhaustive
      buildDefaultDockviewLayout(api, options)
    }
  }
}
