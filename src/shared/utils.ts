/**
 * Shared utilities for local-file URIs used by the renderer and main process.
 *
 * IMPORTANT (Windows): With `standard: true` custom schemes, Chromium parses
 * `local-file:///C:/path` as host=`c` and drops the colon. Always use a fixed
 * host + encoded query path so drive letters survive round-trips.
 *
 * Canonical form: `local-file://local/?path=<encodeURIComponent(absPath)>`
 */

const LOCAL_FILE_HOST = 'local'

/**
 * Returns true when the value looks like a local-file URI.
 */
export function isLocalFileUrl(value: string): boolean {
  return /^local-file:/i.test(value || '')
}

/**
 * Converts an absolute file path (or legacy/new local-file URI) into the
 * canonical local-file URI used by <img>, <video>, and CSS url().
 */
export function toLocalFileUrl(pathOrUri: string): string {
  if (!pathOrUri) return ''

  const absolutePath = fromLocalFileUrl(pathOrUri)
  if (!absolutePath) return ''

  return `local-file://${LOCAL_FILE_HOST}/?path=${encodeURIComponent(absolutePath)}`
}

/**
 * Extracts the absolute filesystem path from a local-file URI, or returns the
 * input unchanged when it is already a plain path.
 *
 * Supports:
 * - Canonical: local-file://local/?path=...
 * - Legacy:    local-file:///C:/Users/... (and host-as-drive variants)
 * - Plain paths
 */
export function fromLocalFileUrl(uri: string): string {
  if (!uri) return ''

  const trimmed = uri.trim()
  if (!isLocalFileUrl(trimmed)) {
    // Plain filesystem path (may still contain accidental prefixes from older data)
    return trimmed
      .replace(/^local-file:\/\/\//i, '')
      .replace(/^local-file:\/\//i, '')
      .replace(/^file:\/\/\//i, '')
      .replace(/^file:\/\//i, '')
  }

  try {
    const url = new URL(trimmed)

    const pathParam = url.searchParams.get('path')
    if (pathParam) {
      return pathParam
    }

    // Legacy pathname-based forms
    let pathname = decodeURIComponent(url.pathname || '')
    const host = url.hostname || ''

    // Chromium on Windows often rewrites local-file:///C:/x → host=c, path=/x
    if (/^[a-zA-Z]$/.test(host)) {
      const drivePath = pathname.startsWith('/') ? pathname : `/${pathname}`
      return `${host.toUpperCase()}:${drivePath}`.replace(/\//g, '\\')
    }

    // local-file:///C:/Users/... → pathname=/C:/Users/...
    if (pathname.startsWith('/') && /^[a-zA-Z]:/.test(pathname.slice(1))) {
      pathname = pathname.slice(1)
    }

    // Prefer native separators on Windows-looking paths
    if (/^[a-zA-Z]:/.test(pathname)) {
      return pathname.replace(/\//g, '\\')
    }

    return pathname
  } catch {
    // Fall back to naive strip if URL parsing fails
    try {
      return decodeURIComponent(
        trimmed.replace(/^local-file:\/\/\//i, '').replace(/^local-file:\/\//i, '')
      )
    } catch {
      return trimmed
    }
  }
}
