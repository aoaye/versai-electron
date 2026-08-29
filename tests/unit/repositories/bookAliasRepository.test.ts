import {
  resolveBookAlias,
  resetBookAliasCaches,
  getBookAbbreviationForNumber,
  getBookDisplayNameForNumber
} from '../../../src/db/repositories/bookAliasRepository'
import { bookAliases } from '../../../src/db/schema'
import { normalizeBookAlias } from '../../../src/shared/bookAliasNormalization'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

/** Former CANONICAL_BOOKS entries — regression snapshot for VRS-111 migration. */
const LEGACY_CANONICAL_BOOKS = [
  { code: 'GEN', aliases: ['gen', 'genesis', 'ge', 'gn'], name: 'Genesis' },
  { code: 'EXO', aliases: ['ex', 'exo', 'exodus', 'exod'], name: 'Exodus' },
  { code: 'LEV', aliases: ['lev', 'leviticus', 'le', 'lv'], name: 'Leviticus' },
  { code: 'NUM', aliases: ['num', 'numbers', 'nu', 'nm', 'nb'], name: 'Numbers' },
  { code: 'DEU', aliases: ['deu', 'deuteronomy', 'dt', 'de', 'deut'], name: 'Deuteronomy' },
  { code: 'JOS', aliases: ['jos', 'joshua', 'josh', 'js'], name: 'Joshua' },
  { code: 'JDG', aliases: ['jdg', 'judges', 'judg', 'jg'], name: 'Judges' },
  { code: 'RUT', aliases: ['rut', 'ruth', 'ru', 'rth'], name: 'Ruth' },
  {
    code: '1SA',
    aliases: ['1sa', '1 samuel', '1sam', '1s', 'i samuel', 'i sam', 'i sam.'],
    name: '1 Samuel'
  },
  {
    code: '2SA',
    aliases: ['2sa', '2 samuel', '2sam', '2s', 'ii samuel', 'ii sam', 'ii sam.'],
    name: '2 Samuel'
  },
  {
    code: '1KI',
    aliases: ['1ki', '1 kings', '1king', '1k', 'i kings', 'i ki', 'i kings.'],
    name: '1 Kings'
  },
  {
    code: '2KI',
    aliases: ['2ki', '2 kings', '2king', '2k', 'ii kings', 'ii ki', 'ii kings.'],
    name: '2 Kings'
  },
  {
    code: '1CH',
    aliases: ['1ch', '1 chronicles', '1chron', '1chr', 'i chronicles', 'i chr'],
    name: '1 Chronicles'
  },
  {
    code: '2CH',
    aliases: ['2ch', '2 chronicles', '2chron', '2chr', 'ii chronicles', 'ii chr'],
    name: '2 Chronicles'
  },
  { code: 'EZR', aliases: ['ezr', 'ezra', 'ez'], name: 'Ezra' },
  { code: 'NEH', aliases: ['neh', 'nehemiah', 'ne'], name: 'Nehemiah' },
  { code: 'EST', aliases: ['est', 'esther', 'es'], name: 'Esther' },
  { code: 'JOB', aliases: ['job', 'jb'], name: 'Job' },
  { code: 'PSA', aliases: ['psa', 'psalms', 'ps', 'psalm', 'pss'], name: 'Psalms' },
  { code: 'PRO', aliases: ['pro', 'proverbs', 'pr', 'prov'], name: 'Proverbs' },
  { code: 'ECC', aliases: ['ecc', 'ecclesiastes', 'ec', 'eccle'], name: 'Ecclesiastes' },
  {
    code: 'SNG',
    aliases: ['sng', 'song of solomon', 'song', 'songs', 'canticles', 'song of songs'],
    name: 'Song of Solomon'
  },
  { code: 'ISA', aliases: ['isa', 'isaiah', 'is'], name: 'Isaiah' },
  { code: 'JER', aliases: ['jer', 'jeremiah', 'je', 'jr'], name: 'Jeremiah' },
  { code: 'LAM', aliases: ['lam', 'lamentations', 'la', 'lamer'], name: 'Lamentations' },
  { code: 'EZK', aliases: ['ezk', 'ezekiel', 'eze', 'ek'], name: 'Ezekiel' },
  { code: 'DAN', aliases: ['dan', 'daniel', 'dn', 'dl'], name: 'Daniel' },
  { code: 'HOS', aliases: ['hos', 'hosea', 'ho'], name: 'Hosea' },
  { code: 'JOL', aliases: ['jol', 'joel', 'jl', 'joe'], name: 'Joel' },
  { code: 'AMO', aliases: ['amo', 'amos', 'am'], name: 'Amos' },
  { code: 'OBD', aliases: ['obd', 'obadiah', 'ob', 'oba'], name: 'Obadiah' },
  { code: 'JON', aliases: ['jon', 'jonah', 'jh'], name: 'Jonah' },
  { code: 'MIC', aliases: ['mic', 'micah', 'mi', 'mc'], name: 'Micah' },
  { code: 'NAH', aliases: ['nah', 'nahum', 'na', 'nm'], name: 'Nahum' },
  { code: 'HAB', aliases: ['hab', 'habakkuk', 'hb', 'habk'], name: 'Habakkuk' },
  { code: 'ZEP', aliases: ['zep', 'zephaniah', 'zp', 'zeph'], name: 'Zephaniah' },
  { code: 'HAG', aliases: ['hag', 'haggai', 'hg'], name: 'Haggai' },
  { code: 'ZEC', aliases: ['zec', 'zechariah', 'zc'], name: 'Zechariah' },
  { code: 'MAL', aliases: ['mal', 'malachi', 'ml'], name: 'Malachi' },
  { code: 'MAT', aliases: ['mat', 'matthew', 'mt'], name: 'Matthew' },
  { code: 'MRK', aliases: ['mrk', 'mark', 'mk'], name: 'Mark' },
  { code: 'LUK', aliases: ['luk', 'luke', 'lk'], name: 'Luke' },
  { code: 'JHN', aliases: ['jhn', 'john', 'jn'], name: 'John' },
  { code: 'ACT', aliases: ['act', 'acts', 'ac'], name: 'Acts' },
  { code: 'ROM', aliases: ['rom', 'romans', 'ro', 'rm'], name: 'Romans' },
  {
    code: '1CO',
    aliases: ['1co', '1 corinthians', '1cor', 'i corinthians', 'i cor'],
    name: '1 Corinthians'
  },
  {
    code: '2CO',
    aliases: ['2co', '2 corinthians', '2cor', 'ii corinthians', 'ii cor'],
    name: '2 Corinthians'
  },
  { code: 'GAL', aliases: ['gal', 'galatians', 'ga'], name: 'Galatians' },
  { code: 'EPH', aliases: ['eph', 'ephesians', 'ep'], name: 'Ephesians' },
  { code: 'PHP', aliases: ['php', 'philippians', 'phil', 'pp'], name: 'Philippians' },
  { code: 'COL', aliases: ['col', 'colossians', 'co'], name: 'Colossians' },
  {
    code: '1TH',
    aliases: ['1th', '1 thessalonians', '1thess', '1thes', 'i thessalonians'],
    name: '1 Thessalonians'
  },
  {
    code: '2TH',
    aliases: ['2th', '2 thessalonians', '2thess', '2thes', 'ii thessalonians'],
    name: '2 Thessalonians'
  },
  { code: '1TI', aliases: ['1ti', '1 timothy', '1tim', 'i timothy', 'i tim'], name: '1 Timothy' },
  { code: '2TI', aliases: ['2ti', '2 timothy', '2tim', 'ii timothy', 'ii tim'], name: '2 Timothy' },
  { code: 'TIT', aliases: ['tit', 'titus', 'ti'], name: 'Titus' },
  { code: 'PHM', aliases: ['phm', 'philemon', 'pm'], name: 'Philemon' },
  { code: 'HEB', aliases: ['heb', 'hebrews', 'he'], name: 'Hebrews' },
  { code: 'JAS', aliases: ['jas', 'james', 'jm', 'jas.'], name: 'James' },
  { code: '1PE', aliases: ['1pe', '1 peter', '1pet', 'i peter', 'i pet'], name: '1 Peter' },
  { code: '2PE', aliases: ['2pe', '2 peter', '2pet', 'ii peter', 'ii pet'], name: '2 Peter' },
  { code: '1JN', aliases: ['1jn', '1 john', '1j', 'i john', 'i jn'], name: '1 John' },
  { code: '2JN', aliases: ['2jn', '2 john', '2j', 'ii john', 'ii jn'], name: '2 John' },
  { code: '3JN', aliases: ['3jn', '3 john', '3j', 'iii john', 'iii jn'], name: '3 John' },
  { code: 'JUD', aliases: ['jud', 'jude', 'jd'], name: 'Jude' },
  { code: 'REV', aliases: ['rev', 'revelation', 're', 'rev.', 'apocalypse'], name: 'Revelation' }
]

