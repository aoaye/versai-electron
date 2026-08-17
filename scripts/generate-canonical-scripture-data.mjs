/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * Generates checked-in canonical scripture reference data for VRS-107.
 *
 * Protestant verse counts sourced from bkuhl/bible-verse-counts-per-chapter (KJV numbering,
 * 31,102 verses). USFM book codes align with src/main/bibleIO.ts CANONICAL_BOOKS.
 * Deuterocanon / Orthodox book metadata uses standard USFM identifiers and published chapter counts.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const outDir = join(__dirname, '../src/db/data')

const PROTESTANT_BOOKS = [
  { code: 'GEN', testament: 'OT', chapters: 50 },
  { code: 'EXO', testament: 'OT', chapters: 40 },
  { code: 'LEV', testament: 'OT', chapters: 27 },
  { code: 'NUM', testament: 'OT', chapters: 36 },
  { code: 'DEU', testament: 'OT', chapters: 34 },
  { code: 'JOS', testament: 'OT', chapters: 24 },
  { code: 'JDG', testament: 'OT', chapters: 21 },
  { code: 'RUT', testament: 'OT', chapters: 4 },
  { code: '1SA', testament: 'OT', chapters: 31 },
  { code: '2SA', testament: 'OT', chapters: 24 },
  { code: '1KI', testament: 'OT', chapters: 22 },
  { code: '2KI', testament: 'OT', chapters: 25 },
  { code: '1CH', testament: 'OT', chapters: 29 },
  { code: '2CH', testament: 'OT', chapters: 36 },
  { code: 'EZR', testament: 'OT', chapters: 10 },
  { code: 'NEH', testament: 'OT', chapters: 13 },
  { code: 'EST', testament: 'OT', chapters: 10 },
  { code: 'JOB', testament: 'OT', chapters: 42 },
  { code: 'PSA', testament: 'OT', chapters: 150 },
  { code: 'PRO', testament: 'OT', chapters: 31 },
  { code: 'ECC', testament: 'OT', chapters: 12 },
  { code: 'SNG', testament: 'OT', chapters: 8 },
  { code: 'ISA', testament: 'OT', chapters: 66 },
  { code: 'JER', testament: 'OT', chapters: 52 },
  { code: 'LAM', testament: 'OT', chapters: 5 },
  { code: 'EZK', testament: 'OT', chapters: 48 },
  { code: 'DAN', testament: 'OT', chapters: 12 },
  { code: 'HOS', testament: 'OT', chapters: 14 },
  { code: 'JOL', testament: 'OT', chapters: 3 },
  { code: 'AMO', testament: 'OT', chapters: 9 },
  { code: 'OBD', testament: 'OT', chapters: 1 },
  { code: 'JON', testament: 'OT', chapters: 4 },
  { code: 'MIC', testament: 'OT', chapters: 7 },
  { code: 'NAH', testament: 'OT', chapters: 3 },
  { code: 'HAB', testament: 'OT', chapters: 3 },
  { code: 'ZEP', testament: 'OT', chapters: 3 },
  { code: 'HAG', testament: 'OT', chapters: 2 },
  { code: 'ZEC', testament: 'OT', chapters: 14 },
  { code: 'MAL', testament: 'OT', chapters: 4 },
  { code: 'MAT', testament: 'NT', chapters: 28 },
  { code: 'MRK', testament: 'NT', chapters: 16 },
  { code: 'LUK', testament: 'NT', chapters: 24 },
  { code: 'JHN', testament: 'NT', chapters: 21 },
  { code: 'ACT', testament: 'NT', chapters: 28 },
  { code: 'ROM', testament: 'NT', chapters: 16 },
  { code: '1CO', testament: 'NT', chapters: 16 },
  { code: '2CO', testament: 'NT', chapters: 13 },
  { code: 'GAL', testament: 'NT', chapters: 6 },
  { code: 'EPH', testament: 'NT', chapters: 6 },
  { code: 'PHP', testament: 'NT', chapters: 4 },
  { code: 'COL', testament: 'NT', chapters: 4 },
  { code: '1TH', testament: 'NT', chapters: 5 },
  { code: '2TH', testament: 'NT', chapters: 3 },
  { code: '1TI', testament: 'NT', chapters: 6 },
  { code: '2TI', testament: 'NT', chapters: 4 },
  { code: 'TIT', testament: 'NT', chapters: 3 },
  { code: 'PHM', testament: 'NT', chapters: 1 },
  { code: 'HEB', testament: 'NT', chapters: 13 },
  { code: 'JAS', testament: 'NT', chapters: 5 },
  { code: '1PE', testament: 'NT', chapters: 5 },
  { code: '2PE', testament: 'NT', chapters: 3 },
  { code: '1JN', testament: 'NT', chapters: 5 },
  { code: '2JN', testament: 'NT', chapters: 1 },
  { code: '3JN', testament: 'NT', chapters: 1 },
  { code: 'JUD', testament: 'NT', chapters: 1 },
  { code: 'REV', testament: 'NT', chapters: 22 }
]

