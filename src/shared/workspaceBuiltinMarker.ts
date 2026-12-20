export const BUILTIN_WORKFLOW_PRESET_VERSION = 1 as const

export const BUILTIN_WORKFLOW_PRESET_IDS = [
  'default-live',
  'planning-editing',
  'scripture',
  'media',
  'run-show',
  'compact',
  'service-review'
] as const

export type BuiltinWorkflowPresetId = (typeof BUILTIN_WORKFLOW_PRESET_IDS)[number]

export type WorkspaceLayoutBuiltinMarker = {
  __versaiBuiltinPreset: BuiltinWorkflowPresetId
  version: typeof BUILTIN_WORKFLOW_PRESET_VERSION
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
