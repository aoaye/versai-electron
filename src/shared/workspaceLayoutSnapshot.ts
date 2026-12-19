import { isWorkspaceLayoutBuiltinMarker } from './workspaceBuiltinMarker'
/**
 * Versioned Dockview workspace layout snapshot (VRS-193).
 * Sole source of truth for operator docking structure once persisted.
 */

import { DEFAULT_PANEL_STATES, normalizePanelStates } from './panelStates'
import type { PanelStates } from './types'
import {
  LEFT_PANEL_IDS,
  normalizeLeftPanelCollapsed as normalizeLeftStackCollapsed,
  normalizeLeftPanelOrder as normalizeLeftStackOrder
} from './leftPanelStack'
import { WORKSPACE_PANEL_IDS, isWorkspacePanelId } from './workspacePanels'
import { normalizePopoutsMeta, type WorkspacePopoutPersistedMeta } from './workspacePopoutBounds'
import {
  layoutContainsForbiddenDocumentContent,
  normalizeDocumentSessionLayoutBindings,
  normalizeDocumentSessionSnapshot,
  type DocumentSessionLayoutBinding,
  type DocumentSessionSnapshot
} from './documentSessionSnapshot'
import { isKnownDocumentComponentKey } from './documentPanels'

export type WorkspaceLayoutLeftPanelId = (typeof LEFT_PANEL_IDS)[number]

export const WORKSPACE_LAYOUT_SCHEMA_VERSION = 1 as const

/** Soft ceiling for electron-store / IPC (serialized JSON UTF-8 length). */
export const WORKSPACE_LAYOUT_MAX_BYTES = 512_000

export type WorkspaceLayoutPresetOrigin = 'default' | 'migrated-legacy' | 'custom'

/**
 * Opaque Dockview `SerializedDockview`-compatible payload, or a one-shot
 * legacy migration marker applied by the Dockview shell on first hydrate.
 */
export type WorkspaceLayoutDockviewPayload =
  | WorkspaceLayoutLegacyMigrationMarker
  | Record<string, unknown>

export type WorkspaceLayoutLegacyMigrationMarker = {
  __versaiLegacyMigration: 1
  panelStates: PanelStates
  leftPanelOrder: WorkspaceLayoutLeftPanelId[]
  leftPanelCollapsed?: Partial<Record<WorkspaceLayoutLeftPanelId, boolean>>
  liveTranscriptVisible?: boolean
}

export type WorkspaceLayoutFloatingMeta = {
  groupId: string
  x: number
  y: number
  width: number
  height: number
}

export interface WorkspaceLayoutSnapshot {
  schemaVersion: typeof WORKSPACE_LAYOUT_SCHEMA_VERSION
  presetOrigin: WorkspaceLayoutPresetOrigin
  updatedAt: number
  dockview: WorkspaceLayoutDockviewPayload
  floating?: WorkspaceLayoutFloatingMeta[]
  /** Best-effort display-independent pop-out bounds (VRS-195). */
  popouts?: WorkspacePopoutPersistedMeta[]
  /** Session ↔ Dockview panel bindings (VRS-198). Identity only — no editor payloads. */
  documentBindings?: DocumentSessionLayoutBinding[]
  /** Restorable document session descriptors (VRS-198). */
  documentSessions?: DocumentSessionSnapshot
}

export function isLegacyMigrationDockview(
  dockview: unknown
): dockview is WorkspaceLayoutLegacyMigrationMarker {
  if (!dockview || typeof dockview !== 'object') return false
  const marker = dockview as { __versaiLegacyMigration?: unknown }
  return marker.__versaiLegacyMigration === 1
}

export function createDefaultWorkspaceLayoutSnapshot(
  dockview: WorkspaceLayoutDockviewPayload = { __versaiPendingDefault: true },
  nowMs: number = Date.now()
): WorkspaceLayoutSnapshot {
  return {
    schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
    presetOrigin: 'default',
    updatedAt: nowMs,
    dockview
  }
}

