/**
 * Workflow layout presets (VRS-194).
 * Built-ins are immutable factory ids; user presets store full snapshots.
 */

import type { WorkspaceLayoutSnapshot } from './workspaceLayoutSnapshot'
import { normalizeWorkspaceLayoutSnapshot } from './workspaceLayoutSnapshot'

export const BUILTIN_WORKFLOW_PRESET_VERSION = 1 as const

export const BUILTIN_WORKFLOW_PRESET_IDS = [
  'default-live',
  'planning-editing',
  'scripture',
  'media'
] as const

export type BuiltinWorkflowPresetId = (typeof BUILTIN_WORKFLOW_PRESET_IDS)[number]

export type WorkspaceLayoutBuiltinMarker = {
  __versaiBuiltinPreset: BuiltinWorkflowPresetId
  version: typeof BUILTIN_WORKFLOW_PRESET_VERSION
}

export interface BuiltinWorkflowPresetDefinition {
  id: BuiltinWorkflowPresetId
  title: string
  description: string
}

export const BUILTIN_WORKFLOW_PRESETS: readonly BuiltinWorkflowPresetDefinition[] = [
  {
    id: 'default-live',
    title: 'Default / Live Operation',
    description: 'Balanced Agenda, Library, Editor, Output Preview, and Media Browser.'
  },
  {
    id: 'planning-editing',
    title: 'Planning & Editing',
    description: 'Prominent Agenda, Library, and Editor; smaller Preview; Media hidden.'
  },
  {
    id: 'scripture',
    title: 'Scripture',
    description: 'Prominent Library and Editor with Output Preview for scripture workflow.'
  },
  {
    id: 'media',
    title: 'Media',
    description: 'Prominent Media Browser with Agenda and Output Preview accessible.'
  }
] as const

/** Special toggle — not a persisted builtin layout marker. */
export const EDITOR_FOCUS_PRESET_ID = 'editor-focus' as const

export type ActiveWorkflowPresetId =
  | BuiltinWorkflowPresetId
  | typeof EDITOR_FOCUS_PRESET_ID
  | string

export const WORKSPACE_USER_PRESET_MAX_COUNT = 20
export const WORKSPACE_USER_PRESET_NAME_MAX_LEN = 40

export interface WorkspaceUserPreset {
  id: string
  name: string
  snapshot: WorkspaceLayoutSnapshot
  updatedAt: number
}

export function isBuiltinWorkflowPresetId(value: unknown): value is BuiltinWorkflowPresetId {
  return (
    typeof value === 'string' && (BUILTIN_WORKFLOW_PRESET_IDS as readonly string[]).includes(value)
  )
}

export function isWorkspaceLayoutBuiltinMarker(
  dockview: unknown
): dockview is WorkspaceLayoutBuiltinMarker {
  if (!dockview || typeof dockview !== 'object') return false
  const m = dockview as { __versaiBuiltinPreset?: unknown; version?: unknown }
  return (
    isBuiltinWorkflowPresetId(m.__versaiBuiltinPreset) &&
    m.version === BUILTIN_WORKFLOW_PRESET_VERSION
  )
}

export function createBuiltinWorkflowLayoutSnapshot(
  presetId: BuiltinWorkflowPresetId,
  nowMs: number = Date.now()
): WorkspaceLayoutSnapshot {
  return {
    schemaVersion: 1,
    presetOrigin: 'default',
    updatedAt: nowMs,
    dockview: {
      __versaiBuiltinPreset: presetId,
      version: BUILTIN_WORKFLOW_PRESET_VERSION
    }
  }
}

export function normalizePresetName(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > WORKSPACE_USER_PRESET_NAME_MAX_LEN) return null
  return trimmed
}

export function presetNamesConflict(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function findPresetNameConflict(
  name: string,
  presets: readonly WorkspaceUserPreset[],
  exceptId?: string
): WorkspaceUserPreset | undefined {
  return presets.find((p) => p.id !== exceptId && presetNamesConflict(p.name, name))
}

export function normalizeWorkspaceUserPresets(input: unknown): WorkspaceUserPreset[] {
  if (!Array.isArray(input)) return []
  const out: WorkspaceUserPreset[] = []
  const seenNames = new Set<string>()
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Partial<WorkspaceUserPreset>
    const name = normalizePresetName(raw.name)
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : null
    const updatedAt =
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : null
    const snapshot = normalizeWorkspaceLayoutSnapshot(raw.snapshot)
    if (!name || !id || updatedAt == null || !snapshot) continue
    const key = name.toLowerCase()
    if (seenNames.has(key)) continue
    seenNames.add(key)
    out.push({ id, name, snapshot, updatedAt })
    if (out.length >= WORKSPACE_USER_PRESET_MAX_COUNT) break
  }
  return out
}

export function createUserPresetId(): string {
  return `user-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function getBuiltinWorkflowPreset(
  id: BuiltinWorkflowPresetId
): BuiltinWorkflowPresetDefinition {
  const def = BUILTIN_WORKFLOW_PRESETS.find((p) => p.id === id)
  if (!def) throw new Error(`Unknown builtin workflow preset: ${id}`)
  return def
}
