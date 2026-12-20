import {
  parseReferenceQuery,
  parseSpokenReference,
  parseTypedReference
} from '../../../src/shared/referenceParser'
import type { BookResolver } from '../../../src/shared/scriptureReference'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { parseScriptureReferenceQuery } from '../../../src/main/referenceParserService'
import { resetBookAliasCaches } from '../../../src/db/repositories/bookAliasRepository'

const john = { bookNumber: 43, bookName: 'John', bookId: 'JHN' }
const romans = { bookNumber: 45, bookName: 'Romans', bookId: 'ROM' }
const kings = { bookNumber: 11, bookName: '1 Kings', bookId: '1KI' }
const firstJohn = { bookNumber: 62, bookName: '1 John', bookId: '1JN' }

const books = [john, romans, kings, firstJohn]

const resolveBook: BookResolver = (part) => {
  const needle = part.trim().toLowerCase()
  return books.find((book) => book.bookName.toLowerCase() === needle) ?? null
}

describe('parseTypedReference', () => {
  it('parses John 3:16 to the John 3:16 canonical segment', () => {
    const result = parseTypedReference('John 3:16', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }
    ])
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('parses 1 Kings 11:2-4,7 to expected canonical segments', () => {
    const result = parseTypedReference('1 Kings 11:2-4,7', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['1KI.11.2', '1KI.11.3', '1KI.11.4', '1KI.11.7'])
  })

  it('returns unknown_book with a span instead of a silent wrong book', () => {
    const result = parseTypedReference('Xyzzy 3:16', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('unknown_book')
    expect(result.error.start).toBe(0)
    expect(result.error.end).toBe('Xyzzy'.length)
    expect(result.error.message).toMatch(/Xyzzy/)
  })

  it('returns malformed when the verse spec has no book', () => {
    const result = parseTypedReference('3:16', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
    expect(result.error.end).toBeGreaterThan(result.error.start)
  })

  it('returns malformed for an incomplete verse spec', () => {
    const result = parseTypedReference('John 3:', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
  })

  it('parses 1 John without collapsing to John', () => {
    const result = parseTypedReference('1 John 2:1', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['1JN.2.1'])
  })
})

describe('parseSpokenReference', () => {
  it('parses Romans chapter eight verse twenty-eight', () => {
    const result = parseSpokenReference('Romans chapter eight verse twenty-eight', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['ROM.8.28'])
  })

  it('parses John chapter three verse sixteen', () => {
    const result = parseSpokenReference('John chapter three verse sixteen', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('returns malformed for spoken verse-only input', () => {
    const result = parseSpokenReference('3:16', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
  })

  it('parses successive spoken verses as a comma list, not concatenated digits', () => {
    const result = parseSpokenReference('John three sixteen seventeen', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['JHN.3.16', 'JHN.3.17'])
  })

  it('parses John three sixteen', () => {
    const result = parseSpokenReference('John three sixteen', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('parses Romans eight twenty eight', () => {
    const result = parseSpokenReference('Romans eight twenty eight', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['ROM.8.28'])
  })

  it('parses Romans 8:28 through 31', () => {
    const result = parseSpokenReference('Romans 8:28 through 31', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['ROM.8.28', 'ROM.8.29', 'ROM.8.30', 'ROM.8.31'])
  })

  it('parses Romans chapter eight from verse twenty eight', () => {
    const result = parseSpokenReference('Romans chapter eight from verse twenty eight', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['ROM.8.28'])
  })

  it('returns malformed when a verse is spoken without a chapter', () => {
    const result = parseSpokenReference('John verse sixteen', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
  })

  it('keeps error spans inside the original spoken string after ordinal rewrite', () => {
    const input = 'first John chapter'
    const result = parseSpokenReference(input, resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
    expect(result.error.start).toBeGreaterThanOrEqual(0)
    expect(result.error.end).toBeLessThanOrEqual(input.length)
    expect(result.error.end).toBeGreaterThanOrEqual(result.error.start)
  })

  it('computes malformed spans correctly when the input has irregular spacing', () => {
    const input = 'John   chapter'
    const result = parseSpokenReference(input, resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
    expect(result.error.start).toBeGreaterThanOrEqual(0)
    expect(result.error.end).toBeLessThanOrEqual(input.length)
    expect(input.slice(result.error.start, result.error.end)).toContain('chapter')
  })
})

describe('parseReferenceQuery auto', () => {
  it('accepts typed refs without spoken keywords', () => {
    const result = parseReferenceQuery('John 3:16', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('falls back to spoken when typed numbers are words', () => {
    const result = parseReferenceQuery('John three sixteen', resolveBook)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('returns malformed rather than unknown_book for incomplete spoken input', () => {
    const result = parseReferenceQuery('John chapter', resolveBook)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('malformed')
  })

  it('returns malformed for a known book with no chapter or verse', () => {
    const spoken = parseSpokenReference('Romans', resolveBook)
    expect(spoken.ok).toBe(false)
    if (spoken.ok) return
    expect(spoken.error.code).toBe('malformed')
  })
})

describe('parseScriptureReferenceQuery with book_aliases', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: true })
  })

  afterEach(() => {
    resetBookAliasCaches()
    closeActiveTestDatabase()
  })

  it.each(['Obadiah', 'Philemon', '2 John', '3 John', 'Jude'])(
    'uses verse shorthand for %s',
    (name) => {
      for (const spec of ['6', 'verse six', '1:6', '6-8']) {
        expect(parseScriptureReferenceQuery(name + ' ' + spec, 'en', 'auto')).toMatchObject({
          ok: true,
          value: { segments: [{ chapter: 1, start: 6, end: spec === '6-8' ? 8 : 6 }] }
        })
      }
    }
  )
  it.each([
    'Beresheet',
    'Tehillim',
    'Yohanan',
    'Mattityahu',
    'Hitgalut',
    'Song of Songs',
    '1st John'
  ])('recognizes %s', (name) =>
    expect(parseScriptureReferenceQuery(name + ' 1:2', 'en', 'auto').ok).toBe(true)
  )
  it('resolves Jn 3:16 via aliases to JHN.3.16', () => {
    const result = parseScriptureReferenceQuery('Jn 3:16', 'en', 'typed')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.bookId).toBe('JHN')
    expect(result.value.canonicalIds).toEqual(['JHN.3.16'])
  })

  it('does not map an unknown book onto John', () => {
    const result = parseScriptureReferenceQuery('Xyzzy 3:16', 'en', 'auto')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('unknown_book')
  })

  it('maps nm to Numbers rather than Nahum', () => {
    const result = parseScriptureReferenceQuery('nm 1:1', 'en', 'typed')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.bookId).toBe('NUM')
  })
})
