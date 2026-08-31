import {
  parseImportedSong,
  serializeSongToTxt,
  serializeSongToJson
} from '../../../src/renderer/src/utils/songIO'
import { SongWithTags } from '../../../src/shared/types'

// Mock DOMParser for Jest Node environment
class MockElement {
  tagName: string
  textContent: string | null = null
  innerHTML: string = ''
  attributes: Record<string, string> = {}

  constructor(tagName: string) {
    this.tagName = tagName
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] || null
  }

  getElementsByTagName(tagName: string): MockElement[] {
    const results: MockElement[] = []
    const regex = new RegExp(`<${tagName}([^>]*)>([\\s\\S]*?)</${tagName}>`, 'gi')
    let match
    while ((match = regex.exec(this.innerHTML)) !== null) {
      const el = new MockElement(tagName)
      el.innerHTML = match[2]
      el.textContent = match[2].replace(/<[^>]*>/g, '').trim()
      const attrStr = match[1]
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
  parseFromString(
    content: string,
    _mimeType: string
  ): { getElementsByTagName: (tagName: string) => MockElement[] } {
    void _mimeType
    const root = new MockElement('root')
    root.innerHTML = content
    return {
      getElementsByTagName: (tagName: string): MockElement[] => {
        if (tagName === 'parsererror') {
          return []
        }
        if (tagName === 'song') {
          const songMatch = content.match(/<song([^>]*)>([\s\S]*?)<\/song>/i)
          if (songMatch) {
            const el = new MockElement('song')
            el.innerHTML = songMatch[2]
            el.textContent = songMatch[2].replace(/<[^>]*>/g, '').trim()
            const attrStr = songMatch[1]
            const attrRegex = /(\w+)\s*=\s*["']([^"']*)["']/g
            let attrMatch
            while ((attrMatch = attrRegex.exec(attrStr)) !== null) {
              el.attributes[attrMatch[1]] = attrMatch[2]
            }
            return [el]
          }
          return []
        }
        return root.getElementsByTagName(tagName)
      }
    }
  }
}

beforeAll(() => {
  global.DOMParser = MockDOMParser as unknown as typeof DOMParser
})

describe('songIO utility', () => {
  describe('JSON parser', () => {
    it('parses single song JSON successfully', () => {
      const json = JSON.stringify({
        title: 'Amazing Grace',
        artist: 'John Newton',
        lyrics: '[verse]\nAmazing grace how sweet the sound...',
        tags: ['Hymn', 'Grace']
      })

      const songs = parseImportedSong(json, 'song.json')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'Amazing Grace',
        artist: 'John Newton',
        composer: null,
        lyrics: '[verse]\nAmazing grace how sweet the sound...',
        verseArrangement: null,
        isFavorite: false,
        tagNames: ['Hymn', 'Grace']
      })
    })

    it('parses array of songs successfully (bulk)', () => {
      const json = JSON.stringify([
        { title: 'Song 1', artist: 'Artist 1', tags: ['Tag A'] },
        { title: 'Song 2', artist: 'Artist 2', tags: ['Tag B'] }
      ])

      const songs = parseImportedSong(json, 'bulk.json')
      expect(songs).toHaveLength(2)
      expect(songs[0].title).toBe('Song 1')
      expect(songs[1].title).toBe('Song 2')
    })

    it('parses fallback JSON fields successfully', () => {
      const json = JSON.stringify({
        title: 'Fallback Song',
        author: 'Fallback Author',
        text: 'This is the body text fallback',
        arrangement: 'V1 C1 V2',
        tagNames: ['Tag 1']
      })

      const songs = parseImportedSong(json, 'fallback.json')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'Fallback Song',
        artist: 'Fallback Author',
        composer: null,
        lyrics: 'This is the body text fallback',
        verseArrangement: 'V1 C1 V2',
        isFavorite: false,
        tagNames: ['Tag 1']
      })
    })
  })

  describe('Flat Text parser', () => {
    it('parses text files with metadata headers', () => {
      const txt = [
        'Title: How Great Thou Art',
        'Artist: Stuart K. Hine',
        'Tags: Hymn, Worship',
        'Arrangement: V1 C1',
        '',
        '[verse]',
        'O Lord my God when I in awesome wonder'
      ].join('\n')

      const songs = parseImportedSong(txt, 'song.txt')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'How Great Thou Art',
        artist: 'Stuart K. Hine',
        composer: null,
        lyrics: '[verse]\nO Lord my God when I in awesome wonder',
        verseArrangement: 'V1 C1',
        isFavorite: false,
        tagNames: ['Hymn', 'Worship']
      })
    })

    it('falls back to filename for title if no header is present', () => {
      const txt = 'Amazing grace how sweet the sound'
      const songs = parseImportedSong(txt, 'Amazing Grace.txt')
      expect(songs).toHaveLength(1)
      expect(songs[0].title).toBe('Amazing Grace')
      expect(songs[0].lyrics).toBe('Amazing grace how sweet the sound')
    })
  })

  describe('ChordPro parser', () => {
    // VRS-324: ChordPro chord + section characterization lives in songInterchange.test.ts.
    // We keep one bridge assertion here to prove the ParsedSong facade projects sections
    // and arrangement codes now that inline chords are retained via the new adapter.
    it('projects labeled sections + arrangement through the new adapter', () => {
      const chordpro = [
        '{title: Great Is Thy Faithfulness}',
        '{artist: Thomas Chisholm}',
        '{soc}',
        '[D]Great is thy [G]faithfulness, [A]O God my [D]Father',
        '{eoc}'
      ].join('\n')

      const songs = parseImportedSong(chordpro, 'faithfulness.pro')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'Great Is Thy Faithfulness',
        artist: 'Thomas Chisholm',
        composer: null,
        lyrics: '[chorus]\nGreat is thy faithfulness, O God my Father',
        verseArrangement: 'C1',
        isFavorite: false,
        tagNames: []
      })
    })
  })

  describe('OpenSong XML parser', () => {
    // VRS-324: OpenSong `.` chord tab retention is covered in songInterchange.test.ts.
    // Bridge assertion here confirms sections + arrangement flow through ParsedSong.
    it('projects verse section and arrangement through the new adapter', () => {
      const openSongXml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<song>',
        '  <title>Be Thou My Vision</title>',
        '  <author>Dallan Forgaill</author>',
        '  <theme>Hymn, Celtic</theme>',
        '  <lyrics>',
        '[V1]',
        '.  C        F',
        '   Be Thou my Vision, O Lord of my heart',
        '</lyrics>',
        '</song>'
      ].join('\n')

      const songs = parseImportedSong(openSongXml, 'vision.xml')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'Be Thou My Vision',
        artist: 'Dallan Forgaill',
        composer: null,
        lyrics: '[verse]\nBe Thou my Vision, O Lord of my heart',
        verseArrangement: 'V1',
        isFavorite: false,
        tagNames: ['Hymn', 'Celtic']
      })
    })
  })

  describe('OpenLyrics XML parser', () => {
    // VRS-324: OpenLyrics HTML stripping + <chord/> handling live in songInterchange.test.ts.
    it('projects titles/authors/themes/verses through the new adapter', () => {
      const openLyricsXml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">',
        '  <properties>',
        '    <titles>',
        '      <title>Cornerstone</title>',
        '    </titles>',
        '    <authors>',
        '      <author>Hillsong Worship</author>',
        '    </authors>',
        '    <themes>',
        '      <theme>Worship</theme>',
        '      <theme>Hope</theme>',
        '    </themes>',
        '  </properties>',
        '  <lyrics>',
        '    <verse name="v1">',
        '      <lines>My hope is built on nothing less<br/>Than Jesus blood and righteousness</lines>',
        '    </verse>',
        '  </lyrics>',
        '</song>'
      ].join('\n')

      const songs = parseImportedSong(openLyricsXml, 'cornerstone.xml')
      expect(songs).toHaveLength(1)
      expect(songs[0]).toEqual({
        title: 'Cornerstone',
        artist: 'Hillsong Worship',
        composer: null,
        lyrics: '[verse]\nMy hope is built on nothing less\nThan Jesus blood and righteousness',
        verseArrangement: 'V1',
        isFavorite: false,
        tagNames: ['Worship', 'Hope']
      })
    })
  })

  describe('Serialization', () => {
    const song: SongWithTags = {
      id: 'song-123',
      title: '10,000 Reasons',
      artist: 'Matt Redman',
      composer: 'Jonas Myrin',
      lyrics: '[chorus]\nBless the Lord O my soul',
      verseArrangement: 'C1',
      isFavorite: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      tags: [
        { id: '1', name: 'Worship', createdAt: new Date() },
        { id: '2', name: 'Praise', createdAt: new Date() }
      ]
    }

    it('serializes song to text with correct headers', () => {
      const text = serializeSongToTxt(song)
      expect(text).toContain('Title: 10,000 Reasons')
      expect(text).toContain('Artist: Matt Redman')
      expect(text).toContain('Composer: Jonas Myrin')
      expect(text).toContain('Tags: Worship, Praise')
      expect(text).toContain('Arrangement: C1')
      expect(text).toContain('[chorus]\nBless the Lord O my soul')
    })

    it('serializes song to JSON object structure', () => {
      const jsonStr = serializeSongToJson(song)
      const parsed = JSON.parse(jsonStr)
      expect(parsed.title).toBe('10,000 Reasons')
      expect(parsed.artist).toBe('Matt Redman')
      expect(parsed.tagNames).toEqual(['Worship', 'Praise'])
    })
  })
})