function legacyResolveBookId(identifier: string): string | null {
  const clean = identifier.trim().toLowerCase()
  for (const book of LEGACY_CANONICAL_BOOKS) {
    if (
      book.name.toLowerCase() === clean ||
      book.code.toLowerCase() === clean ||
      book.aliases.includes(clean)
    ) {
      return book.code
    }
  }
  return null
}

describe('bookAliasRepository', () => {
  beforeEach(() => {
    createTestDatabase()
    resetBookAliasCaches()
  })

  afterEach(() => {
    closeActiveTestDatabase()
    resetBookAliasCaches()
  })

  it('resolves every former CANONICAL_BOOKS alias the same way as the hardcoded table', () => {
    for (const book of LEGACY_CANONICAL_BOOKS) {
      const identifiers = [book.name, book.code, ...book.aliases]
      for (const identifier of identifiers) {
        const resolved = resolveBookAlias(identifier, 'en')
        expect(resolved?.bookId).toBe(legacyResolveBookId(identifier))
      }
    }
  })

  it('falls back to English aliases when the translation language has no seed rows', () => {
    expect(resolveBookAlias('Gen', 'es')?.bookId).toBe('GEN')
    expect(resolveBookAlias('Gen', 'es')?.bookNumber).toBe(1)
  })

  it('returns null for empty or whitespace-only alias input', () => {
    expect(resolveBookAlias('')).toBeNull()
    expect(resolveBookAlias('   ')).toBeNull()
  })

  it('keeps the legacy first-match winner for the nm alias collision (Numbers, not Nahum)', () => {
    expect(resolveBookAlias('nm', 'en')?.bookId).toBe('NUM')
    expect(legacyResolveBookId('nm')).toBe('NUM')
  })

  it('returns standard three-letter abbreviations by book number', () => {
    expect(getBookAbbreviationForNumber(1)).toBe('GEN')
    expect(getBookAbbreviationForNumber(43)).toBe('JHN')
    expect(getBookAbbreviationForNumber(66)).toBe('REV')
  })

  it('falls back to English abbreviations when the language has no abbreviation rows', () => {
    expect(getBookAbbreviationForNumber(43, 'es')).toBe('JHN')
  })

  it('returns display names by book number with English fallback', () => {
    expect(getBookDisplayNameForNumber(43)).toBe('John')
    expect(getBookDisplayNameForNumber(43, 'es')).toBe('John')
  })

  it('rejects duplicate normalised aliases for the same language', () => {
    expect(normalizeBookAlias('Jn')).toBe(normalizeBookAlias('jn'))

    const db = getDb()
    expect(() =>
      db
        .insert(bookAliases)
        .values({
          id: 'book-alias-test-jn-upper',
          bookId: 'JHN',
          languageTag: 'en',
          alias: 'Jn',
          normalisedAlias: normalizeBookAlias('Jn'),
          aliasKind: 'ABBREVIATION'
        })
        .run()
    ).toThrow()
  })

  it('allows the same alias string in different languages for different books', () => {
    const db = getDb()

    db.insert(bookAliases)
      .values({
        id: 'book-alias-es-gen-exodus',
        bookId: 'EXO',
        languageTag: 'es',
        alias: 'gen',
        normalisedAlias: normalizeBookAlias('gen'),
        aliasKind: 'COMMON_VARIANT'
      })
      .run()

    expect(resolveBookAlias('gen', 'en')?.bookId).toBe('GEN')
    expect(resolveBookAlias('gen', 'es')?.bookId).toBe('EXO')
  })
})
