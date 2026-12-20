/**
 * Local-control permission scopes (VRS-232).
 * Existing paired clients keep only their stored grants when the registry grows.
 */

import type { LiveSafetyClass, ProductionCommandDefinition } from '../productionControl/types'

export const LOCAL_CONTROL_PERMISSION_SCOPES = [
  'browser_director',
  'browser_stage',
  'slide_navigation',
  'observe',
  'presentation',
  'timers_messages',
  'automation_admin',
  'tests'
] as const

export type LocalControlPermissionScope = (typeof LOCAL_CONTROL_PERMISSION_SCOPES)[number]

export const LOCAL_CONTROL_READ_ONLY_SCOPES: readonly LocalControlPermissionScope[] = ['observe']

export const LOCAL_CONTROL_FULL_CONTROL_SCOPES: readonly LocalControlPermissionScope[] = [
  'observe',
  'presentation',
  'timers_messages',
  'automation_admin'
]

export function isLocalControlPermissionScope(
  value: unknown
): value is LocalControlPermissionScope {
  return (
    typeof value === 'string' &&
    (LOCAL_CONTROL_PERMISSION_SCOPES as readonly string[]).includes(value)
  )
}

export function normalizeLocalControlScopes(raw: unknown): LocalControlPermissionScope[] {
  if (!Array.isArray(raw)) return []
  const out: LocalControlPermissionScope[] = []
  for (const item of raw) {
    if (isLocalControlPermissionScope(item) && !out.includes(item)) out.push(item)
  }
  return out
}

export function scopeForLiveSafetyClass(
  safety: LiveSafetyClass,
  commandId: string
): LocalControlPermissionScope {
  if (commandId.startsWith('timer.') || commandId.startsWith('message.')) {
    return 'timers_messages'
  }
  // Lighting test is admin-grade physical output — not the generic `tests` scope.
  if (commandId.startsWith('lighting.')) {
    return 'automation_admin'
  }
  // Timecode cue arm/suspend/cancel are automation admin (VRS-236).
  if (commandId.startsWith('cue.')) {
    return 'automation_admin'
  }
  if (commandId.startsWith('test.')) {
    return 'tests'
  }
  switch (safety) {
    case 'admin':
    case 'armed_only':
      return 'automation_admin'
    case 'live_mutating':
      return 'presentation'
    case 'safe':
    default:
      if (commandId.startsWith('agenda.') || commandId.startsWith('live.')) {
        return commandId === 'live.preview' ? 'presentation' : 'presentation'
      }
      if (commandId.startsWith('service.')) return 'automation_admin'
      if (commandId.startsWith('status.')) return 'observe'
      return 'presentation'
  }
}

export function requiredScopeForCommand(
  definition: Pick<ProductionCommandDefinition, 'id' | 'liveSafetyClass'>
): LocalControlPermissionScope {
  return scopeForLiveSafetyClass(definition.liveSafetyClass, definition.id)
}

/** Queries and subscriptions always require observe. */
export function requiredScopeForQuery(_queryId: string): LocalControlPermissionScope {
  void _queryId
  return 'observe'
}

export function sessionHasScope(
  granted: ReadonlySet<LocalControlPermissionScope> | readonly LocalControlPermissionScope[],
  required: LocalControlPermissionScope
): boolean {
  if (granted instanceof Set) return granted.has(required)
  return (granted as readonly LocalControlPermissionScope[]).includes(required)
}
