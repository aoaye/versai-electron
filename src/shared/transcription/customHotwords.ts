/**
 * Shared parser, serializer, and bounds for persistent custom church hotwords
 * and phonetic/alias vocabulary mappings (VRS-346).
 */

export const MAX_CUSTOM_HOTWORDS = 100
export const MAX_HOTWORD_TERM_LENGTH = 64
export const MAX_ALIASES_PER_ENTRY = 10
export const MAX_RAW_CUSTOM_HOTWORDS_CHARS = 32_768

export interface CustomHotwordEntry {
  readonly canonical: string
  readonly aliases: readonly string[]
}

export interface ParsedCustomHotwords {
  readonly entries: readonly CustomHotwordEntry[]
  readonly truncatedCount: number
}

function stripControlChars(raw: string): string {
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    out += code < 0x20 || code === 0x7f ? ' ' : raw[i]
  }
  return out
}

function normalizeTerm(raw: string): string {
  const cleaned = stripControlChars(raw)
    .replace(/\u2019|\u2018/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''
  return cleaned.length > MAX_HOTWORD_TERM_LENGTH
    ? cleaned.slice(0, MAX_HOTWORD_TERM_LENGTH).trim()
    : cleaned
}

/**
 * Parse newline-delimited custom hotwords.
 * Supports:
 * - Plain terms (one per line or comma-separated): `Livingstone Church` or `Pastor John, Grace Chapel`
 * - Explicit alias mappings: `Livingstone Church = living stone church, livingston church`
 * - Blank lines and `#` comment lines are ignored.
 * - Duplicate canonicals (case-insensitive) merge aliases in place.
 * - Malformed lines (`= foo`, `foo =`, extra `=`) are gracefully skipped or truncated at the right.
 */
export function parseCustomHotwords(raw: string): ParsedCustomHotwords {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { entries: [], truncatedCount: 0 }
  }
  const boundedRaw =
    raw.length > MAX_RAW_CUSTOM_HOTWORDS_CHARS ? raw.slice(0, MAX_RAW_CUSTOM_HOTWORDS_CHARS) : raw

  const byKey = new Map<string, { canonical: string; aliases: string[]; aliasKeys: Set<string> }>()
  let truncatedCount = 0

  const addEntry = (canonicalRaw: string, aliasesRaw: readonly string[]): void => {
    const canonical = normalizeTerm(canonicalRaw)
    if (!canonical) return
    const key = canonical.toLowerCase()
    let record = byKey.get(key)
    if (!record) {
      if (byKey.size >= MAX_CUSTOM_HOTWORDS) {
        truncatedCount += 1
        return
      }
      record = { canonical, aliases: [], aliasKeys: new Set<string>() }
      byKey.set(key, record)
    }

    for (const aliasCandidate of aliasesRaw) {
      if (record.aliases.length >= MAX_ALIASES_PER_ENTRY) break
      const alias = normalizeTerm(aliasCandidate)
      if (!alias) continue
      const aliasKey = alias.toLowerCase()
      if (aliasKey === key || record.aliasKeys.has(aliasKey)) continue
      record.aliasKeys.add(aliasKey)
      record.aliases.push(alias)
    }
  }

  for (const line of boundedRaw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const eqIdx = trimmed.indexOf('=')
    if (eqIdx !== -1) {
      const left = trimmed.slice(0, eqIdx).trim()
      const right = trimmed.slice(eqIdx + 1).trim()
      // Skip malformed `= foo`, `foo =`, or lines with multiple `=` segments.
      if (!left || !right || right.includes('=')) continue
      const aliases = right
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
      if (aliases.length === 0) continue
      addEntry(left, aliases)
    } else if (trimmed.includes(',')) {
      for (const part of trimmed.split(',')) {
        addEntry(part, [])
      }
    } else {
      addEntry(trimmed, [])
    }
  }

  const entries: CustomHotwordEntry[] = []
  for (const record of byKey.values()) {
    entries.push({
      canonical: record.canonical,
      aliases: record.aliases
    })
  }
  return { entries, truncatedCount }
}

/** Serialize entries back to canonical newline-delimited settings text. */
export function serializeCustomHotwords(entries: readonly CustomHotwordEntry[]): string {
  return entries
    .map((entry) => {
      const canonical = normalizeTerm(entry.canonical)
      if (!canonical) return ''
      const aliases = entry.aliases
        .map((a) => normalizeTerm(a))
        .filter((a) => a && a.toLowerCase() !== canonical.toLowerCase())
      return aliases.length > 0 ? `${canonical} = ${aliases.join(', ')}` : canonical
    })
    .filter(Boolean)
    .join('\n')
}

/** Coerce any unknown persisted value safely to normalized customHotwords text. */
export function normalizeCustomHotwordsSetting(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return serializeCustomHotwords(parseCustomHotwords(raw).entries)
}

/** Extract canonical terms list for ASR hotword biasing and allowlists. */
export function customHotwordCanonicals(entries: readonly CustomHotwordEntry[]): string[] {
  return entries.map((entry) => entry.canonical)
}
