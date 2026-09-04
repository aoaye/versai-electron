import type { LocalControlAuthMode, LocalControlBindMode } from '../../shared/localControl'

/**
 * Auth seam for VRS-232.
 * Loopback may run open until pairing ships; LAN refuses control until then.
 */
export function resolveLocalControlAuthMode(bindMode: LocalControlBindMode): LocalControlAuthMode {
  return bindMode === 'lan' ? 'required' : 'not_required'
}

export function localControlAllowsCommands(bindMode: LocalControlBindMode): boolean {
  return resolveLocalControlAuthMode(bindMode) === 'not_required'
}
