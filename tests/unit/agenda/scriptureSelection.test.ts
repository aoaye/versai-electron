import { expandServiceTemplateWithDisplayFit } from '../../../src/renderer/src/templates/presetTemplates'
import { buildScriptureSlides } from '../../../src/renderer/src/utils/scriptureSlides'
import { agendaScriptureSelection } from '../../../src/renderer/src/agenda/scriptureSelection'
import type { ProjectItem, ProjectSlide } from '../../../src/shared/types'
const item: ProjectItem = { id: 'a', type: 'scripture', title: 'Saved passage' }
function slide(reference: string): ProjectSlide {
  return {
    id: 'old',
    text: '',
    scripture: { arrangement: 'stacked', primary: { reference, label: 'WEB', text: '' } }
  }
}
it('recovers all pages before the book catalog loads and collapses repeats', () => {
  expect(
    agendaScriptureSelection(
      item,
      [slide('John 3:16'), slide('John 3:16'), slide('John 3:17'), slide('John 4:1')],
      [],
      'WEB'
    )
  ).toEqual({
    translationId: 'WEB',
    segments: [
      { bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 17 },
      { bookName: 'John', bookNumber: 43, chapter: 4, start: 1, end: 1 }
    ]
  })
})
it('prefers a saved selection and refuses an incomplete slide fallback', () => {
  const scriptureSelection = {
    translationId: 'ASV',
    segments: [{ bookName: 'John', bookNumber: 43, chapter: 3 }]
  }
  expect(
    agendaScriptureSelection({ ...item, scriptureSelection }, [slide('Genesis 1:1')], [], 'WEB')
  ).toEqual(scriptureSelection)
  expect(
    agendaScriptureSelection(item, [slide('John 3:16'), slide('unknown')], [], 'WEB')
  ).toBeNull()
})

it('restores the start of a continuous cross-chapter legacy slide without guessing chapter length', () => {
  const rows = [
    [3, 36],
    [4, 1]
  ].map(([chapter, verse]) => ({
    translationId: 'WEB',
    id: String(chapter),
    bookNumber: 43,
    bookName: 'John',
    bookAbbreviation: 'Jn',
    chapter,
    verse,
    text: 'text'
  }))
  const slides = buildScriptureSlides(rows, {
    layout: 'continuous',
    translationLabel: 'WEB',
    rangeStart: 1,
    rangeEnd: 36,
    referenceLabel: 'John 3:36–4:1'
  })
  expect(agendaScriptureSelection(item, slides, [], 'WEB')?.segments).toEqual([
    { bookName: 'John', bookNumber: 43, chapter: 3, start: 36, end: 36 }
  ])
})

it('recovers tagged suggestions saved with an unrelated viewer chapter', () => {
  const tagged = slide('John 3:16')
  tagged.scripture!.suggestionId = 'JHN.3.16'
  const scriptureSelection = {
    translationId: 'WEB',
    segments: [{ bookName: 'John', bookNumber: 43, chapter: 2, start: 1, end: 1 }]
  }
  expect(
    agendaScriptureSelection({ ...item, scriptureSelection }, [tagged], [], 'WEB')?.segments
  ).toEqual([{ bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 16 }])
})

it('recovers missing middle verses even when both saved endpoints match', () => {
  const slides = [16, 17, 18].map((v) => slide('John 3:' + v))
  slides[0]!.scripture!.suggestionId = 'JHN.3.16'
  const scriptureSelection = {
    translationId: 'WEB',
    segments: [16, 18].map((v) => ({
      bookName: 'John',
      bookNumber: 43,
      chapter: 3,
      start: v,
      end: v
    }))
  }
  expect(
    agendaScriptureSelection({ ...item, scriptureSelection }, slides, [], 'WEB')?.segments
  ).toEqual([{ bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 18 }])
})

it('preserves verified stored chapter lengths on continuous tagged slides', () => {
  const tagged = slide('John 3:35–4:2')
  tagged.scripture!.suggestionId = 'JHN.3.35'
  const scriptureSelection = {
    translationId: 'WEB',
    segments: [
      { bookName: 'John', bookNumber: 43, chapter: 3, start: 35, end: 36 },
      { bookName: 'John', bookNumber: 43, chapter: 4, start: 1, end: 2 }
    ]
  }
  expect(agendaScriptureSelection({ ...item, scriptureSelection }, [tagged], [], 'WEB')).toEqual(
    scriptureSelection
  )
})

it('opens the first verse even if stored tagged segments arrived in reverse order', () => {
  const tagged = slide('John 3:36–4:1')
  tagged.scripture!.suggestionId = 'JHN.3.36'
  const segments = [
    { bookName: 'John', bookNumber: 43, chapter: 3, start: 36, end: 36 },
    { bookName: 'John', bookNumber: 43, chapter: 4, start: 1, end: 1 }
  ]
  const scriptureSelection = { translationId: 'WEB', segments: [...segments].reverse() }
  expect(
    agendaScriptureSelection({ ...item, scriptureSelection }, [tagged], [], 'WEB')?.segments
  ).toEqual(segments)
})

it('uses the tagged slide translation when stale viewer coordinates happen to match', () => {
  const tagged = slide('John 3:16')
  tagged.contentKind = 'scripture'
  tagged.id = 'scripture-ASV-43-3-16'
  tagged.scripture!.suggestionId = 'JHN.3.16'
  const scriptureSelection = {
    translationId: 'WEB',
    segments: [{ bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 16 }]
  }
  expect(
    agendaScriptureSelection({ ...item, scriptureSelection }, [tagged], [], 'WEB')?.translationId
  ).toBe('ASV')
})

it.each(['per-verse', 'continuous'] as const)(
  'restores scripture from legacy and current %s templates',
  async (layout) => {
    const verses = [16, 17].map((verse) => ({
      id: String(verse),
      bookNumber: 43,
      bookName: 'John',
      bookAbbreviation: 'Jn',
      chapter: 3,
      verse,
      translationId: 'WEB',
      text: 'Verse ' + verse
    }))
    const slides = buildScriptureSlides(verses, {
      layout,
      translationLabel: 'WEB',
      rangeStart: 16,
      rangeEnd: 17
    })
    const selection = agendaScriptureSelection(item, slides, [], 'WEB')!
    for (const scriptureSelection of [undefined, selection]) {
      const expanded = await expandServiceTemplateWithDisplayFit({
        id: 'custom',
        name: 'Custom',
        description: '',
        items: [
          {
            type: 'scripture',
            title: 'Reading',
            slides: slides.map((slide) => slide.text),
            scriptureSelection
          }
        ]
      })
      const row = expanded.items[0]!
      expect(
        agendaScriptureSelection(
          row,
          expanded.slidesByItemId[row.id]!,
          [],
          scriptureSelection ? 'ASV' : 'WEB'
        )
      ).toEqual(selection)
    }
  }
)
it.each([
  'Scripture Reading\n\n[Book Chapter:Verse]',
  'John 3:16 (WEB)\n\n',
  'Johnathan 3:16 (WEB)\n\nText',
  'John 3:16\n\nText'
])('ignores ambiguous template text %s', (text) => {
  expect(agendaScriptureSelection(item, [{ id: 'old', text }], [], 'WEB')).toBeNull()
})
