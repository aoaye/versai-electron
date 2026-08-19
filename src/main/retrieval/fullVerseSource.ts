import { normalizeVerseText, toSearchText } from '../../shared/textNormalization'
import { segmentSentences, segmentWords } from '../../shared/textSegmenter'
import type { RetrievalChunk, VerseRecord } from '../../shared/retrieval/types'

/**
 * Production FULL_VERSE chunk source for retrieval indexing and the VRS-125 harness.
 * VRS-126 extends this with additional chunk types; do not copy this logic into tests.
 */
export function buildFullVerseChunks(verses: readonly VerseRecord[]): RetrievalChunk[] {
  return verses.map((verse) => {
    const sentences = segmentSentences(verse.rawText, verse.languageTag)
    const normalized = normalizeVerseText(verse.rawText)
    return {
      id: `FULL_VERSE:${verse.pivotId}:${verse.canonicalVerseId}`,
      chunkType: 'FULL_VERSE',
      canonicalVerseIds: [verse.canonicalVerseId],
      pivotId: verse.pivotId,
      text: normalized,
      searchText: toSearchText(normalized),
      sentenceCount: sentences.length
    }
  })
}

/** Query-side preparation shared with index-time normalisation. */
export function prepareQueryText(query: string, languageTag?: string | null): string {
  // Keep the VRS-109 word segmenter on the query path so later chunk types cannot drift.
  void segmentWords(query, languageTag)
  return normalizeVerseText(query)
}
