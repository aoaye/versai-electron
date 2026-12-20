import { extractVerse } from '../../../src/media/lyricWebCatalogue'
import { extractFirst } from '../../../src/media/recordingMethods'
import { rankLyrics, compareCues } from '../../../src/shared/songModel/lyricDiscovery'

it('reads only verse blocks and excludes scripts, navigation and verse numbers', () => {
  expect(
    extractVerse(
      '<nav>Elsewhere</nav><div class="ws-poem"><span class="ws-poem-versenum">3</span><span class="ws-poem-line">Light &amp; life</span><script>noise</script><span class="ws-poem-line">Every morning</span></div>'
    )
  ).toBe('Light & life\nEvery morning')
})
it('ranks by draft evidence and drops copies', () => {
  const first = { id: 1, title: 'Morning', artist: 'Band', album: '', text: 'By the river' }
  const next = { ...first, id: 2, text: 'Morning light over the hills' }
  expect(rankLyrics([first, next, { ...next, id: 3 }], 'Morning', '', 'Morning light')).toEqual([
    next,
    first
  ])
  expect(rankLyrics([first, next], 'Morning', '', '', [0, 1])).toEqual([next, first])
})
it('compares repeated lines and skips ambiguous variants', () => {
  const cues = [0, 4000].map((startMs) => ({
    startMs,
    endMs: startMs + 2000,
    lines: ['The light across the green hill']
  }))
  const ref = 'The light across the high hill'
  expect(compareCues(cues, ref).map((r) => r.time)).toEqual([0, 4000])
  expect(compareCues(cues, ref + '\nThe light across the tall hill')).toEqual([])
})
it('prefers captions, falls through empty OCR and honours cancellation', async () => {
  const controller = new AbortController()
  const ok = { source: 'audio', cues: [{ startMs: 0, endMs: 1, lines: ['Hello'] }] }
  const read = jest
    .fn()
    .mockRejectedValueOnce(Error('No track'))
    .mockResolvedValueOnce({ cues: [] })
    .mockResolvedValue(ok)
  expect(await extractFirst(['captions', 'ocr', 'audio'], controller.signal, read)).toBe(ok)
  expect(read.mock.calls.map((c) => c[0])).toEqual(['captions', 'ocr', 'audio'])
  controller.abort()
  await expect(extractFirst(['audio'], controller.signal, read)).rejects.toThrow()
  expect(read).toHaveBeenCalledTimes(3)
})
