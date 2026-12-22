import {
  serializeCustomHotwords,
  parseCustomHotwords,
  type CustomHotwordEntry
} from '../transcription/customHotwords'

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchCase(source: string, replacement: string): string {
  if (!source) return replacement
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return replacement.toUpperCase()
  }
  if (source[0] === source[0]?.toUpperCase() && source.slice(1) === source.slice(1).toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1)
  }
  return replacement
}

/**
 * Safely replace whole-word occurrences of `target` with `replacement` in `text`,
 * preserving capitalization and escaping regex metacharacters.
 */
export function replaceWordInText(
  text: string,
  target: string,
  replacement: string
): { nextText: string; replacements: number } {
  const cleanTarget = target.trim()
  const cleanReplacement = replacement.trim()
  if (!cleanTarget || !cleanReplacement) {
    return { nextText: text, replacements: 0 }
  }
  const regex = new RegExp(`\\b${escapeRegex(cleanTarget)}\\b`, 'gi')
  let replacements = 0
  const nextText = text.replace(regex, (match) => {
    replacements += 1
    return matchCase(match, cleanReplacement)
  })
  return { nextText, replacements }
}

/**
 * Merge a `wrongWord -> correctWord` correction into VersAI's persistent
 * `customHotwords` string (`Canonical = alias1, alias2`) without duplicating
 * existing canonicals or aliases.
 */
export function appendHotwordCorrection(
  existingRaw: string,
  wrongWord: string,
  correctWord: string
): string {
  const canonical = correctWord.trim()
  const alias = wrongWord.trim()
  if (!canonical) return existingRaw

  const parsed = parseCustomHotwords(existingRaw)
  const entries: Array<{ canonical: string; aliases: string[] }> = parsed.entries.map((e) => ({
    canonical: e.canonical,
    aliases: [...e.aliases]
  }))

  const canonicalKey = canonical.toLowerCase()
  let target = entries.find((e) => e.canonical.toLowerCase() === canonicalKey)
  if (!target) {
    target = { canonical, aliases: [] }
    entries.push(target)
  }

  if (alias && alias.toLowerCase() !== canonicalKey) {
    const aliasExists = target.aliases.some((a) => a.toLowerCase() === alias.toLowerCase())
    if (!aliasExists) target.aliases.push(alias)
  }

  const normalized: CustomHotwordEntry[] = entries.map((e) => ({
    canonical: e.canonical,
    aliases: e.aliases
  }))
  return serializeCustomHotwords(normalized)
}