export function migrateLegacyWorkspaceLayout(input: {
  panelStates?: unknown
  leftPanelOrder?: unknown
  leftPanelCollapsed?: unknown
  liveTranscriptVisible?: unknown
  nowMs?: number
}): WorkspaceLayoutSnapshot {
  const panelStates = normalizePanelStates(input.panelStates)
  const leftPanelOrder = normalizeLeftPanelOrder(input.leftPanelOrder)
  const leftPanelCollapsed = normalizeLeftPanelCollapsed(input.leftPanelCollapsed)
  const liveTranscriptVisible =
    typeof input.liveTranscriptVisible === 'boolean' ? input.liveTranscriptVisible : true

  return {
    schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
    presetOrigin: 'migrated-legacy',
    updatedAt: input.nowMs ?? Date.now(),
    dockview: {
      __versaiLegacyMigration: 1,
      panelStates,
      leftPanelOrder,
      ...(leftPanelCollapsed ? { leftPanelCollapsed } : {}),
      liveTranscriptVisible
    }
  }
}

/**
 * Validate and normalize a persisted snapshot.
 * Returns null when the input must fall back to a complete default layout.
 */
export function normalizeWorkspaceLayoutSnapshot(input: unknown): WorkspaceLayoutSnapshot | null {
  if (input == null) return null
  if (typeof input !== 'object') return null

  let jsonBytes: number
  try {
    jsonBytes = JSON.stringify(input).length
  } catch {
    return null
  }
  if (jsonBytes > WORKSPACE_LAYOUT_MAX_BYTES) return null
  if (layoutContainsForbiddenDocumentContent(input)) return null

  const raw = input as Partial<WorkspaceLayoutSnapshot>
  if (raw.schemaVersion !== WORKSPACE_LAYOUT_SCHEMA_VERSION) return null
  if (
    raw.presetOrigin !== 'default' &&
    raw.presetOrigin !== 'migrated-legacy' &&
    raw.presetOrigin !== 'custom'
  ) {
    return null
  }
  if (typeof raw.updatedAt !== 'number' || !Number.isFinite(raw.updatedAt)) return null
  if (!raw.dockview || typeof raw.dockview !== 'object') return null

  const documentBindings = normalizeDocumentSessionLayoutBindings(raw.documentBindings)
  if (raw.documentBindings != null && documentBindings === undefined) return null
  if (documentBindings?.some((b) => !isKnownDocumentComponentKey(b.componentKey))) return null

  const documentSessions = normalizeDocumentSessionSnapshot(raw.documentSessions)
  if (raw.documentSessions != null && documentSessions === null) return null
  if (layoutContainsForbiddenDocumentContent(raw.documentSessions)) return null

  if (isLegacyMigrationDockview(raw.dockview)) {
    const marker = raw.dockview
    return {
      schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
      presetOrigin: raw.presetOrigin === 'migrated-legacy' ? 'migrated-legacy' : raw.presetOrigin,
      updatedAt: raw.updatedAt,
      dockview: {
        __versaiLegacyMigration: 1,
        panelStates: normalizePanelStates(marker.panelStates),
        leftPanelOrder: normalizeLeftPanelOrder(marker.leftPanelOrder),
        ...(marker.leftPanelCollapsed
          ? { leftPanelCollapsed: normalizeLeftPanelCollapsed(marker.leftPanelCollapsed) }
          : {}),
        liveTranscriptVisible:
          typeof marker.liveTranscriptVisible === 'boolean' ? marker.liveTranscriptVisible : true
      },
      floating: normalizeFloating(raw.floating),
      popouts: normalizePopoutsMeta(raw.popouts),
      ...(documentBindings ? { documentBindings } : {}),
      ...(documentSessions ? { documentSessions } : {})
    }
  }

  if (!dockviewLooksUsable(raw.dockview)) return null

  return {
    schemaVersion: WORKSPACE_LAYOUT_SCHEMA_VERSION,
    presetOrigin: raw.presetOrigin,
    updatedAt: raw.updatedAt,
    dockview: raw.dockview as Record<string, unknown>,
    floating: normalizeFloating(raw.floating),
    popouts: normalizePopoutsMeta(raw.popouts),
    ...(documentBindings ? { documentBindings } : {}),
    ...(documentSessions ? { documentSessions } : {})
  }
}

