import { parseBibleFile } from '../../../src/main/bibleIO'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'

describe('bibleIO parser utility', () => {
  beforeEach(() => {
    createTestDatabase()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  describe('OpenSong XML Parser', () => {
    it('parses OpenSong XML format successfully', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bible translation="King James Version">
  <b n="Genesis">
    <c n="1">
      <v n="1">In the beginning God created the heaven and the earth.</v>
      <v n="2">And the earth was without form, and void;</v>
    </c>
  </b>
</bible>`

      const result = parseBibleFile(xml, 'kjv.xml')
      expect(result.translationName).toBe('King James Version')
      expect(result.language).toBe('English')
      expect(result.verses).toHaveLength(2)
      expect(result.verses[0]).toEqual({
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning God created the heaven and the earth.'
      })
    })
  })

  describe('Zefania XML Parser', () => {
    it('parses Zefania XML format successfully', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<XMLBIBLE>
  <INFORMATION>
    <title>American Standard Version</title>
  </INFORMATION>
  <BIBLEBOOK bnumber="1" bname="Genesis">
    <CHAPTER cnumber="1">
      <VERS vnumber="1">In the beginning...</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`

      const result = parseBibleFile(xml, 'asv.xml')
      expect(result.translationName).toBe('American Standard Version')
      expect(result.verses).toHaveLength(1)
      expect(result.verses[0]).toEqual({
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning...'
      })
    })
  })

  describe('OSIS Parser', () => {
    it('parses OSIS XML format successfully', () => {
      const xml = `<osisText osisIDWork="ESV" xml:lang="eng">
  <div type="book" osisID="Gen">
    <chapter osisID="Gen.1">
      <verse osisID="Gen.1.1">In the beginning &amp; the end...</verse>
    </chapter>
  </div>
</osisText>`

      const result = parseBibleFile(xml, 'esv.xml')
      expect(result.translationName).toBe('ESV')
      expect(result.language).toBe('English')
      expect(result.languageTag).toBe('eng')
      expect(result.verses).toHaveLength(1)
      expect(result.verses[0]).toEqual({
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning & the end...'
      })
    })
  })

  describe('USX Parser', () => {
    it('reads reordered USX 3 verse attributes without notes, end markers or stale chapter numbers', () => {
      const xml = `<usx version="3.0">
      <book code="GEN" style="id">Genesis</book>
      <chapter number="1" style="c" sid="GEN 1"/>
      <verse style="v" number="1" sid="GEN 1:1"/>In the <char style="it">beginning</char><note style="f">not part of the verse</note>.<verse eid="GEN 1:1"/>
      <verse number="2" style="v" sid="GEN 1:2"/>And the earth…<verse eid="GEN 1:2"/>
      <book code="EXO" style="id">Exodus</book>
      <verse number="3" style="v"/>Missing chapter
     </usx>`
      const parsed = parseBibleFile(xml, 'web.usx')
      expect(parsed.verses.map((verse) => verse.text)).toEqual([
        'In the beginning.',
        'And the earth…'
      ])
    })
    it('parses USX XML format successfully', () => {
      const xml = `<usx version="2.0">
  <book code="GEN" style="id" />
  <chapter number="1" style="c" />
  <verse number="1" style="v" />In the beginning God created...
  <verse number="2" style="v" />And the earth...
</usx>`

      const result = parseBibleFile(xml, 'web.usx')
      expect(result.translationName).toBe('web')
      expect(result.verses).toHaveLength(2)
      expect(result.verses[0]).toEqual({
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning God created...'
      })
    })
  })

  describe('USFM Parser', () => {
    it('parses USFM plain text format successfully', () => {
      const usfm = `\\id GEN
\\c 1
\\v 1 In the beginning God created...
\\v 2 And the earth was...`

      const result = parseBibleFile(usfm, 'kjv.txt')
      expect(result.translationName).toBe('kjv')
      expect(result.verses).toHaveLength(2)
      expect(result.verses[0]).toEqual({
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning God created...'
      })
    })
  })
})
