const CANONICAL_VERSE_PATTERN = /^[A-Z0-9]{2,3}\.\d+\.\d+$/

export function isCanonicalVerseId(value: string): boolean {
  return CANONICAL_VERSE_PATTERN.test(value)
}

export function parseCanonicalVerseId(
  value: string
): { bookId: string; chapter: number; verse: number } | null {
  if (!isCanonicalVerseId(value)) {
    return null
  }
  const [bookId, chapterText, verseText] = value.split('.')
  const chapter = Number(chapterText)
  const verse = Number(verseText)
  if (
    !bookId ||
    !Number.isInteger(chapter) ||
    !Number.isInteger(verse) ||
    chapter < 1 ||
    verse < 1
  ) {
    return null
  }
  return { bookId, chapter, verse }
}

export function formatCanonicalVerseId(bookId: string, chapter: number, verse: number): string {
  return `${bookId}.${chapter}.${verse}`
}
