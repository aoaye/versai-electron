import {
  chordProAdapter,
  exportSong,
  formatFromExtension,
  importSongs,
  jsonAdapter,
  openLyricsAdapter,
  openSongAdapter,
  reportRequiresReview,
  txtAdapter
} from '../../../src/shared/songModel/interchange'
import type { ExportSongInput, ImportedSong } from '../../../src/shared/songModel/interchange/types'

// -----------------------------------------------------------------------------
// Minimal DOMParser mock (mirrors tests/unit/utils/songIO.test.ts pattern).
// -----------------------------------------------------------------------------
class MockElement {
  tagName: string
  textContent: string | null = null
  innerHTML: string = ''
  attributes: Record<string, string> = {}
  constructor(tagName: string) {
    this.tagName = tagName
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null
  }
  getElementsByTagName(tagName: string): MockElement[] {
    const results: MockElement[] = []
    const regex = new RegExp(
      `<${tagName}([^>]*?)\\s*/>|<${tagName}([^>]*)>([\\s\\S]*?)</${tagName}>`,
      'gi'
    )
    let match
    while ((match = regex.exec(this.innerHTML)) !== null) {
      const el = new MockElement(tagName)
      const attrStr = match[1] || match[2] || ''
      const inner = match[3] ?? ''
      el.innerHTML = inner
      el.textContent = inner.replace(/<[^>]*>/g, '').trim()
      const attrRegex = /(\w+)\s*=\s*["']([^"']*)["']/g
      let attrMatch
      while ((attrMatch = attrRegex.exec(attrStr)) !== null) {
        el.attributes[attrMatch[1]] = attrMatch[2]
      }
      results.push(el)
    }
    return results
  }
}

class MockDOMParser {
  parseFromString(content: string, _mimeType: string): unknown {
    void _mimeType
    const root = new MockElement('root')
    root.innerHTML = content
    return {
      getElementsByTagName: (tagName: string): MockElement[] => {
        if (tagName === 'parsererror') return []
        return root.getElementsByTagName(tagName)
      }
    }
  }
}

const DOMParserForTests = MockDOMParser as unknown as typeof DOMParser

