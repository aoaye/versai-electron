import { SongWithTags } from '../../../shared/types'
import {
  exportSong,
  importSongs,
  type ImportedSong,
  type SongImportResult
} from '../../../shared/songModel'

export interface ParsedSong {
  title: string
  artist: string | null
  composer: string | null
  lyrics: string | null
  verseArrangement: string | null
  isFavorite: boolean
  tagNames: string[]
}

function projectImported(song: ImportedSong): ParsedSong {
  return {
    title: song.title,
    artist: song.artist,
    composer: song.composer,
    lyrics: song.projectedLyrics,
    verseArrangement: song.projectedVerseArrangement,
    isFavorite: song.isFavorite,
    tagNames: song.tagNames
  }
}

/**
 * Legacy entry point retained for lyric-only characterization (TXT/JSON). VRS-324 routes
 * chordful imports through {@link importSongs} directly. This wrapper preserves the pre-324
 * ParsedSong shape so tests and legacy call sites still compile while we migrate.
 */
export function parseImportedSong(content: string, fileName: string): ParsedSong[] {
  const result = importSongs(content, fileName)
  return result.songs.map(projectImported)
}

/**
 * Structure-aware entry used by the App and MediaSection wiring. Returns both imported songs and
 * the capability report.
 */
export function importSongsWithReport(content: string, fileName: string): SongImportResult {
  return importSongs(content, fileName)
}

export function serializeSongToTxt(song: SongWithTags): string {
  const { content } = exportSong('txt', {
    title: song.title,
    artist: song.artist,
    composer: song.composer,
    tagNames: song.tags.map((t) => t.name),
    structure: {
      version: {
        id: song.latestVersionId ?? 'export-tip',
        songId: song.id,
        createdAt: song.updatedAt,
        meta: {
          originalKey: null,
          defaultKey: null,
          tempoBpm: null,
          timeSignature: null,
          label: null
        },
        projectedLyrics: song.lyrics ?? null,
        projectedVerseArrangement: song.verseArrangement ?? null
      },
      definitions: [],
      lines: [],
      arrangements: [],
      occurrences: [],
      chords: []
    },
    projectedLyrics: song.lyrics ?? null,
    projectedVerseArrangement: song.verseArrangement ?? null
  })
  return content.trim()
}

export function serializeSongToJson(song: SongWithTags): string {
  const exportObject = {
    title: song.title,
    artist: song.artist,
    composer: song.composer,
    lyrics: song.lyrics,
    verseArrangement: song.verseArrangement,
    isFavorite: song.isFavorite,
    tagNames: song.tags.map((t) => t.name)
  }
  return JSON.stringify(exportObject, null, 2)
}
