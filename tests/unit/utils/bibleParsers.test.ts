import AdmZip from 'adm-zip'
import {
  BIBLE_INSTALL_EXTENSIONS,
  MAX_RAW_BIBLE_BYTES,
  parseBibleBuffer,
  parseBibleFile
} from '../../../src/main/bibleIO'
import { decodeHtmlEntities, MAX_ZIP_ENTRIES } from '../../../src/main/bibleParsers/shared'
import { resetBookAliasCaches } from '../../../src/db/repositories/bookAliasRepository'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'

describe('Universal Bible Importer (VRS-362)', () => {
  beforeEach(() => {
    createTestDatabase()
    resetBookAliasCaches()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('exposes all supported extensions for bible:install dialog', () => {
    for (const ext of [
      'xml',
      'usx',
      'osis',
      'usfm',
      'sfm',
      'txt',
      'csv',
      'tsv',
      'json',
      'fsb',
      'md',
      'zip'
    ]) {
      expect(BIBLE_INSTALL_EXTENSIONS).toContain(ext)
    }
  })

  it('parses Beblia / Holy-Bible-XML (NLT & TLB structures) with numeric book resolution', () => {
    const nltXml = `\uFEFF<?xml version="1.0" encoding="utf-8"?>
<bible translation="New Living Translation (NLT)" status="complete">
  <testament name="Old">
    <book number="1">
      <chapter number="1">
        <verse number="1">In the beginning God created the heavens and the earth.</verse>
        <verse number="2">The earth was formless and empty<note>Heb. tohu wabohu</note>, and darkness covered the deep waters.</verse>
      </chapter>
    </book>
  </testament>
  <testament name="New">
    <book number="43">
      <chapter number="3">
        <verse number="16">For this is how God loved the world: He gave his one and only Son.</verse>
      </chapter>
    </book>
  </testament>
</bible>`

    const parsed = parseBibleFile(nltXml, 'EnglishNLTBible.xml')
    expect(parsed.translationName).toBe('New Living Translation (NLT)')
    expect(parsed.translationAbbreviation).toBe('NLT')
    expect(parsed.verses).toHaveLength(3)
    expect(parsed.verses[0]).toEqual({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 1,
      text: 'In the beginning God created the heavens and the earth.'
    })
    expect(parsed.verses[1]?.text).toBe(
      'The earth was formless and empty, and darkness covered the deep waters.'
    )
    expect(parsed.verses[2]).toMatchObject({
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      verse: 16
    })
  })

  it('parses OSIS milestone verses and strips inline notes/references/tags', () => {
    const osis = `<osis xmlns="http://www.bibletechnologies.net/2003/OSIS/namespace">
  <osisText osisIDWork="KJV" xml:lang="en">
    <div type="book" osisID="Gen">
      <chapter sID="Gen.1" osisID="Gen.1"/>
      <p>
        <verse sID="Gen.1.1" osisID="Gen.1.1"/>In the beginning <w lemma="strong:H0430">God</w> created the heaven and the earth.<note>A note <reference osisRef="John.1.1">John 1:1</reference></note><verse eID="Gen.1.1"/>
        <verse sID="Gen.1.2" osisID="Gen.1.2"/>And the earth was without form.<verse eID="Gen.1.2"/>
      </p>
      <chapter eID="Gen.1"/>
    </div>
  </osisText>
</osis>`

    const parsed = parseBibleFile(osis, 'kjv-milestone.osis')
    expect(parsed.translationAbbreviation).toBe('KJV')
    expect(parsed.verses).toHaveLength(2)
    expect(parsed.verses[0]).toEqual({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 1,
      text: 'In the beginning God created the heaven and the earth.'
    })
    expect(parsed.verses[1]?.text).toBe('And the earth was without form.')
  })

  it('parses USX 3 milestone verses and strips inline note/char/ref markup', () => {
    const usx = `<usx version="3.0">
  <book code="JHN" style="id">John</book>
  <chapter number="3" style="c" sid="JHN 3"/>
  <para style="p">
    <verse number="16" style="v" sid="JHN 3:16"/>For God so loved <char style="add">the</char> world<note caller="+" style="f">footnote</note> that he gave his Son.<verse eid="JHN 3:16"/>
  </para>
  <chapter eid="JHN 3"/>
</usx>`
    const parsed = parseBibleFile(usx, 'sample.usx')
    expect(parsed.verses).toEqual([
      {
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world that he gave his Son.'
      }
    ])
  })

  it('hardens Zefania XML for inline NOTE/STYLE/BR tags and missing bname/bsname', () => {
    const zefania = `<?xml version="1.0" encoding="utf-8"?>
<XMLBIBLE biblename="ASV">
  <BIBLEBOOK bnumber="1">
    <CHAPTER cnumber="1">
      <VERS vnumber="1">In the beginning<NOTE>fn</NOTE><BR/>God <STYLE css="color:red">created</STYLE> the heavens.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`
    const parsed = parseBibleFile(zefania, 'asv.xml')
    expect(parsed.translationAbbreviation).toBe('ASV')
    expect(parsed.verses).toEqual([
      {
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verse: 1,
        text: 'In the beginning God created the heavens.'
      }
    ])
  })

  it('parses USFX and ThML XML formats', () => {
    const usfx = `<usfx><book id="GEN"><c id="1"/><v id="1"/>In the beginning God created.<f>note</f><ve/></book></usfx>`
    const parsedUsfx = parseBibleFile(usfx, 'sample.xml')
    expect(parsedUsfx.verses[0]).toMatchObject({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 1,
      text: 'In the beginning God created.'
    })

    const thml = `<ThML><ThML.head><generalInfo><title>Sample ThML</title></generalInfo></ThML.head><ThML.body>
      <div class="book" title="Genesis"><div class="chapter" n="1">
        <verse osisID="Gen.1.1">In the beginning.<note>fn</note></verse>
      </div></div>
    </ThML.body></ThML>`
    const parsedThml = parseBibleFile(thml, 'sample-thml.xml')
    expect(parsedThml.translationName).toBe('Sample ThML')
    expect(parsedThml.verses[0]).toMatchObject({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 1,
      text: 'In the beginning.'
    })
  })

  it('parses CSV and TSV (headered, headerless 5-col, and RFC-4180 quoted fields)', () => {
    const csv = `book,chapter,verse,text\r\nGenesis,1,1,"In the beginning, God said ""Let there be light""."\r\n43,3,16,"For God so loved the world"`
    const parsedCsv = parseBibleFile(csv, 'sample.csv')
    expect(parsedCsv.verses).toHaveLength(2)
    expect(parsedCsv.verses[0]).toMatchObject({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 1,
      text: 'In the beginning, God said "Let there be light".'
    })
    expect(parsedCsv.verses[1]).toMatchObject({
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      verse: 16
    })

    const tsv = `1\tGenesis\t1\t1\tIn the beginning\n43\tJohn\t3\t16\tFor God so loved`
    const parsedTsv = parseBibleFile(tsv, 'unbound.tsv')
    expect(parsedTsv.verses).toHaveLength(2)
    expect(parsedTsv.verses[1]?.bookName).toBe('John')
  })

  it('parses JSON / FreeShow .fsb flat, nested, and keyed structures', () => {
    const flat = JSON.stringify([
      { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning.' },
      { bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved.' }
    ])
    expect(parseBibleFile(flat, 'flat.json').verses).toHaveLength(2)

    const nestedFsb = JSON.stringify({
      name: 'FreeShow Sample',
      abbreviation: 'FSS',
      books: [
        {
          number: 1,
          name: 'Genesis',
          chapters: [{ number: 1, verses: [{ number: 1, value: 'In the beginning.' }] }]
        }
      ]
    })
    const parsedFsb = parseBibleFile(nestedFsb, 'sample.fsb')
    expect(parsedFsb.translationName).toBe('FreeShow Sample')
    expect(parsedFsb.translationAbbreviation).toBe('FSS')
    expect(parsedFsb.verses[0]?.text).toBe('In the beginning.')

    const keyed = JSON.stringify({
      John: { '3': { '16': 'For God so loved the world.' } }
    })
    const parsedKeyed = parseBibleFile(keyed, 'keyed.json')
    expect(parsedKeyed.verses[0]).toMatchObject({
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      verse: 16
    })
  })

  it('parses VPL .txt and Markdown .md formats', () => {
    const vpl = `Genesis 1:1 In the beginning God created the heavens.\n1 John 3:16\tHereby perceive we the love of God.`
    const parsedVpl = parseBibleFile(vpl, 'vpl.txt')
    expect(parsedVpl.verses).toHaveLength(2)
    expect(parsedVpl.verses[0]).toMatchObject({ bookNumber: 1, chapter: 1, verse: 1 })
    expect(parsedVpl.verses[1]).toMatchObject({ bookNumber: 62, chapter: 3, verse: 16 })

    const md = `# Genesis\n## Chapter 1\n1. In the beginning God created.\n**2** The earth was without form.`
    const parsedMd = parseBibleFile(md, 'bible.md')
    expect(parsedMd.verses).toHaveLength(2)
    expect(parsedMd.verses[1]).toMatchObject({
      bookNumber: 1,
      bookName: 'Genesis',
      chapter: 1,
      verse: 2,
      text: 'The earth was without form.'
    })
  })

  it('parses multi-file ZIP bundles canonically, skips junk, and enforces security caps', () => {
    const zip = new AdmZip()
    zip.addFile('__MACOSX/._README.txt', Buffer.from('junk'))
    zip.addFile('README.md', Buffer.from('# Bundle readme'))
    zip.addFile('books/43-JHN.usfm', Buffer.from('\\id JHN\n\\c 3\n\\v 16 For God so loved.'))
    zip.addFile('books/01-GEN.usfm', Buffer.from('\\id GEN\n\\c 1\n\\v 1 In the beginning.'))
    zip.addFile('books/dup-GEN.usfm', Buffer.from('\\id GEN\n\\c 1\n\\v 1 Duplicate verse.'))

    const parsed = parseBibleBuffer(zip.toBuffer(), 'KJV.zip')
    expect(parsed.translationName).toBe('KJV')
    expect(parsed.translationAbbreviation).toBe('KJV')
    expect(parsed.verses).toHaveLength(2)
    expect(parsed.verses[0]).toMatchObject({
      bookNumber: 1,
      chapter: 1,
      verse: 1,
      text: 'In the beginning.'
    })
    expect(parsed.verses[1]).toMatchObject({ bookNumber: 43, chapter: 3, verse: 16 })

    // Zip-slip rejection (patch entry name in raw ZIP bytes because AdmZip sanitizes addFile paths)
    const slipZip = new AdmZip()
    slipZip.addFile('aa/evil.xml', Buffer.from('<bible></bible>'))
    const slipBuf = Buffer.from(slipZip.toBuffer())
    const marker = Buffer.from('aa/evil.xml')
    const replacement = Buffer.from('../evil.xml')
    let idx = slipBuf.indexOf(marker)
    while (idx !== -1) {
      replacement.copy(slipBuf, idx)
      idx = slipBuf.indexOf(marker, idx + replacement.length)
    }
    expect(() => parseBibleBuffer(slipBuf, 'slip.zip')).toThrow(/traversal/i)

    // Nested ZIP rejection
    const inner = new AdmZip()
    inner.addFile('01.usfm', Buffer.from('\\id GEN\n\\c 1\n\\v 1 Test'))
    const nested = new AdmZip()
    nested.addFile('inner.zip', inner.toBuffer())
    expect(() => parseBibleBuffer(nested.toBuffer(), 'nested.zip')).toThrow(/Nested ZIP/i)

    // Max entry count cap
    const many = new AdmZip()
    for (let i = 0; i <= MAX_ZIP_ENTRIES; i++) {
      many.addFile(`f${i}.txt`, Buffer.from('x'))
    }
    expect(() => parseBibleBuffer(many.toBuffer(), 'many.zip')).toThrow(/entry count/i)

    // Oversized raw buffer cap
    expect(() => parseBibleBuffer(Buffer.alloc(MAX_RAW_BIBLE_BYTES + 1), 'huge.xml')).toThrow(
      /maximum supported size/i
    )
  })

  it('handles VPL with prose commas, headerless CSV with "book" keyword, and Zefania fallback metadata', () => {
    // VPL `.txt` with 3+ commas across multiple lines must not be stolen by tabular detection
    const vpl = [
      'Genesis 1:1 In the beginning, God, creator of all, made the heavens, and the earth.',
      'Genesis 1:2 And the earth was void, dark, empty, and without form, upon the deep.'
    ].join('\n')
    const parsedVpl = parseBibleFile(vpl, 'prose-vpl.txt')
    expect(parsedVpl.verses).toHaveLength(2)
    expect(parsedVpl.verses[0]).toMatchObject({ bookNumber: 1, chapter: 1, verse: 1 })

    // Headerless CSV whose verse 1:1 contains "book" must not drop verse 1:1
    const csv =
      '40,1,1,"The book of the generation of Jesus Christ, the son of David."\n40,1,2,"Abraham begat Isaac."'
    const parsedCsv = parseBibleFile(csv, 'matthew.csv')
    expect(parsedCsv.verses).toHaveLength(2)
    expect(parsedCsv.verses[0]).toMatchObject({ bookNumber: 40, chapter: 1, verse: 1 })

    // Zefania XML without biblename/title must fall back to filename, not <BIBLEBOOK bname="Genesis">
    const zefania = `<XMLBIBLE><BIBLEBOOK bnumber="1" bname="Genesis"><CHAPTER cnumber="1"><VERS vnumber="1">In the beginning.</VERS><!-- <VERS vnumber="99">commented out</VERS> --></CHAPTER></BIBLEBOOK></XMLBIBLE>`
    const parsedZef = parseBibleFile(zefania, 'MyCustomZefania.xml')
    expect(parsedZef.translationName).toBe('MyCustomZefania')
    expect(parsedZef.verses).toHaveLength(1)

    // USFX skips XML comments
    const usfx = `<usfx><book id="GEN"><c id="1"/><!-- <v id="99"/>comment<ve/> --><v id="1"/>In the beginning.<ve/></book></usfx>`
    const parsedUsfx = parseBibleFile(usfx, 'comment-test.xml')
    expect(parsedUsfx.verses).toHaveLength(1)
    expect(parsedUsfx.verses[0]?.verse).toBe(1)

    // OpenSong skips XML comments and preserves trailing verse text after inline <note>...</note>
    const os = `<bible translation="Test"><b n="Genesis"><c n="1"><v n="1">In the beginning<note>fn</note> God created.</v><!-- <v n="2">skip</v> --></c></b></bible>`
    const parsedOs = parseBibleFile(os, 'os-comment.xml')
    expect(parsedOs.verses).toHaveLength(1)
    expect(parsedOs.verses[0]?.text).toBe('In the beginning God created.')

    // No double-unescaping of &amp;lt;
    expect(decodeHtmlEntities('&amp;lt;')).toBe('&lt;')

    // Invalid JSON and empty file error paths
    expect(() => parseBibleFile('{ not valid json', 'bad.json')).toThrow(/Invalid JSON/i)
    expect(() => parseBibleFile('   \uFEFF  ', 'empty.xml')).toThrow(/empty/i)
    expect(() => parseBibleFile('<bible translation="Empty"></bible>', 'empty.xml')).toThrow(
      /No verses could be parsed/i
    )
  })
})
