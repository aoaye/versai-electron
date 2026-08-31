import {
  parseLyricsIntoSections,
  deriveArrangementString,
  stripSectionMarkers
} from '../../../src/renderer/src/utils/lyricsParser'

describe('parseLyricsIntoSections', () => {
  it('returns empty array for empty/null input', () => {
    expect(parseLyricsIntoSections('')).toEqual([])
    expect(parseLyricsIntoSections('   ')).toEqual([])
  })

  it('returns a single unlabelled verse for plain text with no markers', () => {
    const result = parseLyricsIntoSections('Amazing grace\nHow sweet the sound')
    expect(result).toHaveLength(1)
    expect(result[0].type).toBe('verse')
    expect(result[0].label).toBe('')
    expect(result[0].content).toBe('Amazing grace\nHow sweet the sound')
  })

  it('parses a single [verse] marker', () => {
    const lyrics = '[verse]\nAmazing grace\nHow sweet the sound'
    const result = parseLyricsIntoSections(lyrics)
    expect(result).toHaveLength(1)
    expect(result[0].type).toBe('verse')
    expect(result[0].label).toBe('Verse 1')
    expect(result[0].content).toBe('Amazing grace\nHow sweet the sound')
  })

  it('parses multiple sections and auto-numbers each type independently', () => {
    const lyrics = [
      '[verse]',
      'Line one',
      '',
      '[chorus]',
      'Chorus line',
      '',
      '[verse]',
      'Line two'
    ].join('\n')

    const result = parseLyricsIntoSections(lyrics)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ type: 'verse', label: 'Verse 1' })
    expect(result[1]).toMatchObject({ type: 'chorus', label: 'Chorus 1' })
    expect(result[2]).toMatchObject({ type: 'verse', label: 'Verse 2' })
  })

  it('is case-insensitive for marker tokens', () => {
    const lyrics = '[Verse]\nLine\n[CHORUS]\nChorus line'
    const result = parseLyricsIntoSections(lyrics)
    expect(result[0].type).toBe('verse')
    expect(result[1].type).toBe('chorus')
  })

  it('supports all five section types', () => {
    const lyrics = '[verse]\nV\n[chorus]\nC\n[bridge]\nB\n[tag]\nT\n[outro]\nO'
    const result = parseLyricsIntoSections(lyrics)
    const types = result.map((s) => s.type)
    expect(types).toEqual(['verse', 'chorus', 'bridge', 'tag', 'outro'])
  })

  it('trims whitespace from section content', () => {
    const lyrics = '[verse]\n\n  Line one  \n\n'
    const result = parseLyricsIntoSections(lyrics)
    expect(result[0].content).toBe('Line one')
  })

  it('falls back to verse for unrecognised marker tokens', () => {
    const lyrics = '[unknown]\nSome content'
    const result = parseLyricsIntoSections(lyrics)
    expect(result[0].type).toBe('verse')
  })

  it('assigns correct 0-based index to each section', () => {
    const lyrics = '[verse]\nA\n[chorus]\nB\n[bridge]\nC'
    const result = parseLyricsIntoSections(lyrics)
    expect(result.map((s) => s.index)).toEqual([0, 1, 2])
  })

  it('keeps content before the first marker as an unmarked intro section', () => {
    const lyrics = 'intro text kept\n[verse]\nActual content'
    const result = parseLyricsIntoSections(lyrics)
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ type: 'verse', label: '', content: 'intro text kept' })
    expect(result[1]).toMatchObject({
      type: 'verse',
      label: 'Verse 1',
      content: 'Actual content'
    })
  })

  it('skips whitespace-only content before the first marker', () => {
    const lyrics = '   \n\n[verse]\nActual content'
    const result = parseLyricsIntoSections(lyrics)
    expect(result).toHaveLength(1)
    expect(result[0].content).toBe('Actual content')
  })
})

describe('deriveArrangementString', () => {
  it('returns empty string for empty sections', () => {
    expect(deriveArrangementString([])).toBe('')
  })

  it('builds correct arrangement string', () => {
    const lyrics = '[verse]\nA\n[chorus]\nB\n[verse]\nC\n[bridge]\nD'
    const sections = parseLyricsIntoSections(lyrics)
    expect(deriveArrangementString(sections)).toBe('V1 C2 V3 B4')
  })

  it('omits unmarked intro from the arrangement string', () => {
    const lyrics = 'spoken intro\n[verse]\nA\n[chorus]\nB'
    const sections = parseLyricsIntoSections(lyrics)
    expect(sections[0]?.label).toBe('')
    expect(deriveArrangementString(sections)).toBe('V1 C2')
  })

  it('uses correct shortcodes for all types', () => {
    const lyrics = '[verse]\nA\n[chorus]\nB\n[bridge]\nC\n[tag]\nD\n[outro]\nE'
    const sections = parseLyricsIntoSections(lyrics)
    // deriveArrangementString uses sequential (index+1) not per-type count
    expect(deriveArrangementString(sections)).toBe('V1 C2 B3 T4 O5')
  })
})

describe('stripSectionMarkers', () => {
  it('removes all [type] marker lines', () => {
    const lyrics = '[verse]\nAmazing grace\n\n[chorus]\nMy chains are gone'
    const result = stripSectionMarkers(lyrics)
    expect(result).not.toContain('[verse]')
    expect(result).not.toContain('[chorus]')
    expect(result).toContain('Amazing grace')
    expect(result).toContain('My chains are gone')
  })

  it('preserves blank lines between sections', () => {
    const lyrics = '[verse]\nLine 1\n\n[chorus]\nLine 2'
    const result = stripSectionMarkers(lyrics)
    // Marker lines are removed; blank lines and content lines remain
    expect(result).toContain('Line 1')
    expect(result).toContain('Line 2')
    expect(result).not.toContain('[verse]')
    expect(result).not.toContain('[chorus]')
  })

  it('handles text with no markers gracefully', () => {
    const plain = 'Just plain lyrics\nNo markers here'
    expect(stripSectionMarkers(plain)).toBe(plain)
  })

  it('removes markers regardless of case', () => {
    const lyrics = '[Verse]\nLine\n[CHORUS]\nChorus'
    const result = stripSectionMarkers(lyrics)
    expect(result).not.toMatch(/\[/i)
  })
})
