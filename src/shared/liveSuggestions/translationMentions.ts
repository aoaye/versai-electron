export interface InstalledTranslationInfo {
  readonly id: string
  readonly name: string
}

export type TranslationMatchResult =
  | {
      readonly status: 'installed'
      readonly translation: InstalledTranslationInfo
      readonly canonicalCode: string
    }
  | {
      readonly status: 'not_installed'
      readonly requestedCode: string
      readonly requestedName: string
    }
  | { readonly status: 'unrecognized' }

interface KnownTranslationEntry {
  readonly code: string
  readonly displayName: string
  /** Normalized lowercase aliases (full names, alternate names, spoken variants). */
  readonly aliases: readonly string[]
  /** Case-sensitive detection pattern for live transcript mentions. */
  readonly mentionPattern: RegExp
  /** Require explicit code or "bible/version/translation" suffix when bare name is a common word. */
  readonly requireSuffix?: boolean
}

export const KNOWN_BIBLE_TRANSLATIONS: readonly KnownTranslationEntry[] = [
  {
    code: 'RVR1960',
    displayName: 'Reina-Valera 1960',
    aliases: ['rvr1960', 'rvr 1960', 'reina valera', 'reina valera 1960'],
    mentionPattern: /\bRVR1960\b/i
  },
  {
    code: 'NKJV',
    displayName: 'New King James Version',
    aliases: ['nkjv', 'new king james', 'new king james version'],
    mentionPattern: /\bNKJV\b|\bNew King James(?: Version)?\b/i
  },
  {
    code: 'NASB',
    displayName: 'New American Standard Bible',
    aliases: ['nasb', 'new american standard', 'new american standard bible'],
    mentionPattern: /\bNASB\b|\bNew American Standard(?: Bible)?\b/i
  },
  {
    code: 'KJV',
    displayName: 'King James Version',
    aliases: ['kjv', 'king james', 'king james version', 'authorized version'],
    mentionPattern: /\bKJV\b|\bKing James(?: Version)?\b/i
  },
  {
    code: 'NIV',
    displayName: 'New International Version',
    aliases: ['niv', 'new international', 'new international version'],
    mentionPattern: /\bNIV\b|\bNew International(?: Version)?\b/i
  },
  {
    code: 'ESV',
    displayName: 'English Standard Version',
    aliases: ['esv', 'english standard', 'english standard version'],
    mentionPattern: /\bESV\b|\bEnglish Standard(?: Version)?\b/i
  },
  {
    code: 'NLT',
    displayName: 'New Living Translation',
    aliases: ['nlt', 'new living', 'new living translation'],
    mentionPattern: /\bNLT\b|\bNew Living(?: Translation)?\b/i
  },
  {
    code: 'CSB',
    displayName: 'Christian Standard Bible',
    aliases: ['csb', 'christian standard', 'christian standard bible'],
    mentionPattern: /\bCSB\b|\bChristian Standard(?: Bible)?\b/i
  },
  {
    code: 'AMP',
    displayName: 'Amplified Bible',
    aliases: ['amp', 'amplified', 'amplified bible', 'amplified version'],
    mentionPattern: /\bAMP\b|\bAmplified (?:Bible|Version|Translation)\b/
  },
  {
    code: 'MSG',
    displayName: 'The Message',
    aliases: ['msg', 'message bible', 'message version', 'message translation'],
    mentionPattern: /\bMSG\b|\bThe Message (?:Bible|Version|Translation)\b/,
    requireSuffix: true
  },
  {
    code: 'WEB',
    displayName: 'World English Bible',
    aliases: ['web', 'world english', 'world english bible'],
    mentionPattern: /\bWEB\b|\bWorld English Bible\b/
  },
  {
    code: 'ASV',
    displayName: 'American Standard Version',
    aliases: ['asv', 'american standard', 'american standard version'],
    mentionPattern: /\bASV\b|\bAmerican Standard(?: Version)?\b/i
  },
  {
    code: 'DRB',
    displayName: 'Douay-Rheims',
    aliases: ['drb', 'dra', 'douay rheims', 'douay rheims bible', 'douay'],
    mentionPattern: /\bDRB\b|\bDouay[- ]Rheims\b/i
  },
  {
    code: 'NRSV',
    displayName: 'New Revised Standard Version',
    aliases: ['nrsv', 'new revised standard', 'new revised standard version'],
    mentionPattern: /\bNRSV\b|\bNew Revised Standard(?: Version)?\b/i
  },
  {
    code: 'RSV',
    displayName: 'Revised Standard Version',
    aliases: ['rsv', 'revised standard', 'revised standard version'],
    mentionPattern: /\bRSV\b|\bRevised Standard(?: Version)?\b/i
  },
  {
    code: 'GNT',
    displayName: 'Good News Translation',
    aliases: ['gnt', 'gnb', 'good news translation', 'good news bible'],
    mentionPattern: /\bGNT\b|\bGood News(?: Translation| Bible)?\b/i,
    requireSuffix: true
  },
  {
    code: 'CEV',
    displayName: 'Contemporary English Version',
    aliases: ['cev', 'contemporary english', 'contemporary english version'],
    mentionPattern: /\bCEV\b|\bContemporary English(?: Version)?\b/i
  },
  {
    code: 'HCSB',
    displayName: 'Holman Christian Standard Bible',
    aliases: ['hcsb', 'holman', 'holman christian standard'],
    mentionPattern: /\bHCSB\b|\bHolman Christian Standard(?: Bible)?\b/i
  },
  {
    code: 'LSB',
    displayName: 'Legacy Standard Bible',
    aliases: ['lsb', 'legacy standard', 'legacy standard bible'],
    mentionPattern: /\bLSB\b|\bLegacy Standard(?: Bible)?\b/i
  },
  {
    code: 'NET',
    displayName: 'New English Translation',
    aliases: ['net bible', 'new english translation'],
    mentionPattern: /\bNET Bible\b|\bNew English Translation\b/i,
    requireSuffix: true
  },
  {
    code: 'TLB',
    displayName: 'The Living Bible',
    aliases: ['tlb', 'living bible', 'the living bible'],
    mentionPattern: /\bTLB\b|\bThe Living Bible\b/i
  },
  {
    code: 'TPT',
    displayName: 'The Passion Translation',
    aliases: ['tpt', 'passion translation', 'the passion translation'],
    mentionPattern: /\bTPT\b|\b(?:The )?Passion Translation\b/i,
    requireSuffix: true
  },
  {
    code: 'CJB',
    displayName: 'Complete Jewish Bible',
    aliases: ['cjb', 'complete jewish', 'complete jewish bible'],
    mentionPattern: /\bCJB\b|\bComplete Jewish Bible\b/i
  },
  {
    code: 'NJB',
    displayName: 'New Jerusalem Bible',
    aliases: ['njb', 'new jerusalem', 'new jerusalem bible'],
    mentionPattern: /\bNJB\b|\bNew Jerusalem Bible\b/i
  },
  {
    code: 'NABRE',
    displayName: 'New American Bible Revised Edition',
    aliases: ['nabre', 'nab', 'new american bible'],
    mentionPattern: /\bNABRE\b|\bNew American Bible\b/i
  },
  {
    code: 'ERV',
    displayName: 'Easy-to-Read Version',
    aliases: ['erv', 'easy to read', 'easy to read version'],
    mentionPattern: /\bERV\b|\bEasy[- ]to[- ]Read Version\b/i
  },
  {
    code: 'YLT',
    displayName: "Young's Literal Translation",
    aliases: ['ylt', 'youngs literal', 'youngs literal translation', 'young literal translation'],
    mentionPattern: /\bYLT\b|\bYoung'?s Literal(?: Translation)?\b/i
  }
]

function normalizeTranslationKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^the\s+/, '')
    .replace(/\s+(?:bible|version|translation)$/, '')
    .trim()
  // Collapse spaced single-letter spoken abbreviations (e.g. "n i v" -> "niv", "k j v" -> "kjv").
  if (/^[a-z](?:\s+[a-z]){1,5}$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, '')
  }
  return cleaned
}

function compactKey(raw: string): string {
  return normalizeTranslationKey(raw).replace(/\s+/g, '')
}

function findInstalledByCodeOrName(
  targetCode: string,
  targetName: string,
  installedBibles: readonly InstalledTranslationInfo[]
): InstalledTranslationInfo | undefined {
  const codeCompact = compactKey(targetCode)
  const nameNorm = normalizeTranslationKey(targetName)
  return installedBibles.find((b) => {
    const idNorm = normalizeTranslationKey(b.id)
    const idCompact = compactKey(b.id)
    const bNameNorm = normalizeTranslationKey(b.name)
    return (
      idCompact === codeCompact ||
      idNorm === nameNorm ||
      bNameNorm === nameNorm ||
      bNameNorm === codeCompact
    )
  })
}

/**
 * Resolve a spoken or typed Bible translation query against the installed library
 * and canonical catalog (VRS-361). Returns `'unrecognized'` for ordinary English
 * words so voice cues never misfire or consume cooldown.
 */
