import type { ScriptureVerseInfo } from '../shared/types'
import {
  getBookAbbreviationForNumber,
  getBookDisplayNameForNumber
} from './repositories/bookAliasRepository'

export interface BibleVerseDisplayRow {
  id: string
  translationId: string
  bookNumber: number
  chapter: number
  verse: number
  text: string
}

export function mapBibleVerse(row: BibleVerseDisplayRow, languageTag = 'en'): ScriptureVerseInfo {
  return {
    id: row.id,
    translationId: row.translationId,
    bookNumber: row.bookNumber,
    bookName: getBookDisplayNameForNumber(row.bookNumber, languageTag),
    bookAbbreviation: getBookAbbreviationForNumber(row.bookNumber, languageTag),
    chapter: row.chapter,
    verse: row.verse,
    text: row.text
  }
}
