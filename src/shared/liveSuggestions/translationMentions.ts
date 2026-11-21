const TRANSLATION_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bRVR1960\b/i, 'RVR1960'],
  [/\bNKJV\b/i, 'NKJV'],
  [/\bNASB\b/i, 'NASB'],
  [/\bKJV\b|\bKing James(?: Version)?\b/i, 'KJV'],
  [/\bNIV\b|\bNew International(?: Version)?\b/i, 'NIV'],
  [/\bESV\b|\bEnglish Standard(?: Version)?\b/i, 'ESV'],
  [/\bNLT\b|\bNew Living(?: Translation)?\b/i, 'NLT'],
  [/\bCSB\b|\bChristian Standard(?: Bible)?\b/i, 'CSB'],
  [/\bAMP\b|\bAmplified (?:Bible|Version|Translation)\b/, 'AMP'],
  [/\bMSG\b|\bThe Message (?:Bible|Version|Translation)\b/, 'MSG'],
  [/\bWEB\b|\bWorld English Bible\b/, 'WEB'],
  [/\bASV\b|\bAmerican Standard(?: Version)?\b/i, 'ASV']
]

/**
 * Deterministically detects the most recent explicit Bible translation mention
 * in live transcript text (e.g. "KJV", "New International", "The Message").
 */
export function detectMentionedTranslation(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null

  let bestIndex = -1
  let bestCode: string | null = null
  for (const [pattern, code] of TRANSLATION_PATTERNS) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const globalRe = new RegExp(pattern.source, flags)
    let match: RegExpExecArray | null
    while ((match = globalRe.exec(trimmed)) !== null) {
      if (match.index >= bestIndex) {
        bestIndex = match.index
        bestCode = code
      }
    }
  }
  return bestCode
}