/** Catholic deuterocanon and Orthodox additions (metadata only in VRS-107). */
const EXTRA_CANON_BOOKS = [
  { code: 'TOB', testament: 'OT', chapters: 14, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: 'JDT', testament: 'OT', chapters: 16, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: 'WIS', testament: 'OT', chapters: 19, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: 'SIR', testament: 'OT', chapters: 51, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: 'BAR', testament: 'OT', chapters: 6, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: '1MA', testament: 'OT', chapters: 16, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: '2MA', testament: 'OT', chapters: 15, canons: ['CATHOLIC', 'EASTERN_ORTHODOX'] },
  { code: '1ES', testament: 'OT', chapters: 9, canons: ['EASTERN_ORTHODOX'] },
  { code: 'MAN', testament: 'OT', chapters: 1, canons: ['EASTERN_ORTHODOX'] },
  { code: '3MA', testament: 'OT', chapters: 7, canons: ['EASTERN_ORTHODOX'] },
  { code: 'PS2', testament: 'OT', chapters: 1, canons: ['EASTERN_ORTHODOX'] }
]

/** Map bkuhl abbreviations to USFM codes (same order as PROTESTANT_BOOKS). */
const BKUHL_TO_USFM = [
  'GEN',
  'EXO',
  'LEV',
  'NUM',
  'DEU',
  'JOS',
  'JDG',
  'RUT',
  '1SA',
  '2SA',
  '1KI',
  '2KI',
  '1CH',
  '2CH',
  'EZR',
  'NEH',
  'EST',
  'JOB',
  'PSA',
  'PRO',
  'ECC',
  'SNG',
  'ISA',
  'JER',
  'LAM',
  'EZK',
  'DAN',
  'HOS',
  'JOL',
  'AMO',
  'OBD',
  'JON',
  'MIC',
  'NAH',
  'HAB',
  'ZEP',
  'HAG',
  'ZEC',
  'MAL',
  'MAT',
  'MRK',
  'LUK',
  'JHN',
  'ACT',
  'ROM',
  '1CO',
  '2CO',
  'GAL',
  'EPH',
  'PHP',
  'COL',
  '1TH',
  '2TH',
  '1TI',
  '2TI',
  'TIT',
  'PHM',
  'HEB',
  'JAS',
  '1PE',
  '2PE',
  '1JN',
  '2JN',
  '3JN',
  'JUD',
  'REV'
]

async function fetchVerseCounts() {
  const res = await fetch(
    'https://raw.githubusercontent.com/bkuhl/bible-verse-counts-per-chapter/master/bible.json'
  )
  if (!res.ok) throw new Error(`Failed to fetch verse counts: ${res.status}`)
  return res.json()
}

