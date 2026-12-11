/**
 * Pure helpers for SQLite FTS5 song search (VRS-066).
 * Kept free of Electron/DB imports so unit tests can run in node.
 */

export const SONG_SEARCH_DEFAULT_LIMIT = 150
export const SONG_SEARCH_MIN_LIMIT = 100
export const SONG_SEARCH_MAX_LIMIT = 200

/** Clamp IPC search limit into the 100–200 band (default 150). */
export function clampSongSearchLimit(limit?: number): number {
  if (limit == null || Number.isNaN(Number(limit))) {
    return SONG_SEARCH_DEFAULT_LIMIT
  }
  const n = Math.floor(Number(limit))
  return Math.min(SONG_SEARCH_MAX_LIMIT, Math.max(SONG_SEARCH_MIN_LIMIT, n))
}

/** Strip FTS5 operator characters from a single token. */
export function sanitizeFtsToken(token: string): string {
  return token.replace(/[^\p{L}\p{N}_'-]/gu, '').trim()
}

/**
 * Build an FTS5 MATCH expression from free-text user input.
 * Returns null when nothing searchable remains.
 */
export function buildFtsMatchQuery(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const tokens = trimmed
    .split(/\s+/)
    .map(sanitizeFtsToken)
    .filter((t) => t.length > 0)

  if (tokens.length === 0) return null

  // Every token is literal user text, including FTS keywords such as AND and OR.
  // Keep the prefix operator outside the quoted token so incomplete words still match.
  return tokens.map((token) => `"${token}"*`).join(' AND ')
}
