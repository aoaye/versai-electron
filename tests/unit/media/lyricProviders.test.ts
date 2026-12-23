import { discoverLyrics } from '../../../src/main/ipc/handlers/discoverLyrics'
import { classifyRecordingLink } from '../../../src/shared/recordingLink'

jest.mock('../../../src/db/repositories/songRepository', () => ({
  searchSongs: async () => [],
  getSongById: jest.fn()
}))
jest.mock('../../../src/main/modelManagerDriver', () => ({
  getModelManager: async () => ({ getActiveEngine: () => null })
}))
afterEach(() => jest.restoreAllMocks())

it('keeps pages when other sources fail and never sends draft evidence', async () => {
  const fetcher = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input))
    if (url.hostname === 'lrclib.net') return new Response(null, { status: 429 })
    if (url.searchParams.get('action') === 'query')
      return Response.json({
        query: {
          search: [
            { title: 'Morning Light', pageid: 1 },
            { title: 'Broken', pageid: 2 }
          ]
        }
      })
    if (url.searchParams.get('pageid') === '2') throw Error('offline')
    return Response.json({ parse: { text: '<div class="poem">Morning<br>Light</div>' } })
  })
  const result = await discoverLyrics(' Morning   Light ', '', 'private evidence')
  expect(result.matches).toMatchObject([{ text: 'Morning\nLight' }])
  expect(result.warnings.join(' ')).toMatch(/Wikisource.*LRCLIB limited/)
  expect(fetcher.mock.calls.map(([url]) => String(url)).join(' ')).not.toContain('private')
  expect(String(fetcher.mock.calls[0][0])).toContain('Morning+Light')
})
it('reports malformed results and API errors even when HTTP succeeds', async () => {
  jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () => Response.json({ error: { code: 'ratelimited' } }))
  expect(await discoverLyrics('Song', '')).toMatchObject({
    matches: [],
    warnings: [expect.stringContaining('LRCLIB'), expect.stringContaining('Wikisource limited')]
  })
})
it.each([
  ['https://music.youtube.com/watch?v=abcdefghijk', 'youtube'],
  ['https://youtu.be/abcdefghijk?t=3', 'youtube'],
  ['https://youtube.com/shorts/abcdefghijk', 'youtube'],
  ['https://youtube.com/watch?v=x', 'invalid'],
  ['https://host/file.MP4?download=true', 'file'],
  ['https://host/.srt', 'invalid'],
  ['https://me:pw@host/file.srt', 'invalid'],
  ['http://host/test.mp3', 'invalid']
])('classifies %s', (url, kind) => expect(classifyRecordingLink(url)).toBe(kind))
