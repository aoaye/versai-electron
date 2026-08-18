/* eslint-disable @typescript-eslint/explicit-function-return-type */
/**
 * One-shot generator for English book alias seed data (VRS-111).
 * Source: former CANONICAL_BOOKS in bibleIO.ts and getBookAbbreviation array in bibleRepository.ts.
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const outPath = join(__dirname, '../src/db/data/book-aliases-en.json')

const ABBREVIATIONS = [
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

const CANONICAL_BOOKS = [
  { number: 1, name: 'Genesis', code: 'GEN', aliases: ['gen', 'genesis', 'ge', 'gn'] },
  { number: 2, name: 'Exodus', code: 'EXO', aliases: ['ex', 'exo', 'exodus', 'exod'] },
  { number: 3, name: 'Leviticus', code: 'LEV', aliases: ['lev', 'leviticus', 'le', 'lv'] },
  { number: 4, name: 'Numbers', code: 'NUM', aliases: ['num', 'numbers', 'nu', 'nm', 'nb'] },
  {
    number: 5,
    name: 'Deuteronomy',
    code: 'DEU',
    aliases: ['deu', 'deuteronomy', 'dt', 'de', 'deut']
  },
  { number: 6, name: 'Joshua', code: 'JOS', aliases: ['jos', 'joshua', 'josh', 'js'] },
  { number: 7, name: 'Judges', code: 'JDG', aliases: ['jdg', 'judges', 'judg', 'jg'] },
  { number: 8, name: 'Ruth', code: 'RUT', aliases: ['rut', 'ruth', 'ru', 'rth'] },
  {
    number: 9,
    name: '1 Samuel',
    code: '1SA',
    aliases: ['1sa', '1 samuel', '1sam', '1s', 'i samuel', 'i sam', 'i sam.']
  },
  {
    number: 10,
    name: '2 Samuel',
    code: '2SA',
    aliases: ['2sa', '2 samuel', '2sam', '2s', 'ii samuel', 'ii sam', 'ii sam.']
  },
  {
    number: 11,
    name: '1 Kings',
    code: '1KI',
    aliases: ['1ki', '1 kings', '1king', '1k', 'i kings', 'i ki', 'i kings.']
  },
  {
    number: 12,
    name: '2 Kings',
    code: '2KI',
    aliases: ['2ki', '2 kings', '2king', '2k', 'ii kings', 'ii ki', 'ii kings.']
  },
  {
    number: 13,
    name: '1 Chronicles',
    code: '1CH',
    aliases: ['1ch', '1 chronicles', '1chron', '1chr', 'i chronicles', 'i chr']
  },
  {
    number: 14,
    name: '2 Chronicles',
    code: '2CH',
    aliases: ['2ch', '2 chronicles', '2chron', '2chr', 'ii chronicles', 'ii chr']
  },
  { number: 15, name: 'Ezra', code: 'EZR', aliases: ['ezr', 'ezra', 'ez'] },
  { number: 16, name: 'Nehemiah', code: 'NEH', aliases: ['neh', 'nehemiah', 'ne'] },
  { number: 17, name: 'Esther', code: 'EST', aliases: ['est', 'esther', 'es'] },
  { number: 18, name: 'Job', code: 'JOB', aliases: ['job', 'jb'] },
  { number: 19, name: 'Psalms', code: 'PSA', aliases: ['psa', 'psalms', 'ps', 'psalm', 'pss'] },
  { number: 20, name: 'Proverbs', code: 'PRO', aliases: ['pro', 'proverbs', 'pr', 'prov'] },
  {
    number: 21,
    name: 'Ecclesiastes',
    code: 'ECC',
    aliases: ['ecc', 'ecclesiastes', 'ec', 'eccle']
  },
  {
    number: 22,
    name: 'Song of Solomon',
    code: 'SNG',
    aliases: ['sng', 'song of solomon', 'song', 'songs', 'canticles', 'song of songs']
  },
  { number: 23, name: 'Isaiah', code: 'ISA', aliases: ['isa', 'isaiah', 'is'] },
  { number: 24, name: 'Jeremiah', code: 'JER', aliases: ['jer', 'jeremiah', 'je', 'jr'] },
  {
    number: 25,
    name: 'Lamentations',
    code: 'LAM',
    aliases: ['lam', 'lamentations', 'la', 'lamer']
  },
  { number: 26, name: 'Ezekiel', code: 'EZK', aliases: ['ezk', 'ezekiel', 'eze', 'ek'] },
  { number: 27, name: 'Daniel', code: 'DAN', aliases: ['dan', 'daniel', 'dn', 'dl'] },
  { number: 28, name: 'Hosea', code: 'HOS', aliases: ['hos', 'hosea', 'ho'] },
  { number: 29, name: 'Joel', code: 'JOL', aliases: ['jol', 'joel', 'jl', 'joe'] },
  { number: 30, name: 'Amos', code: 'AMO', aliases: ['amo', 'amos', 'am'] },
  { number: 31, name: 'Obadiah', code: 'OBD', aliases: ['obd', 'obadiah', 'ob', 'oba'] },
  { number: 32, name: 'Jonah', code: 'JON', aliases: ['jon', 'jonah', 'jh'] },
  { number: 33, name: 'Micah', code: 'MIC', aliases: ['mic', 'micah', 'mi', 'mc'] },
  { number: 34, name: 'Nahum', code: 'NAH', aliases: ['nah', 'nahum', 'na', 'nm'] },
  { number: 35, name: 'Habakkuk', code: 'HAB', aliases: ['hab', 'habakkuk', 'hb', 'habk'] },
  { number: 36, name: 'Zephaniah', code: 'ZEP', aliases: ['zep', 'zephaniah', 'zp', 'zeph'] },
  { number: 37, name: 'Haggai', code: 'HAG', aliases: ['hag', 'haggai', 'hg'] },
  { number: 38, name: 'Zechariah', code: 'ZEC', aliases: ['zec', 'zechariah', 'zc'] },
  { number: 39, name: 'Malachi', code: 'MAL', aliases: ['mal', 'malachi', 'ml'] },
  { number: 40, name: 'Matthew', code: 'MAT', aliases: ['mat', 'matthew', 'mt'] },
  { number: 41, name: 'Mark', code: 'MRK', aliases: ['mrk', 'mark', 'mk'] },
  { number: 42, name: 'Luke', code: 'LUK', aliases: ['luk', 'luke', 'lk'] },
  { number: 43, name: 'John', code: 'JHN', aliases: ['jhn', 'john', 'jn'] },
  { number: 44, name: 'Acts', code: 'ACT', aliases: ['act', 'acts', 'ac'] },
  { number: 45, name: 'Romans', code: 'ROM', aliases: ['rom', 'romans', 'ro', 'rm'] },
  {
    number: 46,
    name: '1 Corinthians',
    code: '1CO',
    aliases: ['1co', '1 corinthians', '1cor', 'i corinthians', 'i cor']
  },
  {
    number: 47,
    name: '2 Corinthians',
    code: '2CO',
    aliases: ['2co', '2 corinthians', '2cor', 'ii corinthians', 'ii cor']
  },
  { number: 48, name: 'Galatians', code: 'GAL', aliases: ['gal', 'galatians', 'ga'] },
  { number: 49, name: 'Ephesians', code: 'EPH', aliases: ['eph', 'ephesians', 'ep'] },
  { number: 50, name: 'Philippians', code: 'PHP', aliases: ['php', 'philippians', 'phil', 'pp'] },
  { number: 51, name: 'Colossians', code: 'COL', aliases: ['col', 'colossians', 'co'] },
  {
    number: 52,
    name: '1 Thessalonians',
    code: '1TH',
    aliases: ['1th', '1 thessalonians', '1thess', '1thes', 'i thessalonians']
  },
  {
    number: 53,
    name: '2 Thessalonians',
    code: '2TH',
    aliases: ['2th', '2 thessalonians', '2thess', '2thes', 'ii thessalonians']
  },
  {
    number: 54,
    name: '1 Timothy',
    code: '1TI',
    aliases: ['1ti', '1 timothy', '1tim', 'i timothy', 'i tim']
  },
  {
    number: 55,
    name: '2 Timothy',
    code: '2TI',
    aliases: ['2ti', '2 timothy', '2tim', 'ii timothy', 'ii tim']
  },
  { number: 56, name: 'Titus', code: 'TIT', aliases: ['tit', 'titus', 'ti'] },
  { number: 57, name: 'Philemon', code: 'PHM', aliases: ['phm', 'philemon', 'pm'] },
  { number: 58, name: 'Hebrews', code: 'HEB', aliases: ['heb', 'hebrews', 'he'] },
  { number: 59, name: 'James', code: 'JAS', aliases: ['jas', 'james', 'jm', 'jas.'] },
  {
    number: 60,
    name: '1 Peter',
    code: '1PE',
    aliases: ['1pe', '1 peter', '1pet', 'i peter', 'i pet']
  },
  {
    number: 61,
    name: '2 Peter',
    code: '2PE',
    aliases: ['2pe', '2 peter', '2pet', 'ii peter', 'ii pet']
  },
  { number: 62, name: '1 John', code: '1JN', aliases: ['1jn', '1 john', '1j', 'i john', 'i jn'] },
  { number: 63, name: '2 John', code: '2JN', aliases: ['2jn', '2 john', '2j', 'ii john', 'ii jn'] },
  {
    number: 64,
    name: '3 John',
    code: '3JN',
    aliases: ['3jn', '3 john', '3j', 'iii john', 'iii jn']
  },
  { number: 65, name: 'Jude', code: 'JUD', aliases: ['jud', 'jude', 'jd'] },
  {
    number: 66,
    name: 'Revelation',
    code: 'REV',
    aliases: ['rev', 'revelation', 're', 'rev.', 'apocalypse']
  }
]

function normalizeBookAlias(input) {
  return input.trim().toLowerCase().replace(/\s+/g, ' ')
}

const ORDINAL_PATTERN = /^(?:\d+|i{1,3}|iv|v|vi{0,3}|ix|x)\s/i

function classifyAlias(alias, book) {
  if (alias === book.name) return 'DISPLAY_NAME'
  if (alias === book.code || alias.toLowerCase() === book.code.toLowerCase()) return 'ABBREVIATION'
  const lower = alias.toLowerCase()
  if (ORDINAL_PATTERN.test(lower)) return 'ORDINAL_FORM'
  if (/^(i{1,3}|ii|iii)\s/.test(lower)) return 'ORDINAL_FORM'
  if (/^\d/.test(lower) && /\s/.test(lower)) return 'ORDINAL_FORM'
  if (alias.length <= 3 && alias === alias.toUpperCase()) return 'ABBREVIATION'
  return 'COMMON_VARIANT'
}

const rows = []
const seen = new Set()

function addRow(bookId, alias, kind) {
  const normalised = normalizeBookAlias(alias)
  const key = `en:${normalised}`
  if (seen.has(key)) return // first book wins (e.g. NUM keeps "nm" before NAH)
  seen.add(key)
  const id = `book-alias-en-${bookId}-${normalised.replace(/[^a-z0-9]+/g, '-')}`
  rows.push({
    id,
    bookId,
    languageTag: 'en',
    alias,
    normalisedAlias: normalised,
    aliasKind: kind
  })
}

for (const book of CANONICAL_BOOKS) {
  addRow(book.code, book.name, 'DISPLAY_NAME')
  addRow(book.code, book.code, 'ABBREVIATION')
  const abbrev = ABBREVIATIONS[book.number - 1]
  if (abbrev && abbrev !== book.code) {
    addRow(book.code, abbrev, 'ABBREVIATION')
  }
  for (const alias of book.aliases) {
    addRow(book.code, alias, classifyAlias(alias, book))
  }
}

const output = {
  provenance:
    'Migrated from VersAI CANONICAL_BOOKS (bibleIO.ts) and getBookAbbreviation (bibleRepository.ts). English Protestant canon only.',
  aliases: rows.sort(
    (a, b) => a.bookId.localeCompare(b.bookId) || a.normalisedAlias.localeCompare(b.normalisedAlias)
  )
}

writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`)
console.log(`Wrote ${rows.length} aliases to ${outPath}`)
