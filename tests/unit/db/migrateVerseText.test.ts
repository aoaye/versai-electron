import { eq } from 'drizzle-orm'
import { parseBibleFile } from '../../../src/main/bibleIO'
import { bibleTranslations, bibleVerses } from '../../../src/db/schema'
import {
  deriveTranslationUntilComplete,
  getDerivationStatus,
  rederiveVerseText
} from '../../../src/db/migrateVerseText'
import { normalizeVerseText, toSearchText } from '../../../src/shared/textNormalization'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

function insertFixtureVerses(): void {
  const db = getDb()
  const now = new Date()
  db.insert(bibleTranslations)
    .values({
      id: 'KJV',
      name: 'King James Version',
      language: 'English',
      languageTag: null,
      createdAt: now,
      updatedAt: now
    })
    .run()

  db.insert(bibleVerses)
    .values({
      id: 'KJV-43-3-16',
      translationId: 'KJV',
      bookNumber: 43,
      bookName: 'John',
      bookAbbreviation: 'Jhn',
      chapter: 3,
      verse: 16,
      text: 'For God so loved the world'
    })
    .run()
}

describe('migrateVerseText', () => {
  beforeEach(() => {
    createTestDatabase({ preexistingBible: false, seedCanonical: false })
    insertFixtureVerses()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('leaves bible_verses.text byte-identical after derivation', () => {
    const db = getDb()
    const before = db.select({ text: bibleVerses.text }).from(bibleVerses).all()

    deriveTranslationUntilComplete('KJV', 10)

    const after = db.select({ text: bibleVerses.text }).from(bibleVerses).all()
    expect(after).toEqual(before)
  })

  it('populates normalized_text and search_text for every verse', () => {
    deriveTranslationUntilComplete('KJV', 10)

    const db = getDb()
    const verse = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-43-3-16')).get()

    expect(verse?.normalizedText).toBe(normalizeVerseText('For God so loved the world'))
    expect(verse?.searchText).toBe(toSearchText(verse!.normalizedText!))

    const status = getDerivationStatus().find((entry) => entry.translationId === 'KJV')
    expect(status?.status).toBe('complete')
    expect(status?.pending).toBe(0)
  })

  it('rederiveVerseText restores corrupted derived columns', () => {
    deriveTranslationUntilComplete('KJV', 10)

    const db = getDb()
    db.update(bibleVerses)
      .set({ normalizedText: 'corrupted', searchText: 'corrupted' })
      .where(eq(bibleVerses.id, 'KJV-43-3-16'))
      .run()

    rederiveVerseText('KJV', 10)

    const verse = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-43-3-16')).get()
    expect(verse?.normalizedText).toBe(normalizeVerseText('For God so loved the world'))
    expect(verse?.searchText).toBe(toSearchText(verse!.normalizedText!))
  })
})

describe('bibleIO language metadata', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: true, preexistingBible: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('sets languageTag from xml:lang and leaves it null for USFM without metadata', () => {
    const osis = parseBibleFile(
      `<osisText osisIDWork="ESV" xml:lang="es">
  <div type="book" osisID="Gen">
    <chapter osisID="Gen.1">
      <verse osisID="Gen.1.1">En el principio</verse>
    </chapter>
  </div>
</osisText>`,
      'spanish.xml'
    )
    expect(osis.languageTag).toBe('es')

    const usfm = parseBibleFile('\\id GEN\n\\c 1\n\\v 1 In the beginning', 'kjv.usfm')
    expect(usfm.languageTag).toBeNull()
  })
})
