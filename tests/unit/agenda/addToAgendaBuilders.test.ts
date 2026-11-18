import {
  buildBlankAgendaItem,
  buildDeckAgendaItem,
  buildMediaAgendaItem,
  buildPickedMediaAgendaItem,
  buildScriptureAgendaItem,
  buildSongAgendaItem,
  insertAgendaItems,
  parseImportedDocumentToSlides
} from '../../../src/renderer/src/agenda/addToAgendaBuilders'
import type { ProjectItem } from '../../../src/shared/types'

const existing: ProjectItem[] = [
  { id: 'a', title: 'A', type: 'song' },
  { id: 'b', title: 'B', type: 'song' }
]

describe('insertAgendaItems', () => {
  it('inserts after the active item or appends', () => {
    const item: ProjectItem = { id: 'c', title: 'C', type: 'song' }
    expect(insertAgendaItems(existing, 'a', item, 'after-active').map((i) => i.id)).toEqual([
      'a',
      'c',
      'b'
    ])
    expect(insertAgendaItems(existing, 'a', item, 'append').map((i) => i.id)).toEqual([
      'a',
      'b',
      'c'
    ])
  })
})

describe('agenda builders', () => {
  it('buildScriptureAgendaItem inserts after active and always selects', () => {
    const plan = buildScriptureAgendaItem({
      now: 100,
      title: 'John 3:16 (KJV)',
      slides: [{ id: 'scripture-1', text: 'For God' }],
      scriptureSelection: {
        translationId: 'KJV',
        segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
      }
    })
    expect(plan.item.id).toBe('scripture-100')
    expect(plan.item.type).toBe('scripture')
    expect(plan.insert).toBe('after-active')
    expect(plan.select).toBe('always')
    expect(plan.slides).toHaveLength(1)
    expect(plan.item.scriptureSelection?.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }
    ])
  })

  it('buildSongAgendaItem splits lyrics and selects only if empty', () => {
    const plan = buildSongAgendaItem({
      now: 200,
      song: { id: 'song-9', title: 'Grace', lyrics: 'V1\n\nChorus' }
    })
    expect(plan.item.id).toBe('song-song-9-200')
    expect(plan.slides.map((s) => s.text)).toEqual(['V1', 'Chorus'])
    expect(plan.insert).toBe('after-active')
    expect(plan.select).toBe('if-empty')
  })

  it('buildDeckAgendaItem uses parse fallback id and always selects', () => {
    const plan = buildDeckAgendaItem({ now: 300, title: 'Deck', content: null })
    expect(plan.item.id).toBe('presentation-300')
    expect(plan.slides).toEqual([{ id: 'presentation-300-1', text: 'Deck' }])
    expect(plan.item.loop).toBe(true)
    expect(plan.select).toBe('always')
  })

  it('buildMediaAgendaItem has empty slides, loops backgrounds, and records libraryMediaId', () => {
    const plan = buildMediaAgendaItem({
      now: 400,
      media: {
        id: 'media-lib-1',
        title: 'Loop',
        filePath: '/bg.mp4',
        mediaType: 'background',
        loop: null,
        preload: null
      }
    })
    expect(plan.item.id).toBe('media-400')
    expect(plan.item.libraryMediaId).toBe('media-lib-1')
    expect(plan.slides).toEqual([])
    expect(plan.item.loop).toBe(true)
    expect(plan.insert).toBe('after-active')
  })

  it('buildDeckAgendaItem records librarySlideId when provided', () => {
    const plan = buildDeckAgendaItem({
      now: 450,
      title: 'Welcome Deck',
      content: JSON.stringify([{ id: 's1', text: 'Hi' }]),
      librarySlideId: 'deck-lib-7'
    })
    expect(plan.item.librarySlideId).toBe('deck-lib-7')
    expect(plan.slides).toHaveLength(1)
  })

  it('buildPickedMediaAgendaItem infers audio/image and appends', () => {
    const audio = buildPickedMediaAgendaItem({ now: 1, filePath: '/music/song.mp3' })
    expect(audio.item.mediaType).toBe('audio')
    expect(audio.item.title).toBe('song')
    expect(audio.insert).toBe('append')
    expect(audio.select).toBe('if-empty')

    const image = buildPickedMediaAgendaItem({ now: 2, filePath: '/img/photo.png' })
    expect(image.item.mediaType).toBe('image')
  })

  it('buildBlankAgendaItem appends placeholder slides per type', () => {
    const song = buildBlankAgendaItem({ now: 5, type: 'song', count: 3 })
    expect(song.item.title).toBe('New Worship Song 3')
    expect(song.slides).toHaveLength(2)
    expect(song.slides[0]?.roleContent?.title).toBe('New Worship Song 3')
    expect(song.slides[0]?.roleContent?.body).toBeTruthy()
    expect(song.insert).toBe('append')
    expect(song.select).toBe('if-empty')

    const other = buildBlankAgendaItem({ now: 7, type: 'other', count: 1 })
    expect(other.slides[0]?.roleContent?.caption).toBeTruthy()
    expect(other.slides[0]?.roleContent?.title).toBe('New Item 1')

    const scripture = buildBlankAgendaItem({ now: 6, type: 'scripture', count: 1 })
    expect(scripture.item.title).toContain('Scripture')
    expect(scripture.slides).toHaveLength(1)
    expect(scripture.slides[0]?.roleContent).toBeUndefined()
  })
})