// -----------------------------------------------------------------------------
// ChordPro
// -----------------------------------------------------------------------------
describe('ChordPro adapter (VRS-324)', () => {
  it('retains inline chords and key meta on import', () => {
    const source = [
      '{title: Great Is Thy Faithfulness}',
      '{artist: Thomas Chisholm}',
      '{key: D}',
      '{start_of_chorus}',
      '[D]Great is thy [G]faithfulness, [A]O God my [D]Father',
      '{end_of_chorus}'
    ].join('\n')

    const { songs, report } = chordProAdapter.import({
      content: source,
      fileName: 'faithfulness.pro'
    })

    expect(songs).toHaveLength(1)
    const song = songs[0]
    expect(song.title).toBe('Great Is Thy Faithfulness')
    expect(song.artist).toBe('Thomas Chisholm')
    expect(song.meta.originalKey).toBe('D')
    expect(song.tagNames).toEqual([])

    const chorusDefs = song.structure.definitions.filter((d) => d.type === 'chorus')
    expect(chorusDefs).toHaveLength(1)
    expect(song.structure.chords.length).toBe(4)
    const tokens = song.structure.chords.map((c) => c.chord.sourceToken).sort()
    expect(tokens).toEqual(['A', 'D', 'D', 'G'])
    // key directive marked as retained, no Key: tag was injected
    expect(song.projectedLyrics).toBeTruthy()
    expect(song.projectedLyrics).not.toMatch(/Key:/i)

    expect(report.retained.some((r) => r.field === 'key directive')).toBe(true)
    expect(report.retained.some((r) => r.field === 'inline chord(s)')).toBe(true)
  })

  it('sniffs ChordPro from the facade even without a directive', () => {
    const source = 'Amazing [C]grace how [G]sweet the [C]sound'
    const result = importSongs(source, 'grace.pro')
    expect(result.report.format).toBe('chordpro')
    expect(result.songs[0].structure.chords.length).toBe(3)
  })

  it('round-trips ChordPro sections + chords + key within format limits', () => {
    const source = [
      '{title: Round Trip Song}',
      '{key: G}',
      '{start_of_verse}',
      '[G]Line one [D]here',
      '[C]Line two [G]there',
      '{end_of_verse}',
      '{start_of_chorus}',
      '[Am]Sing out [F]loud [C]together',
      '{end_of_chorus}'
    ].join('\n')

    const first = chordProAdapter.import({ content: source, fileName: 'round.pro' })
    const song = first.songs[0]

    const exportInput: ExportSongInput = {
      title: song.title,
      artist: song.artist,
      composer: song.composer,
      tagNames: song.tagNames,
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    }
    const { content: exported, report } = chordProAdapter.export(exportInput)
    expect(report.items).toEqual([])
    expect(exported).toContain('{title: Round Trip Song}')
    expect(exported).toContain('{key: G}')
    expect(exported).toMatch(/\{start_of_verse/i)
    expect(exported).toMatch(/\{start_of_chorus/i)
    expect(exported).toContain('[G]Line one [D]here')

    // Second round: parsed structure should match the chord roots exported.
    const roundTrip = chordProAdapter.import({ content: exported, fileName: 'round.pro' })
    const rt = roundTrip.songs[0]
    expect(rt.meta.originalKey).toBe('G')
    expect(rt.structure.chords.map((c) => c.chord.sourceToken).sort()).toEqual(
      song.structure.chords.map((c) => c.chord.sourceToken).sort()
    )
  })

  it('reports export degradation when beat anchors exist', () => {
    const parsed = chordProAdapter.import({
      content: '{title: T}\n{start_of_verse}\nLine\n{end_of_verse}',
      fileName: 't.pro'
    })
    const song = parsed.songs[0]
    const lineId = song.structure.lines[0].id
    // Inject a beat-anchored chord to simulate future authoring.
    song.structure.chords.push({
      id: 'chord-beat',
      lineId,
      anchor: { kind: 'beat', beat: 1, measure: 1 },
      chord: {
        root: 0,
        accidental: null,
        quality: 'maj',
        extensions: [],
        bass: null,
        sourceToken: 'C',
        status: 'ok'
      }
    })

    const { report } = chordProAdapter.export({
      title: song.title,
      artist: song.artist,
      composer: song.composer,
      tagNames: song.tagNames,
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    })
    expect(report.items.length).toBeGreaterThanOrEqual(1)
    expect(report.items.some((i) => i.feature === 'beat-anchored chord')).toBe(true)
  })
})

// -----------------------------------------------------------------------------
// OpenSong
// -----------------------------------------------------------------------------
describe('OpenSong adapter (VRS-324)', () => {
  it('retains `.` chord tab lines as chord events', () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<song>',
      '  <title>Be Thou My Vision</title>',
      '  <author>Dallan Forgaill</author>',
      '  <key>Eb</key>',
      '  <lyrics>[V1]',
      '.  C        F',
      '   Be Thou my Vision, O Lord of my heart',
      '</lyrics>',
      '</song>'
    ].join('\n')

    const result = openSongAdapter.import({
      content: xml,
      fileName: 'vision.xml',
      DOMParser: DOMParserForTests
    })

    const song = result.songs[0]
    expect(song.title).toBe('Be Thou My Vision')
    expect(song.meta.originalKey).toBe('Eb')
    expect(song.structure.chords).toHaveLength(2)
    const tokens = song.structure.chords.map((c) => c.chord.sourceToken).sort()
    expect(tokens).toEqual(['C', 'F'])
    // Chords are anchored via lyric_range (or line_boundary when past end).
    for (const chord of song.structure.chords) {
      expect(['lyric_range', 'line_boundary']).toContain(chord.anchor.kind)
    }
    expect(result.report.normalized.some((r) => r.field.startsWith('chord '))).toBe(true)
  })
})