export function workspaceLayoutSnapshotsEqual(
  a: WorkspaceLayoutSnapshot | null | undefined,
  b: WorkspaceLayoutSnapshot | null | undefined
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

export type WorkspaceLayoutResolveKind = 'absent' | 'valid' | 'invalid'

export type WorkspaceLayoutResolveResult =
  | { kind: 'absent' }
  | { kind: 'valid'; snapshot: WorkspaceLayoutSnapshot }
  | { kind: 'invalid'; reason: string }

/**
 * Distinguish missing layout (migrate once) from present-but-invalid
 * (fall back to default — never re-migrate over a future/corrupt blob).
 */
export function resolveWorkspaceLayoutInput(input: unknown): WorkspaceLayoutResolveResult {
  if (input == null) return { kind: 'absent' }
  const normalized = normalizeWorkspaceLayoutSnapshot(input)
  if (normalized) return { kind: 'valid', snapshot: normalized }

  let reason = 'invalid-snapshot'
  if (typeof input === 'object') {
    const version = (input as { schemaVersion?: unknown }).schemaVersion
    if (typeof version === 'number' && version !== WORKSPACE_LAYOUT_SCHEMA_VERSION) {
      reason = version > WORKSPACE_LAYOUT_SCHEMA_VERSION ? 'future-schema' : 'unsupported-schema'
    } else if (typeof version !== 'number') {
      reason = 'malformed-snapshot'
    }
  } else {
    reason = 'non-object-snapshot'
  }
  return { kind: 'invalid', reason }
}

function normalizeLeftPanelOrder(input: unknown): WorkspaceLayoutLeftPanelId[] {
  return normalizeLeftStackOrder(input)
}

function normalizeLeftPanelCollapsed(
  input: unknown
): Partial<Record<WorkspaceLayoutLeftPanelId, boolean>> | undefined {
  const full = normalizeLeftStackCollapsed(input)
  const out: Partial<Record<WorkspaceLayoutLeftPanelId, boolean>> = {}
  for (const id of LEFT_PANEL_IDS) {
    if (full[id]) out[id] = true
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function normalizeFloating(input: unknown): WorkspaceLayoutFloatingMeta[] | undefined {
  if (!Array.isArray(input)) return undefined
  const out: WorkspaceLayoutFloatingMeta[] = []
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Partial<WorkspaceLayoutFloatingMeta>
    if (typeof e.groupId !== 'string' || e.groupId.length === 0) continue
    const x = Number(e.x)
    const y = Number(e.y)
    const width = Number(e.width)
    const height = Number(e.height)
    if (![x, y, width, height].every((n) => Number.isFinite(n))) continue
    out.push({
      groupId: e.groupId,
      x,
      y,
      width: Math.max(1, width),
      height: Math.max(1, height)
    })
  }
  return out.length > 0 ? out : undefined
}

function dockviewLooksUsable(dockview: object): boolean {
  if (isLegacyMigrationDockview(dockview)) return true
  if ('__versaiBuiltinPreset' in dockview) return isWorkspaceLayoutBuiltinMarker(dockview)
  if ('__versaiPendingDefault' in dockview) return true
  const panels = (dockview as { panels?: unknown }).panels
  if (!panels || typeof panels !== 'object') return false
  const ids = Object.keys(panels as Record<string, unknown>)
  if (ids.length === 0) return false
  // Prefer known workspace ids; reject snapshots that omit the required editor.
  const known = ids.filter((id) => isWorkspacePanelId(id))
  if (known.length === 0) return false
  if (!ids.includes('editor-viewer') && !known.includes('editor-viewer')) return false
  // Soft check: hidden panels may be absent from the serialized panel map.
  void WORKSPACE_PANEL_IDS
  void DEFAULT_PANEL_STATES
  return true
}
