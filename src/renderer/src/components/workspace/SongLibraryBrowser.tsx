import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  MagnifyingGlass,
  Star,
  Tag,
  ArrowsDownUp,
  Plus,
  MusicNote,
  BookOpen,
  XCircle,
  Spinner,
  Pencil,
  DotsThreeVertical,
  Trash,
  DownloadSimple
} from '@phosphor-icons/react'
import { useSongStore, useScriptureStore, useSettingsStore } from '../../stores'
import { useTranslationSelection } from '../../hooks/useTranslationSelection'
import { Button, Dropdown, Input, VirtualList, type RowComponentProps } from '../ui'
import { SongWithTags, ProjectSlide } from '../../../../shared/types'
import { verseBoundsFromList } from '../../utils/scriptureSlides'
import { buildScriptureSlidesWithDisplayFit } from '../../utils/scriptureSlidesWithDisplayFit'
import { formatReference } from '../../../../shared/scriptureReference'
import { ScriptureLibraryBrowser } from './ScriptureLibraryBrowser'
import { QuickAccessStrip } from './QuickAccessStrip'
import { PANE_DENSITY_CLASS } from './paneDensity'

const SONG_ROW_HEIGHT = 40

interface SongLibraryBrowserProps {
  onSelectSong: (song: SongWithTags) => void
  onDoubleClickSong: (song: SongWithTags) => void
  onAddSelectedToFlow: () => void
  onAddSongToFlow: (song: SongWithTags) => void
  onDeleteSong: (id: string) => void
  onEditSong: (song: SongWithTags) => void
  onExportSong: (song: SongWithTags) => void
  activeTab: 'songs' | 'scriptures'
  onTabChange: (tab: 'songs' | 'scriptures') => void
  selectedSongId?: string
  /** @deprecated Dockview owns visibility — kept for collapse tests until callers drop it. */
  collapsed?: boolean
  onPreviewScripture?: (title: string, slides: ProjectSlide[]) => void
  onAddScriptureToFlow?: (title: string, slides: ProjectSlide[]) => void
  projectId?: string
}

interface SongRowData {
  songs: SongWithTags[]
  selectedSongId?: string
  onSelectSong: (song: SongWithTags) => void
  onDoubleClickSong: (song: SongWithTags) => void
  onAddSongToFlow: (song: SongWithTags) => void
  onEditSong: (song: SongWithTags) => void
  onExportSong: (song: SongWithTags) => void
  onDeleteSong: (song: SongWithTags) => void
  toggleFavorite: (id: string) => void
}

const SongRow = function SongRow({
  index,
  style,
  songs,
  selectedSongId,
  onSelectSong,
  onDoubleClickSong,
  onAddSongToFlow,
  onEditSong,
  onExportSong,
  onDeleteSong,
  toggleFavorite
}: RowComponentProps<SongRowData>): React.ReactElement | null {
  const song = songs[index]
  if (!song) return null

  const isSelected = selectedSongId === song.id
  const dropdownItems = [
    {
      id: 'add-flow',
      label: 'Add to Agenda',
      onClick: () => onAddSongToFlow(song),
      icon: <Plus size={11} weight="bold" />
    },
    {
      id: 'edit-song',
      label: 'Edit Song',
      onClick: () => onEditSong(song),
      icon: <Pencil size={11} weight="bold" />
    },
    {
      id: 'export-song',
      label: 'Export Song',
      onClick: () => onExportSong(song),
      icon: <DownloadSimple size={11} weight="bold" />
    },
    {
      id: 'delete-song',
      label: 'Delete Song',
      onClick: () => onDeleteSong(song),
      icon: <Trash size={11} weight="bold" />,
      variant: 'danger' as const
    }
  ]

  return (
    <div style={style}>
      <div
        onClick={(e) => {
          e.stopPropagation()
          onSelectSong(song)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          e.preventDefault()
          onDoubleClickSong(song)
        }}
        className={`group flex items-center justify-between px-sm py-[6px] rounded transition-all cursor-pointer h-full ${
          isSelected ? 'bg-background-secondary' : 'bg-transparent hover:bg-background-secondary/35'
        }`}
        title="Click to preview, Double click to add to Agenda"
      >
        <div className="flex flex-col min-w-0 flex-1 pr-xs">
          <span className="text-[11px] font-semibold truncate text-text-primary">{song.title}</span>
          <span className="text-[9px] text-text-muted truncate">
            {song.artist || 'Unknown Artist'}
          </span>
        </div>

        <div className="flex items-center gap-[3px] shrink-0" onClick={(e) => e.stopPropagation()}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              onEditSong(song)
            }}
            className="p-[3px] h-auto min-h-0 rounded hover:bg-background-secondary text-text-muted/30 hover:text-text-primary transition-colors border-0 cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100"
            title="Edit song"
          >
            <Pencil size={11} weight="bold" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              toggleFavorite(song.id)
            }}
            className={`p-[3px] h-auto min-h-0 rounded hover:bg-background-secondary transition-colors border-0 cursor-pointer ${
              song.isFavorite
                ? 'text-amber-400 opacity-100'
                : 'text-text-muted/30 hover:text-text-muted opacity-0 group-hover:opacity-100 focus:opacity-100'
            }`}
            title={song.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
          >
            <Star size={11} weight={song.isFavorite ? 'fill' : 'bold'} />
          </Button>

          <Dropdown
            align="right"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="p-[3px] h-auto min-h-0 rounded hover:bg-background-secondary text-text-muted/30 hover:text-text-primary transition-colors border-0 cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center"
                title="More options"
              >
                <DotsThreeVertical size={11} weight="bold" />
              </Button>
            }
            items={dropdownItems}
          />
        </div>
      </div>
    </div>
  )
}

