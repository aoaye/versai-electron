/**
 * Apply a WorkspaceLayoutSnapshot onto a live DockviewApi (VRS-193).
 */

import type { DockviewApi } from 'dockview-react'
import type { SerializedDockview } from 'dockview-core'
import {
  isLegacyMigrationDockview,
  type WorkspaceLayoutSnapshot
} from '../../../shared/workspaceLayoutSnapshot'
import { isWorkspaceLayoutBuiltinMarker } from '../../../shared/workspaceLayoutPresets'
import { getWorkspacePanelDefinition, isWorkspacePanelId } from '../../../shared/workspacePanels'
import { buildDefaultDockviewLayout } from './buildDefaultDockviewLayout'
import { buildWorkflowLayout } from './buildWorkflowLayout'
import {
  applyLiveTranscriptVisibility,
  COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX,
  isWorkspacePanelCollapsed,
  readPanelCollapseMeta,
  restoreCollapsedWorkspacePanels,
  setPanelGroupConstraints
} from './workspacePanelActions'

export type ApplyWorkspaceLayoutResult = {
  ok: boolean
  usedFallback: boolean
  reason?: string
}

/**
 * Restore layout from snapshot. On failure, rebuilds the default shell.
 * Never throws — startup must remain usable.
 */
export function applyWorkspaceLayoutSnapshot(
  api: DockviewApi,
  snapshot: WorkspaceLayoutSnapshot | null | undefined,
  options: { liveTranscriptVisible?: boolean } = {}
): ApplyWorkspaceLayoutResult {
  const liveTranscriptVisible = options.liveTranscriptVisible !== false

  const fallback = (reason: string): ApplyWorkspaceLayoutResult => {
    try {
      api.clear()
    } catch {
      /* ignore */
    }
    try {
      buildDefaultDockviewLayout(api, { liveTranscriptVisible })
    } catch {
      /* ignore — caller still gets a diagnostic reason */
    }
    return { ok: false, usedFallback: true, reason }
  }

  if (!snapshot) {
    return fallback('missing-snapshot')
  }

  const dockview = snapshot.dockview

  if (isLegacyMigrationDockview(dockview)) {
    try {
      api.clear()
    } catch {
      /* ignore */
    }
    try {
      buildDefaultDockviewLayout(api, {
        liveTranscriptVisible: dockview.liveTranscriptVisible !== false,
        leftPanelOrder: dockview.leftPanelOrder,
        panelStates: dockview.panelStates
      })
      return { ok: true, usedFallback: false }
    } catch (err) {
      return fallback(err instanceof Error ? err.message : 'legacy-migration-failed')
    }
  }

  if (dockview && typeof dockview === 'object' && '__versaiPendingDefault' in dockview) {
    try {
      api.clear()
    } catch {
      /* ignore */
    }
    try {
      buildDefaultDockviewLayout(api, { liveTranscriptVisible })
      return { ok: true, usedFallback: false }
    } catch (err) {
      return fallback(err instanceof Error ? err.message : 'default-build-failed')
    }
  }

  if (isWorkspaceLayoutBuiltinMarker(dockview)) {
    try {
      api.clear()
    } catch {
      /* ignore */
    }
    try {
      buildWorkflowLayout(api, dockview.__versaiBuiltinPreset, { liveTranscriptVisible })
      if (!api.getPanel('editor-viewer')) {
        return fallback('missing-editor-after-builtin')
      }
      return { ok: true, usedFallback: false }
    } catch (err) {
      return fallback(err instanceof Error ? err.message : 'builtin-preset-failed')
    }
  }

  try {
    api.fromJSON(dockview as unknown as SerializedDockview)
    restoreCollapsedWorkspacePanels(api)
    applyLiveTranscriptVisibility(api, liveTranscriptVisible, { collapseToDefault: false })
    for (const panel of api.panels ?? []) {
      if (!isWorkspacePanelId(panel.id) || isWorkspacePanelCollapsed(panel)) continue
      const def = getWorkspacePanelDefinition(panel.id)
      setPanelGroupConstraints(panel, {
        minimumWidth: def.minWidthPx,
        minimumHeight: def.minHeightPx
      })
    }
    const editor = api.getPanel('editor-viewer')
    if (!editor) {
      return fallback('missing-editor-after-restore')
    }
    editor.api.setActive?.()
    return { ok: true, usedFallback: false }
  } catch (err) {
    return fallback(err instanceof Error ? err.message : 'fromJSON-failed')
  }
}

export function captureWorkspaceLayoutDockview(api: DockviewApi): Record<string, unknown> {
  const raw = api.toJSON() as unknown as Record<string, unknown>
  const rawPanels =
    raw && typeof raw === 'object' && raw.panels && typeof raw.panels === 'object'
      ? (raw.panels as Record<string, Record<string, unknown>>)
      : null

  if (rawPanels) {
    for (const panel of api.panels ?? []) {
      const entry = rawPanels[panel.id]
      if (!entry || typeof entry !== 'object') continue
      const collapsed = isWorkspacePanelCollapsed(panel)
      const meta = readPanelCollapseMeta(panel)
      const prevParams =
        entry.params && typeof entry.params === 'object'
          ? (entry.params as Record<string, unknown>)
          : {}
      entry.params = {
        ...prevParams,
        versaiCollapsed: collapsed,
        ...(typeof meta.expandedHeight === 'number'
          ? { versaiExpandedHeight: meta.expandedHeight }
          : {})
      }

      const groupHeight =
        (panel as { group?: { api?: { height?: number } } }).group?.api?.height ?? panel.api?.height
      if (collapsed && groupHeight !== 0) {
        entry.minimumHeight = COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX
        entry.maximumHeight = COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX
      } else if (!collapsed && isWorkspacePanelId(panel.id)) {
        entry.minimumHeight = getWorkspacePanelDefinition(panel.id).minHeightPx
        delete entry.maximumHeight
      }
    }
  }

  return raw
}
