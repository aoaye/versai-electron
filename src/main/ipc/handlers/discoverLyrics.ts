import { getSongById, searchSongs } from '../../../db/repositories/songRepository'
import { searchOnlineLyrics } from '../../../media/onlineLyrics'
import { searchVersePages } from '../../../media/lyricWebCatalogue'
import { rankLyrics } from '../../../shared/songModel/lyricDiscovery'
import type { LyricSearchMatch } from '../../../shared/songModel/prepareLyrics'
import { getModelManager } from '../../modelManagerDriver'
import { cosineSimilarity } from '../../speakerDiarization/clusterCentroidStore'

async function local(title: string): Promise<LyricSearchMatch[]> {
  const songs = await searchSongs(title, 6)
  const rows = await Promise.all(songs.slice(0, 6).map((s) => getSongById(s.id)))
  return rows.flatMap((s) =>
    s?.lyrics
      ? [
          {
            id: 'song-' + s.id,
            title: s.title,
            artist: s.artist ?? '',
            album: '',
            text: s.lyrics,
            source: 'Library'
          }
        ]
      : []
  )
}
async function similarities(query: string, rows: LyricSearchMatch[]): Promise<number[]> {
  if (rows.length < 2) return []
  const manager = await getModelManager()
  if (!manager.getActiveEngine()) return []
  const signal = AbortSignal.timeout(3500)
  const q = await manager.embedWithActive([query], 'query', { signal })
  const candidates = await manager.embedWithActive(
    rows.map((row) => [row.title, row.artist, row.text.slice(0, 420)].join(' ')),
    'passage',
    { signal }
  )
  if (q.epoch !== candidates.epoch || !q.vectors[0]) return []
  return candidates.vectors.map((v) => cosineSimilarity(q.vectors[0], v))
}
export async function discoverLyrics(
  title: string,
  artist: string,
  evidence = ''
): Promise<LyricSearchMatch[]> {
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 250 ||
    typeof artist !== 'string' ||
    artist.length > 250 ||
    typeof evidence !== 'string' ||
    evidence.length > 2000
  )
    throw Error('Enter a song title and optional artist.')
  const sources = await Promise.allSettled([
    local(title),
    searchOnlineLyrics(title, artist),
    searchVersePages(title.trim())
  ])
  const rows = sources.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  if (!rows.length && sources.slice(1).some((r) => r.status === 'rejected'))
    throw Error('Online search incomplete. Check your connection or paste lyrics.')
  const scores = await similarities([title, artist, evidence.slice(0, 420)].join(' '), rows).catch(
    () => []
  )
  return rankLyrics(rows, title, artist, evidence, scores)
}
