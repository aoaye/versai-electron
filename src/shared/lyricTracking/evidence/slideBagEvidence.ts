export const DEFAULT_WORSHIP_STOP_WORDS: ReadonlySet<string> = new Set([
  'a',
  'all',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'him',
  'his',
  'i',
  'if',
  'in',
  'is',
  'it',
  'la',
  'me',
  'mine',
  'my',
  'no',
  'o',
  'of',
  'oh',
  'on',
  'or',
  'our',
  'ours',
  'she',
  'so',
  'that',
  'the',
  'their',
  'them',
  'these',
  'they',
  'this',
  'those',
  'to',
  'us',
  'was',
  'we',
  'were',
  'when',
  'will',
  'with',
  'yeah',
  'yes',
  'you',
  'your',
  'yours'
])

/**
 * Normalizes a normalized lyric token into an order- and spelling-tolerant phonetic key
 * (UK/US -our/-or, common inflections, consonant folding) without collapsing short roots.
 */
export function phoneticKey(rawToken: string): string {
  let token = rawToken.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!token) return ''

  if (token.length >= 5 && token.endsWith('ies')) {
    token = `${token.slice(0, -3)}y`
  } else if (token.length >= 6 && token.endsWith('ing')) {
    token = token.slice(0, -3)
  } else if (token.length >= 5 && token.endsWith('ed')) {
    token = token.slice(0, -2)
  } else if (token.length >= 5 && /(?:sh|ch|x|z|ss)es$/.test(token)) {
    token = token.slice(0, -2)
  } else if (token.length >= 4 && token.endsWith('s') && !token.endsWith('ss')) {
    token = token.slice(0, -1)
  }
  if (token.length >= 5 && token.endsWith('our')) {
    token = `${token.slice(0, -3)}or`
  }

  token = token
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/ae/g, 'e')
    .replace(/oe/g, 'e')
    .replace(/([b-df-hj-np-tv-z])\1+/g, '$1')

  return token
}

export function extractDistinctivePhoneticTokens(
  tokens: readonly string[],
  stopWords: ReadonlySet<string> = DEFAULT_WORSHIP_STOP_WORDS
): Set<string> {
  const keys = new Set<string>()
  for (const raw of tokens) {
    const clean = raw.toLowerCase().trim()
    if (!clean || stopWords.has(clean)) continue
    const key = phoneticKey(clean)
    if (!key || stopWords.has(key)) continue
    keys.add(key)
  }
  return keys
}

export function scoreSlideBagOverlap(
  queryKeys: ReadonlySet<string>,
  slideKeys: ReadonlySet<string>,
  minMatchedTokens = 2
): number {
  if (queryKeys.size === 0 || slideKeys.size === 0) return 0
  let matched = 0
  for (const key of queryKeys) {
    if (slideKeys.has(key)) matched += 1
  }
  if (matched < minMatchedTokens) return 0
  const denom = Math.max(minMatchedTokens + 1, Math.min(queryKeys.size, slideKeys.size))
  return Math.min(1, matched / denom)
}
