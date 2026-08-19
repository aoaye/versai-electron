import { generateChunks } from './chunkGenerator'
import { normalizeVerseText } from '../../shared/textNormalization'
import { segmentWords } from '../../shared/textSegmenter'
import type { RetrievalChunk, VerseRecord } from '../../shared/retrieval/types'

/**
 * Production FULL_VERSE chunk source. Delegates to generateChunks so VRS-126
 * does not keep a second FULL_VERSE implementation.
 */
export function buildFullVerseChunks(verses: readonly VerseRecord[]): RetrievalChunk[] {
  return generateChunks(verses, { types: ['FULL_VERSE'] })
}

/** Query-side preparation shared with index-time normalisation. */
export function prepareQueryText(query: string, languageTag?: string | null): string {
  void segmentWords(query, languageTag)
  return normalizeVerseText(query)
}