describe('parseImportedDocumentToSlides', () => {
  it('parses a JSON array of strings', () => {
    const result = parseImportedDocumentToSlides('["A","B"]', 'json', 'doc-1', 'File')
    expect(result.docType).toBe('presentation')
    expect(result.slides.map((s) => s.text)).toEqual(['A', 'B'])
  })

  it('parses a song-shaped JSON object', () => {
    const result = parseImportedDocumentToSlides(
      JSON.stringify({
        type: 'song',
        title: 'Hymn',
        verses: ['V1', { name: 'Chorus', text: 'C' }]
      }),
      'json',
      'doc-1',
      'File'
    )
    expect(result.docType).toBe('song')
    expect(result.title).toBe('Hymn')
    expect(result.slides[1].text).toBe('Chorus\nC')
  })

  it('falls back to the raw string when JSON is invalid', () => {
    const result = parseImportedDocumentToSlides('{nope', 'json', 'doc-1', 'File')
    expect(result.slides).toEqual([{ id: 'doc-1-1', text: '{nope' }])
  })

  it('treats chordpro as a song and strips chords', () => {
    const result = parseImportedDocumentToSlides('[C]Hello [G]world', 'chordpro', 'doc-1', 'File')
    expect(result.docType).toBe('song')
    expect(result.slides[0].text).toBe('Hello world')
  })

  it('splits plain text on blank lines', () => {
    const result = parseImportedDocumentToSlides('One\n\nTwo', 'txt', 'doc-1', 'Notes')
    expect(result.docType).toBe('presentation')
    expect(result.slides.map((s) => s.text)).toEqual(['One', 'Two'])
  })

  it('uses Empty Document when content is blank', () => {
    const result = parseImportedDocumentToSlides('', 'txt', 'doc-1', 'Notes')
    expect(result.slides).toEqual([{ id: 'doc-1-1', text: 'Empty Document' }])
  })
})

describe('buildScriptureAgendaItem scriptureSelection copy-through', () => {
  it('copies scriptureSelection onto plan.item', () => {
    const scriptureSelection = {
      translationId: 'KJV',
      segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
    }
    const plan = buildScriptureAgendaItem({
      now: 300,
      title: 'John 3:16 (KJV)',
      slides: [{ id: 's1', text: 'For God' }],
      scriptureSelection
    })
    expect(plan.item.scriptureSelection).toEqual(scriptureSelection)
  })
})
