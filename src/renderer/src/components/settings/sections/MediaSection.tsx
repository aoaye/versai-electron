import React, { useCallback, useState } from 'react'
import { Button, SegmentedControl, useToast } from '../../ui'
import { useBibleStore, useScriptureStore, useSettingsStore, useSongStore } from '../../../stores'
import {
  importSongs,
  reportRequiresReview,
  type ImportCapabilityReport,
  type ImportedSong,
  type InterchangeFormat
} from '../../../../../shared/songModel'
import { SongImportReviewDialog } from '../../workspace/dialogs/SongImportReviewDialog'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface MediaSectionProps {
  matchingIds: Set<string> | null
}

interface PendingBulkImport {
  song: ImportedSong
  fileName: string
}

export const MediaSection: React.FC<MediaSectionProps> = ({ matchingIds }) => {
  const { toast, updateToast } = useToast()
  const { translationLabelFormat, scriptureViewerColumns, scriptureBrowseMode, updateSettings } =
    useSettingsStore()
  const { installedBibles, installTranslation, uninstallTranslation } = useBibleStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  const [showJsonSchema, setShowJsonSchema] = useState(false)
  const [importReview, setImportReview] = useState<{
    isOpen: boolean
    reports: ImportCapabilityReport[]
    pending: PendingBulkImport[]
    initialToastId: string | null
  }>({ isOpen: false, reports: [], pending: [], initialToastId: null })

  const runBulkPersist = useCallback(
    async (pending: PendingBulkImport[], initialToastId: string | null): Promise<void> => {
      const { createSong, fetchSongs } = useSongStore.getState()
      const total = pending.length
      const CHUNK = 20
      let successCount = 0
      let failedCount = 0
      const toastId = initialToastId ?? toast(`Importing songs (0/${total})…`, 'info', 0)

      for (let i = 0; i < pending.length; i += CHUNK) {
        const chunk = pending.slice(i, i + CHUNK)
        for (const item of chunk) {
          const structure = item.song.structure
          const meta = item.song.meta
          const hasStructure =
            structure.chords.length > 0 ||
            meta.originalKey !== null ||
            meta.defaultKey !== null ||
            meta.tempoBpm !== null ||
            meta.timeSignature !== null
          const songId = `song-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
          try {
            if (hasStructure) {
              const res = await window.api.songs.saveContentVersion({
                songId,
                title: item.song.title,
                artist: item.song.artist,
                composer: item.song.composer,
                isFavorite: item.song.isFavorite,
                tags: item.song.tagNames,
                structure,
                projectedLyrics: item.song.projectedLyrics,
                projectedVerseArrangement: item.song.projectedVerseArrangement,
                createIfMissing: true
              })
              if (res.success) successCount++
              else failedCount++
            } else {
              const ok = await createSong(
                {
                  id: songId,
                  title: item.song.title,
                  artist: item.song.artist,
                  composer: item.song.composer,
                  lyrics: item.song.projectedLyrics,
                  verseArrangement: item.song.projectedVerseArrangement,
                  isFavorite: item.song.isFavorite,
                  createdAt: new Date(),
                  updatedAt: new Date()
                },
                item.song.tagNames || [],
                { skipRefresh: true }
              )
              if (ok) successCount++
              else failedCount++
            }
          } catch {
            failedCount++
          }
        }
        const done = Math.min(i + CHUNK, total)
        updateToast(toastId, {
          message: `Importing songs (${done}/${total})…`,
          progress: Math.round((done / total) * 100)
        })
        await new Promise((r) => setTimeout(r, 0))
      }

      await fetchSongs()
      void window.api.songs.rebuildFts()

      if (failedCount === 0) {
        updateToast(toastId, {
          message: `Successfully imported ${successCount} songs to library.`,
          type: 'success',
          progress: 100,
          duration: 3500
        })
      } else {
        updateToast(toastId, {
          message: `Imported ${successCount} songs. ${failedCount} failed.`,
          type: 'warning',
          progress: 100,
          duration: 4500
        })
      }
    },
    [toast, updateToast]
  )

  const handleBulkImportSongs = useCallback(async (): Promise<void> => {
    const filters = [
      {
        name: 'All Supported Formats',
        extensions: ['json', 'txt', 'chordpro', 'pro', 'chopro', 'cho', 'crd', 'xml']
      },
      { name: 'JSON Song Files', extensions: ['json'] },
      { name: 'Text Lyrics Files', extensions: ['txt'] },
      { name: 'ChordPro Files', extensions: ['chordpro', 'pro', 'chopro', 'cho', 'crd'] },
      { name: 'OpenSong/OpenLyrics XML Files', extensions: ['xml'] }
    ]

    const selectRes = await window.api.fs.selectFiles(filters)
    if (!selectRes.success || !selectRes.data || selectRes.data.length === 0) {
      return
    }

    const filePaths = selectRes.data
    const reports: ImportCapabilityReport[] = []
    const pending: PendingBulkImport[] = []
    let failedCount = 0

    for (const filePath of filePaths) {
      try {
        const readRes = await window.api.fs.readFile(filePath)
        if (!readRes.success || !readRes.data) {
          failedCount++
          continue
        }
        const parts = filePath.split(/[/\\]/)
        const fileName = parts[parts.length - 1]
        const result = importSongs(readRes.data, fileName)
        reports.push(result.report)
        for (const song of result.songs) {
          pending.push({ song, fileName })
        }
      } catch {
        failedCount++
      }
    }

    if (pending.length === 0) {
      toast('No songs found to import.', 'warning')
      return
    }

    const chordfulFormats: InterchangeFormat[] = ['chordpro', 'opensong', 'openlyrics']
    const forceReview =
      reports.some((r) => chordfulFormats.includes(r.format)) ||
      pending.some(
        ({ song }) =>
          song.structure.chords.length > 0 ||
          song.meta.originalKey !== null ||
          song.meta.defaultKey !== null ||
          song.meta.tempoBpm !== null ||
          song.meta.timeSignature !== null
      )
    const needsReview = reports.some(reportRequiresReview) || forceReview

    if (needsReview) {
      setImportReview({ isOpen: true, reports, pending, initialToastId: null })
      if (failedCount > 0) {
        toast(`${failedCount} file(s) failed to read`, 'warning')
      }
      return
    }

    await runBulkPersist(pending, null)
  }, [runBulkPersist, toast])

  const handleExportLibrary = useCallback(async (): Promise<void> => {
    const { songs } = useSongStore.getState()
    if (songs.length === 0) {
      toast('No songs in library to export.', 'warning')
      return
    }

    const selectRes = await window.api.fs.selectSavePath({
      title: 'Export Song Library',
      defaultPath: 'versai-song-library.json',
      filters: [{ name: 'JSON Document', extensions: ['json'] }]
    })

    if (!selectRes.success || !selectRes.data) {
      return
    }

    const savePath = selectRes.data
    const exportData = songs.map((song) => ({
      title: song.title,
      artist: song.artist,
      composer: song.composer,
      lyrics: song.lyrics,
      verseArrangement: song.verseArrangement,
      isFavorite: song.isFavorite,
      tagNames: song.tags.map((t) => t.name)
    }))

    const content = JSON.stringify(exportData, null, 2)
    const writeRes = await window.api.fs.writeFile(savePath, content)
    if (writeRes.success) {
      toast(
        `Exported ${songs.length} songs successfully to ${savePath.split(/[/\\]/).pop()}`,
        'success'
      )
    } else {
      toast(`Export failed: ${writeRes.error?.message || 'Unknown error'}`, 'danger')
    }
  }, [toast])

  return (
    <>
      <SongImportReviewDialog
        isOpen={importReview.isOpen}
        reports={importReview.reports}
        songCount={importReview.pending.length}
        onClose={() =>
          setImportReview({ isOpen: false, reports: [], pending: [], initialToastId: null })
        }
        onConfirm={() => {
          const pending = importReview.pending
          setImportReview({ isOpen: false, reports: [], pending: [], initialToastId: null })
          void runBulkPersist(pending, importReview.initialToastId)
        }}
      />
      <SettingsSectionChrome
        title="Media / Library / Import"
        description="Song library import/export, Bible translations, and scripture version display."
      >
        <SettingsRow id="song-library" visible={show('song-library')}>
          <span className="text-xs font-semibold text-text-secondary">Song Library Data</span>
          <div className="flex flex-col gap-2xs">
            <div className="flex flex-wrap items-center gap-xs">
              <p className="text-[10px] text-text-muted leading-relaxed">
                Bulk import songs from multiple files (JSON, TXT, ChordPro, OpenLyrics/OpenSong XML)
                or export your entire song library.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-xs text-[10px] text-action-primary hover:underline"
                aria-expanded={showJsonSchema}
                aria-controls="song-json-format-schema"
                data-testid="toggle-json-format"
                onClick={() => setShowJsonSchema((v) => !v)}
              >
                {showJsonSchema ? 'Hide JSON format' : 'View JSON format'}
              </Button>
            </div>
            {showJsonSchema ? (
              <p
                id="song-json-format-schema"
                className="text-[10px] text-text-muted/90 bg-background-field border border-border-subtle rounded p-2xs leading-relaxed font-sans select-text"
              >
                <span className="font-semibold text-text-secondary">JSON Format Schema:</span>
                <br />
                Single song or array of objects with fields:
                <br />•{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  title
                </code>{' '}
                (required, string)
                <br />•{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  lyrics
                </code>{' '}
                /{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">text</code>{' '}
                /{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  content
                </code>{' '}
                (lyrics body, string)
                <br />•{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  artist
                </code>{' '}
                /{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  author
                </code>{' '}
                (string)
                <br />•{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  composer
                </code>{' '}
                (string)
                <br />•{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">
                  tagNames
                </code>{' '}
                /{' '}
                <code className="text-[9px] bg-background-secondary px-1 py-0.5 rounded">tags</code>{' '}
                (string array)
              </p>
            ) : null}
          </div>
          <div className="flex gap-sm mt-2xs">
            <Button variant="secondary" size="sm" onClick={handleBulkImportSongs}>
              📥 Import Songs (Bulk)
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportLibrary}>
              📤 Export Song Library
            </Button>
          </div>
        </SettingsRow>

        <SettingsRow id="bible-translations" visible={show('bible-translations')}>
          <span className="text-xs font-semibold text-text-secondary">Bible Translations</span>
          <p className="text-[10px] text-text-muted leading-relaxed">
            Install and manage Bible translations locally. Supports OpenSong, Zefania, OSIS, USX,
            and USFM formats.
          </p>

          {installedBibles && installedBibles.length > 0 ? (
            <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-field p-2xs mt-2xs">
              {installedBibles.map((bible) => (
                <div
                  key={bible.id}
                  className="flex justify-between items-center p-2xs hover:bg-background-secondary/60 rounded-sm transition-all text-xs"
                >
                  <div className="flex flex-col truncate flex-1 pr-sm">
                    <span className="font-semibold text-text-primary truncate">{bible.name}</span>
                    <span className="text-[10px] text-text-muted truncate font-sans">
                      Language: {bible.language} | ID: {bible.id}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm(`Are you sure you want to uninstall ${bible.name}?`)) {
                        uninstallTranslation(bible.id, { toast })
                      }
                    }}
                    className="text-status-danger hover:text-red-400 font-semibold text-[10px] h-7"
                  >
                    Uninstall
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[10px] text-text-muted italic py-xs text-center border border-dashed border-border-subtle rounded-md bg-background-field/60 mt-2xs">
              No Bible translations installed. Click below to install.
            </div>
          )}

          <div className="flex gap-sm mt-2xs">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => installTranslation({ toast, updateToast })}
            >
              📥 Install Translation
            </Button>
          </div>
        </SettingsRow>

        <SettingsRow id="scripture-version-display" visible={show('scripture-version-display')}>
          <label className="text-xs font-semibold text-text-secondary">
            Translation label format
          </label>
          <SegmentedControl
            aria-label="Translation label format"
            className="w-full max-w-sm mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
            value={translationLabelFormat}
            onChange={(value) => updateSettings({ translationLabelFormat: value as 'id' | 'name' })}
            items={[
              { id: 'id', label: 'Abbreviation (e.g. KJV)' },
              { id: 'name', label: 'Full Name' }
            ]}
          />
          <p className="text-[10px] text-text-muted mt-2xs">
            Choose whether scripture headers and slide labels display the translation abbreviation
            or the full translation name.
          </p>
        </SettingsRow>

        <SettingsRow id="scripture-browse-mode" visible={show('scripture-browse-mode')}>
          <label className="text-xs font-semibold text-text-secondary">Scripture Browse Mode</label>
          <SegmentedControl
            aria-label="Scripture browse mode"
            className="w-full max-w-sm mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
            value={scriptureBrowseMode}
            onChange={(value) => {
              const mode = value as 'chapter' | 'continuous'
              void updateSettings({ scriptureBrowseMode: mode })
              if (mode === 'chapter') {
                useScriptureStore.getState().clearBookVerses()
              }
            }}
            items={[
              {
                id: 'chapter',
                label: 'One chapter',
                'data-testid': 'scripture-browse-mode-chapter'
              },
              {
                id: 'continuous',
                label: 'Whole book',
                'data-testid': 'scripture-browse-mode-continuous'
              }
            ]}
          />
          <p className="text-[10px] text-text-muted mt-2xs">
            One chapter is the default. Whole-book scrolling is a trial list with sticky chapter
            headers; two columns are unavailable while it is on.
          </p>
        </SettingsRow>

        <SettingsRow id="scripture-viewer-columns" visible={show('scripture-viewer-columns')}>
          <label className="text-xs font-semibold text-text-secondary">
            Scripture Viewer Columns
          </label>
          <SegmentedControl
            aria-label="Scripture viewer columns"
            className="w-full max-w-sm mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
            value={String(scriptureViewerColumns)}
            onChange={(value) => {
              if (scriptureBrowseMode === 'continuous') return
              void updateSettings({
                scriptureViewerColumns: Number(value) as 1 | 2
              })
            }}
            items={[
              {
                id: '1',
                label: 'One column',
                disabled: scriptureBrowseMode === 'continuous',
                'data-testid': 'scripture-viewer-columns-1'
              },
              {
                id: '2',
                label: 'Two columns',
                disabled: scriptureBrowseMode === 'continuous',
                'data-testid': 'scripture-viewer-columns-2'
              }
            ]}
          />
          <p className="text-[10px] text-text-muted mt-2xs">
            One column is the default so verses read top to bottom. Two columns keep the previous
            midpoint split for denser browsing.
          </p>
        </SettingsRow>
      </SettingsSectionChrome>
    </>
  )
}
