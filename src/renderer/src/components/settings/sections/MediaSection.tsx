import { DownloadSimple, UploadSimple, BookOpen } from '@phosphor-icons/react'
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
import {
  SettingsSectionChrome,
  SettingsGroup,
  SettingsRow,
  SettingsFieldLabel
} from './SettingsSectionChrome'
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
        title="Library & import"
        description="Song library import/export, Bible translations, and scripture version display."
      >
        <SettingsGroup visible={show('song-library')}>
          <SettingsRow id="song-library" visible={show('song-library')}>
            <SettingsFieldLabel
              label="Song library"
              tooltip="Bulk import songs from JSON, TXT, ChordPro, or OpenSong/OpenLyrics XML files, or export your library."
            />
            <div className="flex items-center flex-wrap gap-sm">
              <Button size="sm" onClick={handleBulkImportSongs} leftIcon={<UploadSimple />}>
                Import Songs (Bulk)
              </Button>
              <Button size="sm" onClick={handleExportLibrary} leftIcon={<DownloadSimple />}>
                Export Song Library
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-action-primary"
                aria-expanded={showJsonSchema}
                aria-controls="song-json-format-schema"
                data-testid="toggle-json-format"
                onClick={() => setShowJsonSchema((v) => !v)}
              >
                {showJsonSchema ? 'Hide JSON format' : 'View JSON format'}
              </Button>
            </div>
            {showJsonSchema && (
              <div
                id="song-json-format-schema"
                className="rounded-md bg-background-field p-md text-xs leading-relaxed select-text"
              >
                <strong>JSON Format Schema:</strong>
                <p>Use a single song object or an array of songs.</p>
                <dl className="mt-sm grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs">
                  <dt>
                    <code>title</code>
                  </dt>
                  <dd>Required text</dd>
                  <dt>
                    <code>lyrics</code>, <code>text</code> or <code>content</code>
                  </dt>
                  <dd>Lyric text</dd>
                  <dt>
                    <code>artist</code> or <code>author</code>
                  </dt>
                  <dd>Artist name</dd>
                  <dt>
                    <code>composer</code>
                  </dt>
                  <dd>Composer name</dd>
                  <dt>
                    <code>tagNames</code> or <code>tags</code>
                  </dt>
                  <dd>Array of strings</dd>
                </dl>
              </div>
            )}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup visible={show('bible-translations')}>
          <SettingsRow id="bible-translations" visible={show('bible-translations')}>
            <div className="flex items-center gap-md justify-between">
              <div>
                <SettingsFieldLabel label="Bible Translations" />
                <p className="text-xs text-text-secondary">OpenSong, Zefania, OSIS, USX or USFM</p>
              </div>
              <Button
                size="sm"
                leftIcon={<BookOpen />}
                onClick={() => installTranslation({ toast, updateToast })}
              >
                Install Translation
              </Button>
            </div>
            {installedBibles?.length ? (
              <ul className="divide-y divide-border-subtle max-h-52 overflow-y-auto">
                {installedBibles.map((bible) => (
                  <li key={bible.id} className="flex items-center gap-md py-xs">
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-sm font-medium text-text-primary"
                        title={bible.name}
                      >
                        {bible.name}
                      </p>
                      <p className="text-xs text-text-secondary truncate">
                        {bible.language} · {bible.id}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Uninstall ${bible.name}`}
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to uninstall ${bible.name}?`)) {
                          uninstallTranslation(bible.id, { toast })
                        }
                      }}
                      className="text-text-secondary hover:text-action-danger"
                    >
                      Uninstall
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-text-muted mt-xs">No Bible translations installed.</p>
            )}
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup
          visible={
            show('scripture-version-display') ||
            show('scripture-browse-mode') ||
            show('scripture-viewer-columns')
          }
        >
          <SettingsRow id="scripture-version-display" visible={show('scripture-version-display')}>
            <SettingsFieldLabel label="Translation label format" />
            <SegmentedControl
              aria-label="Translation label format"
              className="w-full max-w-sm mt-2xs bg-background-secondary border border-border-subtle p-3xs rounded-pill gap-4xs"
              value={translationLabelFormat}
              onChange={(value) =>
                updateSettings({ translationLabelFormat: value as 'id' | 'name' })
              }
              items={[
                { id: 'id', label: 'Abbreviation (e.g. KJV)' },
                { id: 'name', label: 'Full Name' }
              ]}
            />
          </SettingsRow>

          <SettingsRow id="scripture-browse-mode" visible={show('scripture-browse-mode')}>
            <SettingsFieldLabel
              label="Scripture Browse Mode"
              tooltip="One chapter is the default; Whole book scrolls continuously and uses one column."
            />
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
          </SettingsRow>

          <SettingsRow id="scripture-viewer-columns" visible={show('scripture-viewer-columns')}>
            <SettingsFieldLabel
              label="Scripture Viewer Columns"
              tooltip="One column reads top-to-bottom; Two columns splits verses side-by-side for denser browsing."
            />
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
          </SettingsRow>
        </SettingsGroup>
      </SettingsSectionChrome>
    </>
  )
}
