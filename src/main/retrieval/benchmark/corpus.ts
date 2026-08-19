import { readFileSync } from 'node:fs'
import type { VerseRecord } from '../../../shared/retrieval/types'
import { amplifyVerseText } from './amplifier'

export type PivotId = 'WEB' | 'KJV' | 'PARA'

interface CorpusVerse {
  canonicalVerseId: string
  web: string
  kjv?: string
}

interface PivotCorpusFile {
  verses: CorpusVerse[]
}

export function loadPivotCorpus(filePath: string): CorpusVerse[] {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as PivotCorpusFile
  if (!Array.isArray(parsed.verses)) {
    throw new Error(`Pivot corpus at ${filePath} is missing verses`)
  }
  return parsed.verses
}

export function versesForPivot(corpus: readonly CorpusVerse[], pivotId: PivotId): VerseRecord[] {
  const verses: VerseRecord[] = []
  for (const row of corpus) {
    if (pivotId === 'KJV' && !row.kjv) {
      continue
    }
    const rawText =
      pivotId === 'WEB' ? row.web : pivotId === 'KJV' ? (row.kjv ?? '') : amplifyVerseText(row.web)
    verses.push({
      canonicalVerseId: row.canonicalVerseId,
      rawText,
      pivotId,
      languageTag: 'en'
    })
  }
  return verses
}

export function versesForPivots(
  corpus: readonly CorpusVerse[],
  pivotIds: readonly PivotId[]
): VerseRecord[] {
  return pivotIds.flatMap((pivotId) => versesForPivot(corpus, pivotId))
}
