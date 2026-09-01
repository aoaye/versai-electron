/**
 * Safe external HTTPS navigation (VRS-189).
 * Desktop never implements checkout; only provider-supplied manage URLs.
 */

export const DEFAULT_EXTERNAL_LINK_ALLOWLIST: readonly string[] = [
  'example.test',
  'www.example.test',
  'versai.app',
  'www.versai.app',
  'account.versai.app',
  'billing.versai.app'
]

export function isHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:'
  } catch {
    return false
  }
}

export function isHostAllowlisted(hostname: string, allowlist: readonly string[]): boolean {
  const host = hostname.toLowerCase()
  return allowlist.some((entry) => {
    const e = entry.toLowerCase()
    return host === e || host.endsWith(`.${e}`)
  })
}

/**
 * Validate a provider manage URL for openExternal.
 * Returns normalized href or an error code.
 */
export function validateSafeExternalUrl(
  raw: unknown,
  allowlist: readonly string[] = DEFAULT_EXTERNAL_LINK_ALLOWLIST
): { ok: true; href: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, reason: 'empty' }
  }
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, reason: 'invalid_url' }
  }
  if (url.protocol !== 'https:') {
    return { ok: false, reason: 'https_required' }
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'credentials_forbidden' }
  }
  if (!isHostAllowlisted(url.hostname, allowlist)) {
    return { ok: false, reason: 'host_not_allowlisted' }
  }
  return { ok: true, href: url.href }
}
