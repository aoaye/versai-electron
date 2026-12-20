import type { LyricSearchMatch } from '../shared/songModel/prepareLyrics'

/** Operator-initiated lookup. Send only the entered title and artist. */
export async function searchOnlineLyrics(
  title: string,
  artist: string
): Promise<LyricSearchMatch[]> {
  if (
    typeof title !== 'string' ||
    typeof artist !== 'string' ||
    !title.trim() ||
    title.length > 250 ||
    artist.length > 250
  )
    throw new Error('Enter a song title and an optional artist.')
  const url = new URL('https://lrclib.net/api/search')
  url.searchParams.set('track_name', title.trim())
  if (artist.trim()) url.searchParams.set('artist_name', artist.trim())
  const response = await fetch(url, {
    headers: { 'User-Agent': 'VersAI song editor (https://github.com/aoaye/versai-electron)' },
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Lyrics search is unavailable. Try again or paste lyrics.')
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw new Error('Unexpected lyrics search response.')
  return rows
    .filter(
      (row) =>
        row &&
        Number.isSafeInteger(row.id) &&
        typeof row.trackName === 'string' &&
        typeof row.artistName === 'string' &&
        typeof row.plainLyrics === 'string' &&
        row.plainLyrics.length <= 50000 &&
        row.plainLyrics.trim()
    )
    .slice(0, 12)
    .map((row) => ({
      id: row.id,
      title: row.trackName,
      artist: row.artistName,
      album: typeof row.albumName === 'string' ? row.albumName : '',
      text: row.plainLyrics
    }))
}