// -----------------------------------------------------------------------------
// OpenLyrics
// -----------------------------------------------------------------------------
describe('OpenLyrics adapter (VRS-324)', () => {
  it('parses OpenLyrics XML and reports HTML stripping', () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">',
      '  <properties>',
      '    <titles><title>Cornerstone</title></titles>',
      '    <authors><author>Hillsong Worship</author></authors>',
      '    <themes><theme>Worship</theme><theme>Hope</theme></themes>',
      '    <key>C</key>',
      '  </properties>',
      '  <lyrics>',
      '    <verse name="v1">',
      '      <lines>My hope is built on nothing less<br/>Than Jesus blood and righteousness</lines>',
      '    </verse>',
      '  </lyrics>',
      '</song>'
    ].join('\n')

    const result = openLyricsAdapter.import({
      content: xml,
      fileName: 'cornerstone.xml',
      DOMParser: DOMParserForTests
    })
    const song = result.songs[0]
    expect(song.title).toBe('Cornerstone')
    expect(song.artist).toBe('Hillsong Worship')
    expect(song.tagNames).toEqual(['Worship', 'Hope'])
    expect(song.meta.originalKey).toBe('C')
    expect(song.projectedLyrics).toContain('My hope is built on nothing less')
    expect(song.projectedLyrics).toContain('Than Jesus blood and righteousness')
    expect(result.report.normalized.some((r) => r.field === '<br/> tags')).toBe(true)
  })
})

// -----------------------------------------------------------------------------
// TXT / JSON — never invent chords
// -----------------------------------------------------------------------------
describe('TXT / JSON adapters (VRS-324)', () => {
  it('TXT import does not invent chords', () => {
    const txt = [
      'Title: How Great Thou Art',
      'Artist: Stuart K. Hine',
      '',
      '[verse]',
      'O Lord my God when I in awesome wonder'
    ].join('\n')
    const { songs } = txtAdapter.import({ content: txt, fileName: 'howgreat.txt' })
    const song = songs[0]
    expect(song.structure.chords).toEqual([])
    expect(song.meta.originalKey).toBeNull()
    expect(song.projectedLyrics).toContain('O Lord my God')
  })

  it('JSON import does not invent chords for plain lyric bodies', () => {
    const json = JSON.stringify({
      title: 'Amazing Grace',
      artist: 'John Newton',
      lyrics: '[verse]\nAmazing grace how sweet the sound'
    })
    const { songs } = jsonAdapter.import({ content: json, fileName: 'grace.json' })
    const song = songs[0]
    expect(song.structure.chords).toEqual([])
    expect(song.meta.originalKey).toBeNull()
    expect(song.projectedLyrics).toContain('Amazing grace how sweet the sound')
  })

  it('JSON import accepts an explicit structure field for lossless round-trip', () => {
    // Build a base structure with a chord via ChordPro then re-export as structured JSON.
    const initial = chordProAdapter.import({
      content: '{title: T}\n{key: A}\n[A]Test [D]line',
      fileName: 't.pro'
    })
    const song = initial.songs[0]
    const exported = jsonAdapter.export({
      title: song.title,
      artist: null,
      composer: null,
      tagNames: [],
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    })
    const round = jsonAdapter.import({ content: exported.content, fileName: 't.json' })
    const rt = round.songs[0]
    expect(rt.structure.chords.map((c) => c.chord.sourceToken).sort()).toEqual(['A', 'D'])
    expect(rt.meta.originalKey).toBe('A')
  })

  it('TXT export flags chord/meta degradation', () => {
    const parsed = chordProAdapter.import({
      content: '{title: T}\n{key: E}\n[E]Line one',
      fileName: 't.pro'
    })
    const song = parsed.songs[0]
    const { report } = txtAdapter.export({
      title: song.title,
      artist: null,
      composer: null,
      tagNames: [],
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    })
    expect(report.items.length).toBeGreaterThanOrEqual(1)
    expect(report.items.some((i) => i.feature === 'chord anchors')).toBe(true)
    expect(report.items.some((i) => i.feature === 'music meta')).toBe(true)
  })
})

