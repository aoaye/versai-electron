import { DownloadSimple, UploadSimple, BookOpen } from '@phosphor-icons/react'
import React, { useCallback, useState } from 'react'
import { Button, SegmentedControl, useToast } from '../../ui'
import { useBibleStore, useScriptureStore, useSettingsStore } from '../../../stores'
import { useSongImport } from '../../../hooks/useSongImport'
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
  title?: string
  description?: string
}

export const MediaSection: React.FC<MediaSectionProps> = ({ matchingIds, title, description }) => {
  const { toast, updateToast } = useToast()
  const { translationLabelFormat, scriptureViewerColumns, scriptureBrowseMode, updateSettings } =
    useSettingsStore()
  const { installedBibles, installTranslation, uninstallTranslation } = useBibleStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  const [showJsonSchema, setShowJsonSchema] = useState(false)
  const { startImport: handleBulkImportSongs, reviewProps } = useSongImport()

  const handleExportLibrary = useCallback(async (): Promise<void> => {
    const listed = await window.api.songs.getAll()
    if (!listed.success || !listed.data) {
      toast('Could not read the library. Nothing was exported.', 'danger')
      return
    }
    const songs = listed.data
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
    const exportData: Array<Record<string, unknown>> = []
    const id = toast('Preparing songbook…', 'info', 0)
    try {
      // Library lists intentionally omit lyrics. Load one complete song at a time
      // and only write after every version has been read successfully.
      for (const row of songs) {
        const full = await window.api.songs.getById(row.id)
        if (!full.success || !full.data) throw new Error(row.title)
        const song = full.data
        const structure = await window.api.songs.getStructure(song.id, {
          versionId: song.latestVersionId
        })
        if (!structure.success || (song.latestVersionId && !structure.data))
          throw new Error(row.title)
        exportData.push({
          title: song.title,
          artist: song.artist,
          composer: song.composer,
          lyrics: song.lyrics,
          verseArrangement: song.verseArrangement,
          isFavorite: song.isFavorite,
          tagNames: song.tags.map((tag) => tag.name),
          structure: structure.data ?? undefined
        })
        if (exportData.length % 20 === 0)
          updateToast(id, { message: `Preparing songbook (${exportData.length}/${songs.length})…` })
      }
    } catch (error) {
      updateToast(id, {
        message: `Cannot export ${error instanceof Error ? error.message : 'all songs'}. No file written.`,
        type: 'danger',
        duration: 5000
      })
      return
    }
    updateToast(id, { message: 'Writing songbook…', duration: 1500 })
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
  }, [toast, updateToast])

  return (
    <>
      <SongImportReviewDialog {...reviewProps} />
      <SettingsSectionChrome
        title={title ?? 'Library & import'}
        description={
          description ??
          'Song library import/export, Bible translations, and scripture version display.'
        }
      >
        <SettingsGroup visible={show('song-library')}>
          <SettingsRow id="song-library" visible={show('song-library')}>
            <SettingsFieldLabel
              label="Song library"
              tooltip="Bulk import songs from JSON, TXT, ChordPro, or OpenSong/OpenLyrics XML files, or export your library."
            />
            <div className="flex items-center flex-wrap gap-sm">
              <Button size="sm" onClick={handleBulkImportSongs} leftIcon={<UploadSimple />}>
                Import songs or songbook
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
                <p className="text-xs text-text-secondary">
                  Choose a Bible file in OpenSong, Zefania, OSIS, USX or USFM format.
                </p>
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
