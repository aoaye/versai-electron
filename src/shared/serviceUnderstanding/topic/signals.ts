import {
  SERMON_TOPIC_TAXONOMY_IDS,
  type SermonTopicTaxonomyId,
  type TopicTaxonomyId
} from './types'

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'from',
  'your',
  'have',
  'will',
  'are',
  'was',
  'were',
  'been',
  'being',
  'about',
  'into',
  'they',
  'them',
  'their',
  'what',
  'when',
  'where',
  'which',
  'who',
  'whom',
  'how',
  'why',
  'our',
  'ours',
  'you',
  'yours',
  'his',
  'her',
  'hers',
  'its',
  'not',
  'but',
  'can',
  'may',
  'shall',
  'today',
  'message',
  'sermon',
  'lets',
  'let',
  'us',
  'we',
  'i',
  'a',
  'an',
  'of',
  'to',
  'in',
  'on',
  'is',
  'it',
  'as',
  'be',
  'or',
  'by',
  'so',
  'if',
  'at',
  'he',
  'she',
  'do',
  'does',
  'did'
])

/**
 * Deterministic term → taxonomy dictionary.
 * Keys are lowercase word stems / phrases matched as whole words.
 */
export const TAXONOMY_KEYWORD_DICTIONARY: Readonly<Record<string, SermonTopicTaxonomyId>> = {
  gospel: 'sermon:gospel',
  evangel: 'sermon:gospel',
  salvation: 'sermon:gospel',
  savior: 'sermon:gospel',
  saviour: 'sermon:gospel',
  redeem: 'sermon:gospel',
  redemption: 'sermon:gospel',
  cross: 'sermon:gospel',
  crucified: 'sermon:gospel',
  grace: 'sermon:grace',
  gracious: 'sermon:grace',
  mercy: 'sermon:grace',
  merciful: 'sermon:grace',
  faith: 'sermon:faith',
  faithful: 'sermon:faith',
  believe: 'sermon:faith',
  belief: 'sermon:faith',
  trust: 'sermon:faith',
  prayer: 'sermon:prayer',
  pray: 'sermon:prayer',
  praying: 'sermon:prayer',
  intercession: 'sermon:prayer',
  disciple: 'sermon:discipleship',
  disciples: 'sermon:discipleship',
  discipleship: 'sermon:discipleship',
  follow: 'sermon:discipleship',
  following: 'sermon:discipleship',
  worship: 'sermon:worship',
  worshiping: 'sermon:worship',
  worshipping: 'sermon:worship',
  praise: 'sermon:worship',
  holiness: 'sermon:holiness',
  holy: 'sermon:holiness',
  sanctify: 'sermon:holiness',
  sanctification: 'sermon:holiness',
  purity: 'sermon:holiness',
  mission: 'sermon:mission',
  missions: 'sermon:mission',
  missionary: 'sermon:mission',
  outreach: 'sermon:mission',
  community: 'sermon:community',
  fellowship: 'sermon:community',
  together: 'sermon:community',
  stewardship: 'sermon:stewardship',
  steward: 'sermon:stewardship',
  stewards: 'sermon:stewardship',
  tithe: 'sermon:stewardship',
  generosity: 'sermon:stewardship',
  generous: 'sermon:stewardship'
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

/**
 * Count taxonomy keyword hits in text. Returns hit counts per taxonomy id.
 */
export function scoreTaxonomyKeywordHits(
  text: string
): Partial<Record<SermonTopicTaxonomyId, number>> {
  const tokens = tokenize(text)
  const hits: Partial<Record<SermonTopicTaxonomyId, number>> = {}
  for (const token of tokens) {
    const taxonomyId = TAXONOMY_KEYWORD_DICTIONARY[token]
    if (!taxonomyId) continue
    hits[taxonomyId] = (hits[taxonomyId] ?? 0) + 1
  }
  return hits
}

/**
 * Best taxonomy from keyword hits, or null when empty / tied for first.
 * Tie → abstain from confident classification (caller may UNCLASSIFIED).
 */
export function bestTaxonomyFromHits(
  hits: Partial<Record<SermonTopicTaxonomyId, number>>
): { taxonomyId: SermonTopicTaxonomyId; hitCount: number; tied: boolean } | null {
  let bestId: SermonTopicTaxonomyId | null = null
  let bestCount = 0
  let tied = false
  for (const id of SERMON_TOPIC_TAXONOMY_IDS) {
    const count = hits[id] ?? 0
    if (count > bestCount) {
      bestCount = count
      bestId = id
      tied = false
    } else if (count > 0 && count === bestCount) {
      tied = true
    }
  }
  if (!bestId || bestCount === 0) return null
  return { taxonomyId: bestId, hitCount: bestCount, tied }
}

/**
 * Normalized keyword score in [0,1]: hitCount / max(1, significant token count).
 */
export function normalizeKeywordScore(hitCount: number, text: string): number {
  const significant = tokenize(text).filter((t) => t.length > 2 && !STOPWORDS.has(t)).length
  if (significant === 0) return 0
  return Math.min(1, hitCount / significant)
}

/**
 * Repeated-term score: fraction of significant tokens that appear ≥2 times.
 */
export function scoreRepeatedTerms(text: string): number {
  const tokens = tokenize(text).filter((t) => t.length > 3 && !STOPWORDS.has(t))
  if (tokens.length === 0) return 0
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  let repeated = 0
  for (const count of counts.values()) {
    if (count >= 2) repeated += count
  }
  return Math.min(1, repeated / tokens.length)
}

/**
 * Cosine similarity mapped into [0,1]. Returns null when either vector is empty,
 * dimensions mismatch, or a vector has zero magnitude.
 * Adapted from phase embeddingScorer — kept in shared for topic windows.
 */
export function cosineSimilarity01(
  a: ArrayLike<number> | Float32Array,
  b: ArrayLike<number> | Float32Array
): number | null {
  const lenA = a.length
  const lenB = b.length
  if (lenA === 0 || lenB === 0 || lenA !== lenB) return null
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < lenA; i += 1) {
    const av = Number(a[i] ?? 0)
    const bv = Number(b[i] ?? 0)
    dot += av * bv
    normA += av * av
    normB += bv * bv
  }
  if (normA === 0 || normB === 0) return null
  const cos = dot / (Math.sqrt(normA) * Math.sqrt(normB))
  return Math.min(1, Math.max(0, cos))
}

export function toFloat32Array(vector: Float32Array | number[]): Float32Array {
  return vector instanceof Float32Array ? vector : Float32Array.from(vector)
}

export function isClassifiedTaxonomyId(id: TopicTaxonomyId): id is SermonTopicTaxonomyId {
  return id !== 'UNCLASSIFIED' && (SERMON_TOPIC_TAXONOMY_IDS as readonly string[]).includes(id)
}
