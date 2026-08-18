const HOMOPHONES: Record<string, string> = {
  lord: 'laud',
  son: 'sun',
  peace: 'piece',
  wait: 'weight',
  know: 'no',
  hear: 'here',
  whole: 'hole',
  one: 'won',
  our: 'are',
  for: 'four',
  to: 'two',
  too: 'two',
  be: 'bee',
  see: 'sea',
  soul: 'sole',
  heart: 'hart',
  praise: 'prays',
  days: 'daze',
  "son's": "sun's",
  world: 'whirled'
}

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean)
}

function dropWord(tokens: string[], index: number): string[] {
  if (tokens.length < 3) {
    return tokens
  }
  const next = [...tokens]
  next.splice(index % tokens.length, 1)
  return next
}

function swapHomophone(tokens: string[], index: number): string[] {
  const next = [...tokens]
  for (let offset = 0; offset < next.length; offset += 1) {
    const i = (index + offset) % next.length
    const token = next[i]
    if (!token) continue
    const stripped = token.toLowerCase().replace(/[^a-z']/g, '')
    const replacement = HOMOPHONES[stripped]
    if (replacement) {
      next[i] =
        token[0] && token[0] === token[0].toUpperCase()
          ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
          : replacement
      return next
    }
  }
  return next
}

function scramblePunctuation(text: string, variant: number): string {
  const stripped = text.replace(/[.,;:!?]/g, variant % 2 === 0 ? '' : ',')
  return variant % 3 === 0 ? stripped.replace(/\s+/g, '  ') : stripped
}

function breakPhrases(tokens: string[], variant: number): string[] {
  if (tokens.length < 4) {
    return tokens
  }
  const cut = 1 + (variant % (tokens.length - 2))
  return [...tokens.slice(0, cut), '/', ...tokens.slice(cut)]
}

function partialUtterance(tokens: string[], variant: number): string[] {
  if (tokens.length < 4) {
    return tokens
  }
  const keep = Math.max(3, tokens.length - 1 - (variant % 2))
  return tokens.slice(0, keep)
}

function accentFold(text: string): string {
  return text
    .replace(/th/gi, 'd')
    .replace(/ing\b/gi, 'in')
    .replace(/\bthe\b/gi, 'da')
}

export type NoiseKind =
  | 'missing_word'
  | 'homophone'
  | 'punctuation'
  | 'phrase_boundary'
  | 'partial'
  | 'accent'

const KINDS: readonly NoiseKind[] = [
  'missing_word',
  'homophone',
  'punctuation',
  'phrase_boundary',
  'partial',
  'accent'
]

export function noiseKindForIndex(index: number): NoiseKind {
  return KINDS[index % KINDS.length] ?? 'missing_word'
}

export function degradeQuery(
  query: string,
  variantIndex: number
): { text: string; kind: NoiseKind } {
  const kind = noiseKindForIndex(variantIndex)
  const tokens = tokenize(query)

  switch (kind) {
    case 'missing_word':
      return { text: dropWord(tokens, variantIndex).join(' '), kind }
    case 'homophone':
      return { text: swapHomophone(tokens, variantIndex).join(' '), kind }
    case 'punctuation':
      return { text: scramblePunctuation(query, variantIndex), kind }
    case 'phrase_boundary':
      return { text: breakPhrases(tokens, variantIndex).join(' '), kind }
    case 'partial':
      return { text: partialUtterance(tokens, variantIndex).join(' '), kind }
    case 'accent':
      return { text: accentFold(query), kind }
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}
