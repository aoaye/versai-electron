import { useRef, useState } from 'react'
import {
  importSongs,
  reportRequiresReview,
  type ImportedSong,
  type ImportCapabilityReport
} from '../../../shared/songModel'
import type { SongWithTags } from '../../../shared/types'
import { useToast } from '../components/ui'
import { useSongStore } from '../stores'
import type { SongImportReviewDialogProps } from '../components/workspace/dialogs/SongImportReviewDialog'

const formats = [
  { name: 'JSON song or songbook', extensions: ['json'] },
  { name: 'Text lyrics', extensions: ['txt'] },
  { name: 'ChordPro', extensions: ['chordpro', 'pro', 'chopro', 'cho', 'crd'] },
  { name: 'OpenSong or OpenLyrics', extensions: ['xml'] }
]
interface Batch {
  reports: ImportCapabilityReport[]
  songs: ImportedSong[]
  problems: string[]
}
const empty: Batch = { reports: [], songs: [], problems: [] }
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

async function readBatch(paths: string[]): Promise<Batch> {
  const batch: Batch = { reports: [], songs: [], problems: [] }
  for (const path of paths) {
    const name = path.split(/[/\\]/).pop() || path
    try {
      const file = await window.api.fs.readFile(path)
      if (!file.success) throw new Error(file.error?.message || 'Cannot read this file.')
      if (!file.data?.trim()) throw new Error('Empty file.')
      const { songs, report } = importSongs(file.data.replace(/^\uFEFF/, ''), name)
      if (
        songs.some(
          (song) =>
            !song.meta ||
            !Array.isArray(song.structure?.chords) ||
            !Array.isArray(song.structure?.occurrences)
        )
      )
        throw new Error('Incomplete song structure. Check the exported file.')
      // The interchange adapter falls back to plain text. Never save malformed files as lyrics.
      if (/\.json$/i.test(name) && report.format !== 'json') throw new Error('Invalid song JSON.')
      if (/\.xml$/i.test(name) && !['opensong', 'openlyrics'].includes(report.format))
        throw new Error('Expected OpenSong or OpenLyrics XML.')
      if (!songs.length) throw new Error(report.discarded[0]?.reason || 'No songs found.')
      batch.reports.push(report)
      batch.songs.push(...songs)
    } catch (error) {
      batch.problems.push(name + ' — ' + errorMessage(error))
    }
  }
  return batch
}

function requiresReview(batch: Batch): boolean {
  return (
    batch.songs.length !== 1 ||
    batch.problems.length > 0 ||
    batch.reports.some(
      (report) =>
        reportRequiresReview(report) ||
        ['opensong', 'openlyrics', 'chordpro'].includes(report.format)
    ) ||
    batch.songs.some(
      ({ structure, meta }) =>
        structure.chords.length > 0 ||
        [meta.originalKey, meta.defaultKey, meta.tempoBpm, meta.timeSignature].some(
          (value) => value != null
        )
    )
  )
}

async function saveSong(song: ImportedSong): Promise<string> {
  const songId = 'song-' + crypto.randomUUID()
  const res = await window.api.songs.saveContentVersion({
    songId,
    title: song.title,
    artist: song.artist,
    composer: song.composer,
    isFavorite: song.isFavorite,
    tags: song.tagNames,
    structure: song.structure,
    projectedLyrics: song.projectedLyrics,
    projectedVerseArrangement: song.projectedVerseArrangement,
    createIfMissing: true
  })
  if (!res.success) throw new Error(res.error?.message || 'Could not save this song.')
  return songId
}

export function useSongImport(preview?: (song: SongWithTags) => void): {
  startImport: () => Promise<void>
  reviewProps: SongImportReviewDialogProps
} {
  const { toast, updateToast } = useToast()
  const [duplicates, setDuplicates] = useState<Set<number>>(new Set())
  const [batch, setBatch] = useState<Batch>(empty)
  const [progress, setProgress] = useState<number | null>(null)
  const stop = useRef(false)
  const running = useRef(false)

  async function commit(input: Batch): Promise<void> {
    if (running.current || !input.songs.length) return
    running.current = true
    stop.current = false
    const saved: string[] = []
    const problems: string[] = []
    const total = input.songs.length
    setProgress(0)
    try {
      for (const song of input.songs) {
        if (stop.current) break
        try {
          saved.push(await saveSong(song))
        } catch (error) {
          problems.push(song.title + ' — ' + errorMessage(error))
        }
        setProgress(saved.length + problems.length)
      }
      const skipped = total - saved.length - problems.length
      if (skipped) problems.push(skipped + ' songs skipped because you stopped the import.')
      setBatch(problems.length ? { ...empty, problems } : empty)
      setProgress(null)
      if (!saved.length) return
      toast(
        total === 1
          ? `Imported song "${input.songs[0].title}".`
          : `Imported ${saved.length} of ${total} songs.`,
        problems.length ? 'warning' : 'success'
      )
      try {
        await useSongStore.getState().fetchSongs()
        if (preview && total === 1) {
          const persisted = await window.api.songs.getById(saved[0])
          if (persisted.data) preview(persisted.data)
        }
      } catch {
        toast('Songs were saved. Reopen the library to refresh the list.', 'warning')
      }
      try {
        const indexed = await window.api.songs.rebuildFts()
        if (!indexed.success) throw new Error()
      } catch {
        toast('Songs were saved but search could not be updated.', 'warning')
      }
    } finally {
      running.current = false
      setProgress(null)
    }
  }

  async function startImport(): Promise<void> {
    if (running.current) return
    const selected = await window.api.fs
      .selectFiles([
        { name: 'All song files', extensions: formats.flatMap((format) => format.extensions) },
        ...formats
      ])
      .catch((error: unknown) => {
        toast(errorMessage(error), 'danger')
        return null
      })
    if (!selected) return
    if (!selected.success || !selected.data?.length) {
      if (selected.error?.message && !/cancel/i.test(selected.error.message))
        toast(selected.error.message, 'danger')
      return
    }
    const progressId = selected.data.length > 1 ? toast('Reading song files…', 'info', 0) : null
    const input = await readBatch(selected.data)
    if (progressId)
      updateToast(progressId, { message: 'Finished reading song files.', duration: 1200 })
    const matches = new Set<number>()
    if (input.songs.length) {
      // The store is lazily loaded. Check the actual library before allowing a one-click import.
      const normalize = (title: string): string =>
        title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
      const titles = new Set<string>()
      try {
        const library = await window.api.songs.getAll()
        if (!library.success || !library.data) throw new Error()
        for (const song of library.data) titles.add(normalize(song.title))
      } catch {
        input.problems.push('Unable to check existing titles. Importing may create copies.')
      }
      input.songs.forEach((song, index) => {
        const title = normalize(song.title)
        if (titles.has(title)) matches.add(index)
        titles.add(title)
      })
    }
    setDuplicates(matches)
    if (!preview || matches.size || requiresReview(input)) setBatch(input)
    else await commit(input)
  }
  return {
    startImport,
    reviewProps: {
      isOpen: batch !== empty,
      ...batch,
      progress,
      onClose: () => {
        if (progress !== null) stop.current = true
        else setBatch(empty)
      },
      duplicates,
      onConfirm: (selected) => void commit({ ...batch, songs: selected })
    }
  }
}