export const SongLibraryBrowser: React.FC<SongLibraryBrowserProps> = ({
  onSelectSong,
  onDoubleClickSong,
  onAddSelectedToFlow,
  onAddSongToFlow,
  onDeleteSong,
  onEditSong,
  onExportSong,
  activeTab,
  onTabChange,
  selectedSongId,
  collapsed = false,
  onPreviewScripture,
  onAddScriptureToFlow,
  projectId
}) => {
  const {
    loading,
    searchLoading,
    searchQuery,
    selectedTagId,
    favoritesOnly,
    sortBy,
    songs,
    recentSongs,
    mostUsedSongs,
    fetchSongs,
    toggleFavorite,
    setSearchQuery,
    setSelectedTagId,
    setFavoritesOnly,
    setSortBy,
    getAllTags,
    getFilteredSongs
  } = useSongStore()

  const { activeBook, activeChapter, selection, loadedVerses } = useScriptureStore()
  const { primaryLabel: translationLabel } = useTranslationSelection()
  const { scriptureVerseLayout } = useSettingsStore()

  const referenceTitle = (() => {
    if (!activeBook || !activeChapter) return ''
    return formatReference(selection.segments) || `${activeBook.bookName} ${activeChapter}`
  })()

  const isAddEnabled =
    activeTab === 'songs'
      ? !!selectedSongId
      : !!activeBook && !!activeChapter && loadedVerses.length > 0

  // VRS-067: do not warm the full song library on mount — load when the library
  // is focused / searched (global search also warms on demand).
  const songsFetchRequested = useRef(false)
  const scriptureAddGenerationRef = useRef(0)
  const ensureSongsLoaded = useCallback((): void => {
    if (songsFetchRequested.current) return
    songsFetchRequested.current = true
    void fetchSongs()
  }, [fetchSongs])

  useEffect(() => {
    if (activeTab !== 'songs') return
    const onFocusOrSearch = (): void => ensureSongsLoaded()
    // Soft warm after the panel is visible without competing with operator-ready.
    let idleId: number | undefined
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(onFocusOrSearch, { timeout: 4000 })
    } else {
      timeoutId = setTimeout(onFocusOrSearch, 2000)
    }
    return () => {
      if (idleId !== undefined) win.cancelIdleCallback?.(idleId)
      if (timeoutId !== undefined) clearTimeout(timeoutId)
    }
  }, [activeTab, ensureSongsLoaded])

  const handleSearchChange = useCallback(
    (value: string): void => {
      ensureSongsLoaded()
      setSearchQuery(value)
    },
    [ensureSongsLoaded, setSearchQuery]
  )

  const filteredSongs = getFilteredSongs()
  const tagsList = getAllTags()
  const selectedTag = tagsList.find((t) => t.id === selectedTagId)

  const sortLabels = {
    title: 'Sort: Title',
    artist: 'Sort: Artist',
    recent: 'Sort: Recent',
    popular: 'Sort: Popular'
  }

  const handleDeleteClick = useCallback(
    (song: SongWithTags): void => {
      if (window.confirm(`Are you sure you want to delete "${song.title}"?`)) {
        onDeleteSong(song.id)
      }
    },
    [onDeleteSong]
  )

  const rowProps = useMemo<SongRowData>(
    () => ({
      songs: filteredSongs,
      selectedSongId,
      onSelectSong,
      onDoubleClickSong,
      onAddSongToFlow,
      onEditSong,
      onExportSong,
      onDeleteSong: handleDeleteClick,
      toggleFavorite
    }),
    [
      filteredSongs,
      selectedSongId,
      onSelectSong,
      onDoubleClickSong,
      onAddSongToFlow,
      onEditSong,
      onExportSong,
      handleDeleteClick,
      toggleFavorite
    ]
  )

  return (
    <div
      data-testid="song-library-browser"
      className="@container flex h-full min-h-0 w-full flex-col overflow-hidden bg-background-elevated select-none"
      onFocusCapture={ensureSongsLoaded}
      onPointerDownCapture={ensureSongsLoaded}
    >
      <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/40 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-sm min-w-0">
          <div className="flex items-center gap-sm">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onTabChange('songs')}
              aria-label="Songs"
              className={`text-[10px] font-black uppercase tracking-widest pb-[2px] h-auto min-h-0 flex items-center gap-2xs focus:outline-none cursor-pointer transition-all ${
                activeTab === 'songs'
                  ? 'text-text-primary border-b border-action-primary pb-[2px]'
                  : 'text-text-muted opacity-60 hover:opacity-100 hover:text-text-primary'
              }`}
            >
              <MusicNote size={10} weight="bold" />
              <span className={PANE_DENSITY_CLASS.labelVisible}>Songs</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onTabChange('scriptures')}
              aria-label="Scriptures"
              data-testid="library-tab-scriptures"
              className={`text-[10px] font-black uppercase tracking-widest pb-[2px] h-auto min-h-0 flex items-center gap-2xs focus:outline-none cursor-pointer transition-all ${
                activeTab === 'scriptures'
                  ? 'text-text-primary border-b border-action-primary pb-[2px]'
                  : 'text-text-muted opacity-60 hover:opacity-100 hover:text-text-primary'
              }`}
            >
              <BookOpen size={10} weight="bold" />
              <span className={PANE_DENSITY_CLASS.labelVisible}>Scriptures</span>
            </Button>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!isAddEnabled}
          onClick={() => {
            if (activeTab === 'songs') {
              onAddSelectedToFlow()
            } else {
              if (loadedVerses.length === 0 || !onAddScriptureToFlow) return
              const title = `${referenceTitle} (${translationLabel})`
              const bounds = verseBoundsFromList(loadedVerses)
              const settings = useSettingsStore.getState()
              const generation = ++scriptureAddGenerationRef.current
              void (async () => {
                const slides = await buildScriptureSlidesWithDisplayFit(
                  loadedVerses,
                  {
                    layout: scriptureVerseLayout,
                    translationLabel,
                    rangeStart: bounds.rangeStart,
                    rangeEnd: bounds.rangeEnd,
                    referenceLabel: formatReference(selection.segments) || undefined
                  },
                  {
                    templates: settings.displayTemplates,
                    assignments: settings.displayTemplateAssignments,
                    defaultPresentationFont: settings.defaultPresentationFont
                  }
                )
                if (generation !== scriptureAddGenerationRef.current) return
                onAddScriptureToFlow(title, slides)
              })()
            }
          }}
          title={
            isAddEnabled
              ? 'Add to Flow'
              : activeTab === 'songs'
                ? 'Select a song to add it to Agenda'
                : 'Select verses to add them to Agenda'
          }
          className={`p-[5px] h-auto min-h-0 rounded-md transition-all focus:outline-none border flex items-center justify-center ${
            isAddEnabled
              ? 'bg-action-primary text-white border-transparent hover:bg-action-primary-hover cursor-pointer shadow-sm'
              : 'bg-background-secondary text-text-muted/40 cursor-not-allowed border-border-subtle/50'
          }`}
        >
          <Plus size={11} weight="bold" />
        </Button>
      </div>

      {!collapsed &&
        (activeTab === 'songs' ? (
          <>
            <div
              data-testid="song-library-toolbar"
              className="px-xs py-[5px] border-b border-border-subtle bg-background-elevated flex items-center gap-2xs shrink-0 min-w-0"
            >
              <div className="relative flex items-center flex-1 min-w-[72px]">
                <MagnifyingGlass
                  size={12}
                  className="absolute left-xs text-text-muted pointer-events-none"
                />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search songs..."
                  className="w-full h-auto text-[11px] bg-background border border-border-subtle rounded-md pl-[24px] pr-[22px] py-[3px] text-text-primary placeholder:text-text-muted/50 focus:outline-none focus:border-action-primary transition-colors @[421px]:placeholder:opacity-100"
                />
                {searchQuery && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear song search"
                    className="absolute right-xs text-text-muted hover:text-text-primary bg-transparent border-0 cursor-pointer p-0 h-auto min-h-0 flex items-center justify-center"
                  >
                    <XCircle size={12} weight="fill" />
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2xs shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFavoritesOnly(!favoritesOnly)}
                  aria-pressed={favoritesOnly}
                  title={favoritesOnly ? 'Showing favorites only' : 'Filter by favorites'}
                  className={`p-[5px] h-auto min-h-0 border rounded-md transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                    favoritesOnly
                      ? 'bg-amber-400/10 border-amber-400/30 text-amber-400'
                      : 'bg-background border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong'
                  }`}
                >
                  <Star size={11} weight={favoritesOnly ? 'fill' : 'bold'} />
                </Button>

                <Dropdown
                  align="left"
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      title="Filter by tag"
                      className={`px-xs py-[4px] h-auto min-h-0 max-w-[96px] border rounded-md text-[10px] font-semibold flex items-center gap-2xs cursor-pointer transition-all shrink-0 ${
                        selectedTagId
                          ? 'bg-action-primary/10 border-action-primary/30 text-action-primary'
                          : 'bg-background border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong'
                      }`}
                    >
                      <Tag
                        size={10}
                        weight={selectedTagId ? 'fill' : 'bold'}
                        className="shrink-0"
                      />
                      <span className={`${PANE_DENSITY_CLASS.labelVisible} truncate`}>
                        {selectedTag ? selectedTag.name : 'Tags'}
                      </span>
                    </Button>
                  }
                  items={[
                    {
                      id: 'all-tags',
                      label: 'All Tags',
                      onClick: () => setSelectedTagId(null),
                      icon: <Tag size={10} weight="bold" />
                    },
                    ...tagsList.map((tag) => ({
                      id: tag.id,
                      label: tag.name,
                      onClick: () => setSelectedTagId(tag.id),
                      icon: <Tag size={10} weight="bold" />
                    }))
                  ]}
                />

                <Dropdown
                  align="right"
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      title={sortLabels[sortBy]}
                      className="px-xs py-[4px] h-auto min-h-0 border border-border-subtle bg-background text-[10px] font-semibold text-text-muted hover:text-text-primary hover:border-border-strong rounded-md flex items-center gap-2xs cursor-pointer transition-all shrink-0"
                    >
                      <ArrowsDownUp size={10} weight="bold" className="shrink-0" />
                      <span className={`${PANE_DENSITY_CLASS.labelVisible} truncate`}>
                        {sortLabels[sortBy]}
                      </span>
                    </Button>
                  }
                  items={[
                    {
                      id: 'sort-title',
                      label: 'Alphabetical: Title',
                      onClick: () => setSortBy('title')
                    },
                    {
                      id: 'sort-artist',
                      label: 'Alphabetical: Artist',
                      onClick: () => setSortBy('artist')
                    },
                    {
                      id: 'sort-recent',
                      label: 'Recently Used',
                      onClick: () => setSortBy('recent')
                    },
                    {
                      id: 'sort-popular',
                      label: 'Most Used',
                      onClick: () => setSortBy('popular')
                    }
                  ]}
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden p-xs flex flex-col gap-[2px]">
              <QuickAccessStrip
                section="songs"
                pinned={songs
                  .filter((s) => s.isFavorite)
                  .slice(0, 8)
                  .map((s) => ({ id: s.id, title: s.title, subtitle: s.artist || undefined }))}
                recent={recentSongs
                  .slice(0, 8)
                  .map((s) => ({ id: s.id, title: s.title, subtitle: s.artist || undefined }))}
                frequent={mostUsedSongs
                  .slice(0, 8)
                  .map((s) => ({ id: s.id, title: s.title, subtitle: s.artist || undefined }))}
                onSelect={(id) => {
                  const song =
                    songs.find((s) => s.id === id) || recentSongs.find((s) => s.id === id)
                  if (song) onSelectSong(song)
                }}
              />
              {loading ? (
                <div className="flex-1 flex flex-col items-center justify-center py-xl gap-xs text-center text-text-muted">
                  <Spinner size={20} className="animate-spin text-action-primary" />
                  <span className="text-[10px] font-medium">Loading song library...</span>
                </div>
              ) : filteredSongs.length > 0 ? (
                <div className="flex-1 min-h-0 relative">
                  {searchLoading && searchQuery.trim() && (
                    <div className="absolute top-0 right-0 z-10 p-1">
                      <Spinner size={12} className="animate-spin text-action-primary" />
                    </div>
                  )}
                  <VirtualList
                    rowCount={filteredSongs.length}
                    rowHeight={SONG_ROW_HEIGHT}
                    rowProps={rowProps}
                    rowComponent={SongRow}
                    className="scrollbar-thin"
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-xl gap-xs text-center opacity-50">
                  <MusicNote size={24} weight="thin" className="text-text-muted" />
                  <span className="text-[10px] text-text-muted font-medium">
                    {searchLoading ? 'Searching…' : 'No songs found'}
                  </span>
                  <span className="text-[9px] text-text-muted/70">
                    Try adjusting your filters or search
                  </span>
                </div>
              )}
            </div>
          </>
        ) : (
          <ScriptureLibraryBrowser
            onPreviewScripture={onPreviewScripture}
            onAddScriptureToFlow={onAddScriptureToFlow}
            projectId={projectId}
          />
        ))}
    </div>
  )
}
