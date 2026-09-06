/**
 * Allowlisted workspace pop-out URL helpers (VRS-195).
 */

export const WORKSPACE_POPOUT_HTML_PATH = '/popout.html'

/** Chromium / Vite may use either loopback hostname for the same server. */
function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  )
}

function originsMatchForPopout(resolved: URL, base: URL): boolean {
  if (resolved.origin === base.origin) return true
  if (resolved.protocol !== base.protocol) return false
  if (resolved.port !== base.port) return false
  return isLoopbackHostname(resolved.hostname) && isLoopbackHostname(base.hostname)
}

export function isAllowlistedWorkspacePopoutUrl(url: string, origin: string): boolean {
  try {
    const base = new URL(origin)
    const resolved = new URL(url, origin)
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return false
    if (!originsMatchForPopout(resolved, base)) return false
    const path = resolved.pathname.replace(/\/+$/, '') || '/'
    return path === WORKSPACE_POPOUT_HTML_PATH || path.endsWith(WORKSPACE_POPOUT_HTML_PATH)
  } catch {
    return false
  }
}

/** Dockview pop-out frame name: `${dockviewId}-${groupId}`. */
export function parseWorkspacePopoutFrameName(frameName: string): {
  dockviewId: string
  groupId: string
} | null {
  if (typeof frameName !== 'string' || frameName.length === 0) return null
  const idx = frameName.lastIndexOf('-')
  if (idx <= 0 || idx >= frameName.length - 1) return null
  return {
    dockviewId: frameName.slice(0, idx),
    groupId: frameName.slice(idx + 1)
  }
}

export function buildWorkspacePopoutUrl(origin: string): string {
  const base = origin.replace(/\/$/, '')
  return `${base}${WORKSPACE_POPOUT_HTML_PATH}`
}
