import { resolveAliasLanguageTag } from '../shared/bookAliasNormalization'
import {
  parseEmbeddedSpokenReferences,
  parseReferenceQuery,
  parseSpokenReference,
  parseTypedReference,
  type ParsedReference,
  type ReferenceParseResult
} from '../shared/referenceParser'
import type { BookResolver } from '../shared/scriptureReference'
import { resolveBookAlias } from '../db/repositories/bookAliasRepository'

export type ReferenceParseMode = 'typed' | 'spoken' | 'auto'

function aliasResolver(languageTag: string): BookResolver {
  return (bookPart) => {
    const hit = resolveBookAlias(bookPart, languageTag)
    if (!hit) return null
    return {
      bookNumber: hit.bookNumber,
      bookName: hit.displayName,
      bookId: hit.bookId
    }
  }
}

export function parseScriptureReferenceQuery(
  input: string,
  languageTag?: string | null,
  mode: ReferenceParseMode = 'auto'
): ReferenceParseResult {
  const tag = resolveAliasLanguageTag(languageTag)
  const resolveBook = aliasResolver(tag)
  if (mode === 'typed') return parseTypedReference(input, resolveBook)
  if (mode === 'spoken') return parseSpokenReference(input, resolveBook)
  return parseReferenceQuery(input, resolveBook)
}

export function parseEmbeddedScriptureReferences(
  input: string,
  languageTag?: string | null
): ParsedReference[] {
  const tag = resolveAliasLanguageTag(languageTag)
  return parseEmbeddedSpokenReferences(input, aliasResolver(tag))
}