export function matchInstalledTranslation(
  query: string,
  installedBibles: readonly InstalledTranslationInfo[]
): TranslationMatchResult {
  const trimmed = query.trim()
  if (!trimmed) return { status: 'unrecognized' }

  const norm = normalizeTranslationKey(trimmed)
  const compact = compactKey(trimmed)
  if (!norm) return { status: 'unrecognized' }

  // 1. Direct match against installed Bibles (supports custom user-imported versions).
  for (const bible of installedBibles) {
    if (
      compactKey(bible.id) === compact ||
      normalizeTranslationKey(bible.name) === norm ||
      compactKey(bible.name) === compact
    ) {
      return {
        status: 'installed',
        translation: bible,
        canonicalCode: bible.id.toUpperCase()
      }
    }
  }

  // 2. Match against canonical catalog (including spaced acronyms & full names).
  const hasExplicitSuffix = /\b(?:bible|version|translation)\s*$/i.test(trimmed)
  for (const entry of KNOWN_BIBLE_TRANSLATIONS) {
    const entryCode = compactKey(entry.code)
    const matchesCode =
      compact === entryCode &&
      (!entry.requireSuffix || hasExplicitSuffix || entry.aliases.includes(entryCode))
    const matchesNameOrAlias =
      (!entry.requireSuffix || hasExplicitSuffix) &&
      (norm === normalizeTranslationKey(entry.displayName) ||
        entry.aliases.some((alias) => {
          const aNorm = normalizeTranslationKey(alias)
          return norm === aNorm || compact === aNorm.replace(/\s+/g, '')
        }))
    if (!matchesCode && !matchesNameOrAlias) continue

    const installed = findInstalledByCodeOrName(entry.code, entry.displayName, installedBibles)
    if (installed) {
      return {
        status: 'installed',
        translation: installed,
        canonicalCode: entry.code
      }
    }
    return {
      status: 'not_installed',
      requestedCode: entry.code,
      requestedName: entry.displayName
    }
  }

  return { status: 'unrecognized' }
}

/**
 * Deterministically detects the most recent explicit Bible translation mention
 * in live transcript text (e.g. "KJV", "New International", "The Message").
 */
export function detectMentionedTranslation(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null

  let bestIndex = -1
  let bestCode: string | null = null
  for (const entry of KNOWN_BIBLE_TRANSLATIONS) {
    const pattern = entry.mentionPattern
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const globalRe = new RegExp(pattern.source, flags)
    let match: RegExpExecArray | null
    while ((match = globalRe.exec(trimmed)) !== null) {
      if (match.index >= bestIndex) {
        bestIndex = match.index
        bestCode = entry.code
      }
    }
  }
  return bestCode
}