function buildCanonicalVerses(verseCountsByBook) {
  const verses = []
  let ordinal = 1

  for (let i = 0; i < verseCountsByBook.length; i++) {
    const bookCode = BKUHL_TO_USFM[i]
    const book = verseCountsByBook[i]
    for (const chapterEntry of book.chapters) {
      const chapter = parseInt(chapterEntry.chapter, 10)
      const verseCount = parseInt(chapterEntry.verses, 10)
      for (let verse = 1; verse <= verseCount; verse++) {
        verses.push({
          id: `${bookCode}.${chapter}.${verse}`,
          bookId: bookCode,
          chapter,
          verse,
          ordinal
        })
        ordinal++
      }
    }
  }

  return verses
}

function buildCanonBooks() {
  const entries = []

  PROTESTANT_BOOKS.forEach((book, index) => {
    entries.push({ canonId: 'PROTESTANT', bookId: book.code, position: index + 1 })
    entries.push({ canonId: 'CATHOLIC', bookId: book.code, position: index + 1 })
    entries.push({ canonId: 'EASTERN_ORTHODOX', bookId: book.code, position: index + 1 })
  })

  let catholicPosition = PROTESTANT_BOOKS.length
  let orthodoxPosition = PROTESTANT_BOOKS.length

  for (const extra of EXTRA_CANON_BOOKS) {
    if (extra.canons.includes('CATHOLIC')) {
      catholicPosition++
      entries.push({ canonId: 'CATHOLIC', bookId: extra.code, position: catholicPosition })
    }
    if (extra.canons.includes('EASTERN_ORTHODOX')) {
      orthodoxPosition++
      entries.push({ canonId: 'EASTERN_ORTHODOX', bookId: extra.code, position: orthodoxPosition })
    }
  }

  return entries
}

async function main() {
  const verseCounts = await fetchVerseCounts()
  if (verseCounts.length !== 66) {
    throw new Error(`Expected 66 Protestant books, got ${verseCounts.length}`)
  }

  const canonicalVerses = buildCanonicalVerses(verseCounts)
  const books = [
    ...PROTESTANT_BOOKS.map(({ code, testament, chapters }) => ({
      id: code,
      testament,
      chapterCount: chapters
    })),
    ...EXTRA_CANON_BOOKS.map(({ code, testament, chapters }) => ({
      id: code,
      testament,
      chapterCount: chapters
    }))
  ]

  const canons = [
    { id: 'PROTESTANT', name: 'Protestant' },
    { id: 'CATHOLIC', name: 'Catholic' },
    { id: 'EASTERN_ORTHODOX', name: 'Eastern Orthodox' }
  ]

  const canonBooks = buildCanonBooks()

  const manifest = {
    provenance:
      'Protestant verse counts from bkuhl/bible-verse-counts-per-chapter (KJV numbering). USFM book codes from VersAI CANONICAL_BOOKS / ubsicap USFM.',
    generatedAt: new Date().toISOString(),
    counts: {
      canons: canons.length,
      books: books.length,
      canonBooks: canonBooks.length,
      canonicalVerses: canonicalVerses.length,
      protestantBooks: PROTESTANT_BOOKS.length,
      extraBooks: EXTRA_CANON_BOOKS.length
    },
    sampleVerseIds: ['GEN.1.1', 'JHN.3.16', 'REV.22.21'],
    ordinalRange: { min: 1, max: canonicalVerses.length }
  }

  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  writeFileSync(join(outDir, 'canons.json'), JSON.stringify(canons, null, 2) + '\n')
  writeFileSync(join(outDir, 'books.json'), JSON.stringify(books, null, 2) + '\n')
  writeFileSync(join(outDir, 'canon-books.json'), JSON.stringify(canonBooks, null, 2) + '\n')
  writeFileSync(
    join(outDir, 'canonical-verses.json'),
    JSON.stringify(canonicalVerses, null, 2) + '\n'
  )

  console.log('Wrote canonical scripture data to', outDir)
  console.log(JSON.stringify(manifest.counts, null, 2))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
