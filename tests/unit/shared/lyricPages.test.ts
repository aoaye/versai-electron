import { splitSectionForTarget, lyricPage } from '../../../src/shared/lyricPages'
it.each([2, 3, 4, 5, 6])('balances %i lines', (n) => {
  const lines = Array.from({ length: n }, (_, i) => String(i))
  const pages = splitSectionForTarget(lines.join('\n'), 3)
  expect(pages.join('\n')).toBe(lines.join('\n'))
  expect(pages.every((p) => [2, 3].includes(p.split('\n').length))).toBe(true)
})
it('keeps the parent stable and respects stanzas', () => {
  const slide = { id: 'a', text: 'a\nb\n\nc\nd' }
  const profile = { id: 'audience' as const, enabled: true, backgroundMode: 'theme' as const }
  expect(lyricPage(slide, profile, 1, 2)).toBe(slide)
  expect(lyricPage(slide, { ...profile, maxLinesPerSlide: 4 }, 1, 2).text).toBe('c\nd')
})
