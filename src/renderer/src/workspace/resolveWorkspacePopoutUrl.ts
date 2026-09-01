/**
 * Resolve Dockview popoutUrl for dev HTTP and packaged loopback origins.
 */

export async function resolveWorkspacePopoutUrl(): Promise<string> {
  const res = await window.api.workspacePopout.getPopoutUrl()
  if (res.success && typeof res.data === 'string' && res.data.length > 0) {
    return res.data
  }
  return `${window.location.origin}/popout.html`
}
