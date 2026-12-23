/** @jest-environment jsdom */
import { lyricsToSlidesWithDisplayFitAndTracking } from '../../../src/renderer/src/utils/lyricsSlidesWithDisplayFit'
import { buildPersistedStructureFromLyrics } from '../../../src/shared/songModel/buildFromLyrics'
import { structureWithReviewedPages } from '../../../src/shared/songModel/prepareLyrics'

it('labels reviewed pages by performed section and leaves mixed sections unlabelled', async () => {
  const lyrics = '[verse]\nFirst\nNext\n[chorus]\nSecond\n[chorus]\nSecond'
  const structure = buildPersistedStructureFromLyrics({ songId: 'song', lyrics })
  const getStructure = jest
    .fn()
    .mockResolvedValueOnce({
      success: true,
      data: structureWithReviewedPages(structure, [['First'], ['Next'], ['Second'], ['Second']])
    })
    .mockResolvedValueOnce({
      success: true,
      data: structureWithReviewedPages(structure, [['First', 'Next', 'Second'], ['Second']])
    })
  Object.assign(window, { api: { songs: { getStructure } } })
  const render = (): ReturnType<typeof lyricsToSlidesWithDisplayFitAndTracking> =>
    lyricsToSlidesWithDisplayFitAndTracking(lyrics, 'live', { songId: 'song' })
  const first = await render()
  expect(first.slides.map((s) => s.roleContent?.section)).toEqual([
    'Verse 1',
    'Verse 1',
    'Chorus 1',
    'Chorus 2'
  ])
  expect(first.slides.map((s) => s.roleContent?.body)).toEqual([
    'First',
    'Next',
    'Second',
    'Second'
  ])
  const mixed = await render()
  expect(mixed.slides.map((s) => s.roleContent?.section)).toEqual([undefined, 'Chorus 2'])
})
