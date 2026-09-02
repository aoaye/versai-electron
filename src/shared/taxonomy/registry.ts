export const TAXONOMY_REGISTRY_VERSION = '1.0.0'

export type TaxonomyKind = 'theme' | 'service_use' | 'media_search'

export interface TaxonomyEntry {
  id: string
  kind: TaxonomyKind
  label: string
  /** Tag name applied to the song on Accept (must stay within user-managed tag namespace). */
  tagName: string
  aliases: string[]
  /** Optional local media search terms when this theme is accepted for reference only. */
  mediaSearchTerms?: string[]
}

export const REGISTERED_TAXONOMY: TaxonomyEntry[] = [
  {
    id: 'theme:worship',
    kind: 'theme',
    label: 'Worship',
    tagName: 'Worship',
    aliases: ['worship', 'adoration', 'praise'],
    mediaSearchTerms: ['worship', 'praise']
  },
  {
    id: 'theme:communion',
    kind: 'theme',
    label: 'Communion',
    tagName: 'Communion',
    aliases: ['communion', 'eucharist', 'lords supper', "lord's supper"],
    mediaSearchTerms: ['communion', 'eucharist']
  },
  {
    id: 'theme:christmas',
    kind: 'theme',
    label: 'Christmas',
    tagName: 'Christmas',
    aliases: ['christmas', 'advent', 'nativity'],
    mediaSearchTerms: ['christmas', 'advent']
  },
  {
    id: 'theme:easter',
    kind: 'theme',
    label: 'Easter',
    tagName: 'Easter',
    aliases: ['easter', 'resurrection', ' risen '],
    mediaSearchTerms: ['easter', 'resurrection']
  },
  {
    id: 'use:call-to-worship',
    kind: 'service_use',
    label: 'Call to worship',
    tagName: 'Call to Worship',
    aliases: ['call to worship', 'opening song']
  },
  {
    id: 'use:response',
    kind: 'service_use',
    label: 'Congregational response',
    tagName: 'Response',
    aliases: ['response', 'refrain', 'audience response']
  },
  {
    id: 'media:background-worship',
    kind: 'media_search',
    label: 'Worship background (search only)',
    tagName: 'Worship Background',
    aliases: ['background worship', 'worship loop'],
    mediaSearchTerms: ['worship background', 'abstract worship']
  }
]

const byId = new Map(REGISTERED_TAXONOMY.map((entry) => [entry.id, entry]))

export function listRegisteredTaxonomyIds(): string[] {
  return REGISTERED_TAXONOMY.map((entry) => entry.id)
}

export function getTaxonomyEntry(id: string): TaxonomyEntry | undefined {
  return byId.get(id)
}

export function tagNameForTaxonomyId(id: string): string | null {
  return byId.get(id)?.tagName ?? null
}

export function normalizeTaxonomyAlias(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function resolveTaxonomyIdFromTagName(tagName: string): string | null {
  const normalized = normalizeTaxonomyAlias(tagName)
  for (const entry of REGISTERED_TAXONOMY) {
    if (normalizeTaxonomyAlias(entry.tagName) === normalized) return entry.id
    if (entry.aliases.some((alias) => normalizeTaxonomyAlias(alias) === normalized)) return entry.id
  }
  return null
}
