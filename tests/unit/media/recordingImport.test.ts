import { existsSync, promises as fs } from 'node:fs'
import { withLinkedRecording } from '../../../src/media/linkedRecording'
import { searchOnlineLyrics } from '../../../src/media/onlineLyrics'

describe('linked recordings and lyric lookup', () => {
  afterEach(() => jest.restoreAllMocks())
  it('reads the linked file while it exists and then removes it', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('demo'))
    let seen = ''
    const value = await withLinkedRecording(
      'https://example.com/song.vtt',
      new AbortController().signal,
      async (file) => {
        seen = file
        return fs.readFile(file, 'utf8')
      }
    )
    expect(value).toBe('demo')
    expect(existsSync(seen)).toBe(false)
  })
  it('enforces download size before invoking the importer', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response('demo', { headers: { 'content-length': String(65 * 1024 * 1024) } })
      )
    const read = jest.fn()
    await expect(
      withLinkedRecording('https://example.com/song.mp3', new AbortController().signal, read)
    ).rejects.toThrow('64 MiB')
    expect(read).not.toHaveBeenCalled()
  })
  it('returns selectable catalog versions with usable text', async () => {
    const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          { id: 1, trackName: 'Song', artistName: 'Band', plainLyrics: null },
          { id: 2, trackName: 'Song', artistName: 'Choir', albumName: 'Live', plainLyrics: 'Hello' }
        ])
      )
    )
    expect(await searchOnlineLyrics('Song', 'Choir')).toEqual([
      { id: 2, title: 'Song', artist: 'Choir', album: 'Live', text: 'Hello' }
    ])
    expect(String(fetcher.mock.calls[0][0])).toContain('artist_name=Choir')
  })
})

describe('catalogue fallback', () => {
  afterEach(() => jest.restoreAllMocks())
  it('retries once with title only and uses synchronized lines without timestamps', async () => {
    const fetcher = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(
        Response.json([
          {
            id: 9,
            trackName: 'Light',
            artistName: 'Group',
            syncedLyrics: '[00:00.01][00:00.02]\n[00:02.03]First\n[00:06.75] Second'
          }
        ])
      )
    expect(await searchOnlineLyrics('Light', 'Wrong')).toMatchObject([{ text: 'First\nSecond' }])
    expect(String(fetcher.mock.calls[1][0])).toBe('https://lrclib.net/api/search?q=Light')
  })
})
