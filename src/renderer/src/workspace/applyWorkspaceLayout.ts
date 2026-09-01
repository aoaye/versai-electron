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
import { buildDefaultDockviewLayout } from './buildDefaultDockviewLayout'
import { buildWorkflowLayout } from './buildWorkflowLayout'
import { applyLiveTranscriptVisibility } from './workspacePanelActions'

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
    applyLiveTranscriptVisibility(api, liveTranscriptVisible)
    if (!api.getPanel('editor-viewer')) {
      return fallback('missing-editor-after-restore')
    }
    return { ok: true, usedFallback: false }
  } catch (err) {
    return fallback(err instanceof Error ? err.message : 'fromJSON-failed')
  }
}

export function captureWorkspaceLayoutDockview(api: DockviewApi): Record<string, unknown> {
  return api.toJSON() as unknown as Record<string, unknown>
}
