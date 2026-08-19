import type { EmbeddingRole, PrefixConvention } from './types'

export function applyEmbeddingPrefix(
  text: string,
  role: EmbeddingRole,
  convention: PrefixConvention
): string {
  const trimmed = text.trim()
  if (!trimmed) {
    return trimmed
  }

  switch (convention) {
    case 'none':
      return trimmed
    case 'e5-asymmetric':
      return role === 'query' ? `query: ${trimmed}` : `passage: ${trimmed}`
    case 'e5-symmetric':
      return `query: ${trimmed}`
    case 'bge-query':
      return role === 'query'
        ? `Represent this sentence for searching relevant passages: ${trimmed}`
        : trimmed
    case 'gemma-retrieval':
      return role === 'query'
        ? `task: search result | query: ${trimmed}`
        : `title: none | text: ${trimmed}`
    default: {
      const exhaustive: never = convention
      return exhaustive
    }
  }
}
