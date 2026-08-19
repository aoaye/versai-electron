import React, { useCallback } from 'react'
import { Button, useToast } from '../../ui'
import { useBibleStore, useScriptureStore, useSettingsStore, useSongStore } from '../../../stores'
import { parseImportedSong } from '../../../utils/songIO'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface MediaSectionProps {
  matchingIds: Set<string> | null
}

export const MediaSection: React.FC<MediaSectionProps> = ({ matchingIds }) => {
  const { toast, updateToast } = useToast()
  const { bibleVersionDisplay, scriptureViewerColumns, scriptureBrowseMode, updateSettings } =
    useSettingsStore()
  const { installedBibles, installTranslation, uninstallTranslation } = useBibleStore()
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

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
    const { createSong, fetchSongs } = useSongStore.getState()
    let successCount = 0
    let failedCount = 0
    const CHUNK = 20

    type PendingSong = {
      data: {
        id: string
        title: string
        artist: string | null
        composer: string | null
        lyrics: string | null
        verseArrangement: string | null
        isFavorite: boolean
        createdAt: Date
        updatedAt: Date
      }
      tags: string[]
    }

    const pending: PendingSong[] = []

    for (const filePath of filePaths) {
      try {
        const readRes = await window.api.fs.readFile(filePath)
        if (!readRes.success || !readRes.data) {
          failedCount++
          continue
        }

        const parts = filePath.split(/[/\\]/)
        const fileName = parts[parts.length - 1]
        const parsedSongs = parseImportedSong(readRes.data, fileName)

        for (const imported of parsedSongs) {
          pending.push({
            data: {
              id: `song-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
              title: imported.title,
              artist: imported.artist,
              composer: imported.composer,
              lyrics: imported.lyrics,
              verseArrangement: imported.verseArrangement,
              isFavorite: imported.isFavorite,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            tags: imported.tagNames || []
          })
        }
      } catch {
        failedCount++
      }
    }

    const total = pending.length
    if (total === 0) {
      toast('No songs found to import.', 'warning')
      return
    }

    const toastId = toast(`Importing songs (0/${total})…`, 'info', 0)

    for (let i = 0; i < pending.length; i += CHUNK) {
      const chunk = pending.slice(i, i + CHUNK)
      for (const item of chunk) {
        const success = await createSong(item.data, item.tags, { skipRefresh: true })
        if (success) successCount++
        else failedCount++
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
  }, [toast, updateToast])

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
    <SettingsSectionChrome
      title="Media / Library / Import"
      description="Song library import/export, Bible translations, and scripture version display."
    >
      <SettingsRow id="song-library" visible={show('song-library')}>
        <span className="text-xs font-semibold text-text-secondary">Song Library Data</span>
        <div className="flex flex-col gap-2xs">
          <p className="text-[10px] text-text-muted leading-relaxed">
            Bulk import songs from multiple files (JSON, TXT, ChordPro, OpenLyrics/OpenSong XML) or
            export your entire song library.
          </p>
          <p className="text-[9px] text-text-muted/80 bg-background-field border border-border-subtle rounded p-2xs leading-relaxed font-sans select-text">
            <span className="font-semibold text-text-secondary">JSON Format Schema:</span>
            <br />
            Single song or array of objects with fields:
            <br />•{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
              title
            </code>{' '}
            (required, string)
            <br />•{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
              lyrics
            </code> /{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">text</code> /{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">content</code>{' '}
            (lyrics body, string)
            <br />•{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
              artist
            </code> /{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">author</code>{' '}
            (string)
            <br />•{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
              composer
            </code>{' '}
            (string)
            <br />•{' '}
            <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
              tagNames
            </code>{' '}
            / <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">tags</code>{' '}
            (string array)
          </p>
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
          Install and manage Bible translations locally. Supports OpenSong, Zefania, OSIS, USX, and
          USFM formats.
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
          Scripture Version Display Format
        </label>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
          {(
            [
              { id: 'id', label: 'Abbreviation (e.g. KJV)' },
              { id: 'name', label: 'Full Name' }
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              onClick={() => updateSettings({ bibleVersionDisplay: mode.id })}
              className={`flex-1 py-2xs text-[10px] font-semibold rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                bibleVersionDisplay === mode.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-text-muted mt-2xs">
          Choose whether the scripture viewer header displays the version abbreviation or the full
          translation name.
        </p>
      </SettingsRow>

      <SettingsRow id="scripture-browse-mode" visible={show('scripture-browse-mode')}>
        <label className="text-xs font-semibold text-text-secondary">Scripture Browse Mode</label>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
          {(
            [
              { id: 'chapter' as const, label: 'One chapter' },
              { id: 'continuous' as const, label: 'Whole book' }
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                void updateSettings({ scriptureBrowseMode: mode.id })
                if (mode.id === 'chapter') {
                  useScriptureStore.getState().clearBookVerses()
                }
              }}
              className={`flex-1 py-2xs text-[10px] font-semibold rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                scriptureBrowseMode === mode.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
              data-testid={`scripture-browse-mode-${mode.id}`}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-text-muted mt-2xs">
          One chapter is the default. Whole-book scrolling is a trial list with sticky chapter
          headers; two columns are unavailable while it is on.
        </p>
      </SettingsRow>

      <SettingsRow id="scripture-viewer-columns" visible={show('scripture-viewer-columns')}>
        <label className="text-xs font-semibold text-text-secondary">
          Scripture Viewer Columns
        </label>
        <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
          {(
            [
              { id: 1 as const, label: 'One column' },
              { id: 2 as const, label: 'Two columns' }
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              disabled={scriptureBrowseMode === 'continuous'}
              onClick={() => {
                if (scriptureBrowseMode === 'continuous') return
                void updateSettings({ scriptureViewerColumns: mode.id })
              }}
              className={`flex-1 py-2xs text-[10px] font-semibold rounded-pill transition-all duration-fast border-0 ${
                scriptureBrowseMode === 'continuous'
                  ? 'cursor-not-allowed opacity-50'
                  : 'cursor-pointer'
              } ${
                scriptureViewerColumns === mode.id
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
              }`}
              data-testid={`scripture-viewer-columns-${mode.id}`}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-text-muted mt-2xs">
          One column is the default so verses read top to bottom. Two columns keep the previous
          midpoint split for denser browsing.
        </p>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
