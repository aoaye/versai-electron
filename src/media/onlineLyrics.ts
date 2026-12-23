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
  const signal = AbortSignal.timeout(10000)
  const strict = await lookup(title, artist, signal)
  if (strict.length) return strict
  return lookup(title, '', signal, true)
}

async function lookup(
  title: string,
  artist: string,
  signal: AbortSignal,
  broad = false
): Promise<LyricSearchMatch[]> {
  const url = new URL('https://lrclib.net/api/search')
  url.searchParams.set(broad ? 'q' : 'track_name', title.trim())
  if (artist.trim()) url.searchParams.set('artist_name', artist.trim())
  const response = await fetch(url, {
    headers: { 'User-Agent': 'VersAI song editor (https://github.com/aoaye/versai-electron)' },
    signal,
    redirect: 'error'
  })
  if (response.status === 429) throw Error('rate-limit')
  if (!response.ok) throw new Error('Lyrics search is unavailable. Try again or paste lyrics.')
  const rows: unknown = await response.json()
  if (!Array.isArray(rows)) throw new Error('Unexpected lyrics search response.')
  if (
    rows.length &&
    !rows.some((row) => typeof row?.trackName === 'string' && Number.isSafeInteger(row?.id))
  )
    throw Error('Invalid response')
  return rows
    .map((row) => {
      if (typeof row?.plainLyrics === 'string' && row.plainLyrics.trim()) return row
      if (typeof row?.syncedLyrics !== 'string' || row.syncedLyrics.length > 100000) return null
      const lines = row.syncedLyrics.split(/\r?\n/).flatMap((line: string) => {
        const text = /^(?:\[\d+:\d+(?:\.\d+)?\])+\s*(.+)$/.exec(line)?.[1]?.trim()
        return text ? [text] : []
      })
      return { ...row, plainLyrics: lines.join('\n') }
    })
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
