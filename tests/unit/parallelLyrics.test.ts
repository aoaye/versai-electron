import { lyricPage } from '../../src/shared/lyricPages'
import type { OutputProfile } from '../../src/shared/types'
const slide = {
  id: 'cue',
  text: 'One\nTwo\nThree\nFour',
  alternateLyrics: { translation: 'واحد\nاثنان\nثلاثة\nأربعة', transliteration: 'a\nb\nc\nd' }
}
const profile: OutputProfile = {
  id: 'audience',
  translationDisplay: 'primary',
  backgroundMode: 'theme',
  maxLinesPerSlide: 2
}
test('pairs page boundaries across scripts and keeps the original cue intact', () => {
  expect(lyricPage(slide, { ...profile, lyricLanguage: 'bilingual' }, 1, 2).text).toBe(
    'Three\nFour\nثلاثة\nأربعة'
  )
  expect(lyricPage(slide, { ...profile, lyricLanguage: 'transliteration' }, 0, 2).text).toBe('a\nb')
  expect(lyricPage(slide, profile, 0, 2).text).toBe('One\nTwo')
  expect(slide.text).toContain('Four')
})
test('unmatched lines fall back to the original on paginated outputs', () => {
  expect(
    lyricPage(
      { ...slide, alternateLyrics: { translation: 'Uno' } },
      { ...profile, lyricLanguage: 'translation' },
      1,
      2
    ).text
  ).toBe('Three\nFour')
})