// -----------------------------------------------------------------------------
// Facade + helpers
// -----------------------------------------------------------------------------
describe('interchange facade + helpers (VRS-324)', () => {
  it('sniffs formats from filename and content and picks the right adapter', () => {
    expect(formatFromExtension('song.chordpro')).toBe('chordpro')
    expect(formatFromExtension('song.xml')).toBe('opensong')
    expect(formatFromExtension('song.json')).toBe('json')
    expect(formatFromExtension('song.txt')).toBe('txt')

    const chordProSniff = importSongs('{title: T}\n[C]Line', 'x.pro')
    expect(chordProSniff.report.format).toBe('chordpro')

    const txtSniff = importSongs('just some plain lyrics', 'ballad.txt')
    expect(txtSniff.report.format).toBe('txt')
  })

  it('reportRequiresReview is truthy only when non-retained items exist', () => {
    const plainTxt: ImportedSong[] = txtAdapter.import({
      content: 'Just lyrics',
      fileName: 'x.txt'
    }).songs
    expect(plainTxt.length).toBeGreaterThan(0)

    const noiseReport = openLyricsAdapter.import({
      content: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">',
        '  <properties><titles><title>T</title></titles></properties>',
        '  <lyrics><verse name="v1"><lines>Hi<br/>There</lines></verse></lyrics>',
        '</song>'
      ].join('\n'),
      fileName: 'noise.xml',
      DOMParser: DOMParserForTests
    }).report
    expect(reportRequiresReview(noiseReport)).toBe(true)
  })

  it('exportSong routes through the correct adapter and returns content + report', () => {
    const { songs } = chordProAdapter.import({
      content: '{title: T}\n{start_of_verse}\nHello\n{end_of_verse}',
      fileName: 't.pro'
    })
    const song = songs[0]
    const { content, report } = exportSong('chordpro', {
      title: song.title,
      artist: null,
      composer: null,
      tagNames: [],
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    })
    expect(content).toContain('{title: T}')
    expect(report.format).toBe('chordpro')
  })

  it('does not invent chords from VersAI section markers in .txt files', () => {
    const result = importSongs('Title: Foo\n\n[Chorus]\nHello\n\n[Bridge]\nWorld', 'song.txt')
    expect(result.report.format).toBe('txt')
    expect(result.songs[0]?.structure.chords).toHaveLength(0)
  })

  it('does not treat [Chorus] as ChordPro when extension is absent and no directives exist', () => {
    const result = importSongs('[Chorus]\nHello bridge', 'unknown')
    expect(result.report.format).toBe('txt')
    expect(result.songs[0]?.structure.chords).toHaveLength(0)
  })

  it('failed OpenSong XML does not silently fall back to TXT', () => {
    const result = importSongs('<song><broken', 'bad.xml', {
      DOMParser: DOMParserForTests
    })
    expect(result.report.format).toBe('opensong')
    expect(result.songs).toHaveLength(0)
    expect(result.report.discarded.length).toBeGreaterThan(0)
    expect(reportRequiresReview(result.report)).toBe(true)
  })

  it('OpenSong export reports and writes line-boundary chords', () => {
    const imported = openSongAdapter.import({
      content: [
        '<?xml version="1.0"?>',
        '<song>',
        '  <title>T</title>',
        '  <lyrics>',
        '[V1]',
        '.D',
        '',
        ' Hello',
        '  </lyrics>',
        '</song>'
      ].join('\n'),
      fileName: 't.xml',
      DOMParser: DOMParserForTests
    })
    // Force a line_boundary chord if import produced lyric_range only.
    const song = imported.songs[0]
    expect(song).toBeDefined()
    if (song.structure.chords.length === 0) {
      // Blank-line retention path should have attached the pending chord.
      throw new Error('expected OpenSong blank-line chord retention')
    }
    // Convert first chord to line_boundary to exercise export path.
    song.structure.chords[0] = {
      ...song.structure.chords[0]!,
      anchor: { kind: 'line_boundary', position: 'before' }
    }
    const { content, report } = openSongAdapter.export({
      title: song.title,
      artist: null,
      composer: null,
      tagNames: [],
      structure: song.structure,
      projectedLyrics: song.projectedLyrics,
      projectedVerseArrangement: song.projectedVerseArrangement
    })
    expect(content).toMatch(/^\./m)
    expect(report.items.some((i) => i.feature === 'line-boundary chord')).toBe(true)
  })

  it('formatFromExtension distinguishes OpenLyrics from OpenSong', () => {
    expect(formatFromExtension('song.openlyrics')).toBe('openlyrics')
    expect(formatFromExtension('song.xml')).toBe('opensong')
  })
})
