import type { LocalControlAuthMode } from '../../shared/localControl'
import type { LocalControlPermissionScope } from '../../shared/localControl/permissions'
import { sessionHasScope } from '../../shared/localControl/permissions'

/**
 * Auth is always required for control after VRS-232 (loopback and LAN).
 * Public HTTP health/discovery remain intentionally unauthenticated.
 */
export function resolveLocalControlAuthMode(bindMode?: string): LocalControlAuthMode {
  void bindMode
  return 'required'
}

export function localControlSessionAuthenticated(session: {
  clientId: string | null
  scopes: ReadonlySet<LocalControlPermissionScope>
  expiresAtMs?: number | null
  nowMs?: number
}): boolean {
  if (session.clientId == null || session.scopes.size === 0) return false
  if (session.expiresAtMs != null && (session.nowMs ?? Date.now()) >= session.expiresAtMs) {
    return false
  }
  return true
}

export function localControlSessionMay(
  session: {
    clientId: string | null
    scopes: ReadonlySet<LocalControlPermissionScope>
    expiresAtMs?: number | null
    nowMs?: number
  },
  required: LocalControlPermissionScope
): boolean {
  if (!localControlSessionAuthenticated(session)) return false
  return sessionHasScope(session.scopes, required)
}
