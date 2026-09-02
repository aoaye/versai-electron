import { filterSuppressedFindings } from '../../shared/songModel/anomalyReviewTypes'
import { detectSongAnomalies } from '../../shared/songModel/detectSongAnomalies'
import {
  buildVersionCandidateLibraryEntry,
  detectVersionCandidates
} from '../../shared/songModel/detectVersionCandidates'
import type { AnomalyReviewScanResult } from '../../shared/songModel/anomalyReviewTypes'
import type { PersistedSongStructure } from '../../shared/songModel/types'
import { getAllSongs, getSongStructure } from './songRepository'
import { listAnomalyReviewDecisions } from './songAnomalyReviewRepository'

const LIBRARY_SCAN_LIMIT = 100

export async function scanSongAnomalies(
  songId: string,
  structure: PersistedSongStructure
): Promise<AnomalyReviewScanResult> {
  const deterministic = detectSongAnomalies(structure, songId)
  const decisions = await listAnomalyReviewDecisions(structure.version.id)
  const anomalies = filterSuppressedFindings(
    deterministic.anomalies,
    deterministic.sourceHash,
    decisions
  )

  const library: import('../../shared/songModel/detectVersionCandidates').VersionCandidateLibraryEntry[] =
    []
  const allSongs = await getAllSongs()
  for (const song of allSongs.slice(0, LIBRARY_SCAN_LIMIT)) {
    if (song.id === songId) continue
    const otherStructure = await getSongStructure(song.id)
    if (!otherStructure) continue
    library.push(
      buildVersionCandidateLibraryEntry(
        song.id,
        song.title,
        otherStructure,
        song.latestVersionId ?? null
      )
    )
  }

  const versionSuggestions = filterSuppressedFindings(
    detectVersionCandidates(structure, songId, library),
    deterministic.sourceHash,
    decisions
  )

  return {
    sourceHash: deterministic.sourceHash,
    anomalies,
    versionSuggestions
  }
}
