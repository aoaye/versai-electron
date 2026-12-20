/**
 * Built-in workflow layout factories (VRS-194).
 */

import type { DockviewApi } from 'dockview-react'
import type { BuiltinWorkflowPresetId } from '../../../shared/workspaceLayoutPresets'
import { addOnce, type BuildDefaultDockviewLayoutOptions } from './buildDefaultDockviewLayout'
import { setWorkspacePanelCollapsed } from './workspacePanelActions'

export type BuildWorkflowLayoutOptions = BuildDefaultDockviewLayoutOptions

export function buildWorkflowLayout(
  api: DockviewApi,
  presetId: BuiltinWorkflowPresetId,
  options: BuildWorkflowLayoutOptions = {}
): void {
  const width = api.width || 1200
  const height = api.height || 800

  const editor = addOnce(api, 'editor-viewer')
  if (presetId === 'service-review') {
    addOnce(api, 'service-review', {
      referencePanel: editor.id,
      direction: 'within'
    }).api.setActive()
    return
  }
  const planning = presetId === 'planning-editing'
  const compact = presetId === 'compact'
  const media = presetId === 'media'
  const output = planning
    ? null
    : addOnce(api, 'output-preview', { referencePanel: editor.id, direction: 'right' })
  const left = addOnce(api, presetId === 'scripture' ? 'library-browser' : 'service-flow', {
    referencePanel: editor.id,
    direction: 'left'
  })
  if (planning || compact || presetId === 'default-live') {
    addOnce(api, 'library-browser', {
      referencePanel: left.id,
      direction: compact ? 'within' : 'below'
    })
    if (compact) left.api.setActive()
    else left.api.setSize({ height: Math.round(height * 0.34) })
  }
  if (media)
    addOnce(api, 'media-browser', {
      referencePanel: editor.id,
      direction: 'within'
    }).api.setActive()
  else if (presetId !== 'run-show') {
    const bottom = addOnce(api, planning ? 'media-browser' : 'live-transcript', {
      referencePanel: editor.id,
      direction: 'below'
    })
    if (presetId === 'default-live')
      addOnce(api, 'media-browser', { referencePanel: bottom.id, direction: 'within' })
    bottom.api.setActive()
    bottom.api.setSize({ height: Math.round(height * 0.33) })
    if (compact || (!planning && options.liveTranscriptVisible === false))
      setWorkspacePanelCollapsed(bottom, true)
  }
  left.api.setSize({
    width: Math.round(width * (media ? 0.24 : compact || presetId === 'run-show' ? 0.27 : 0.29))
  })
  output?.api.setSize({ width: Math.round(width * (compact ? 0.24 : 0.22)) })
}
