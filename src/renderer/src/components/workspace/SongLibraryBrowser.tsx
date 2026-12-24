import { captureScriptureAddGuard } from '../../agenda/loadAgendaPassage'
import { useToast } from '../ui/Toast'
import { captureAgendaGuard } from '../../agenda/commitAgendaPlan'
import { songActions, type SongAction } from '../../help/operatorManual'
import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  Star,
  Tag,
  ArrowsDownUp,
  Plus,
  MusicNote,
  BookOpen,
  Spinner,
  Pencil,
  DotsThreeVertical,
  Trash,
  UploadSimple,
  DownloadSimple
} from '@phosphor-icons/react'
import { useSongStore, useScriptureStore } from '../../stores'
import { useTranslationSelection } from '../../hooks/useTranslationSelection'
import {
  buildScriptureSlidesFromCurrentSettings,
  effectiveSecondaryTranslation
} from '../../hooks/useAlignedScriptureSlides'
import { Button, Dropdown, SearchInput, Tabs, VirtualList, type RowComponentProps } from '../ui'
import { SongWithTags, ProjectSlide, ScriptureSelection } from '../../../../shared/types'
import { formatReference } from '../../../../shared/scriptureReference'
import { ScriptureLibraryBrowser } from './ScriptureLibraryBrowser'
import { QuickAccessStrip } from './QuickAccessStrip'

const SONG_ROW_HEIGHT = 40

interface SongLibraryBrowserProps {
  onSongAction: (action: SongAction) => void
  focusSongAction?: SongAction | 'search' | null
  onActionFocused?: () => void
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
  capturePlanGuard?: () => () => boolean
  onAddScriptureToFlow?: (
    title: string,
    slides: ProjectSlide[],
    selection?: ScriptureSelection
  ) => void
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
      icon: <Plus size={14} weight="regular" />
    },
    {
      id: 'edit-song',
      label: 'Edit Song',
      onClick: () => onEditSong(song),
      icon: <Pencil size={14} weight="regular" />
    },
    {
      id: 'export-song',
      label: 'Export Song',
      onClick: () => onExportSong(song),
      icon: <DownloadSimple size={14} weight="regular" />
    },
    {
      id: 'delete-song',
      label: 'Delete Song',
      onClick: () => onDeleteSong(song),
      icon: <Trash size={14} weight="regular" />,
      variant: 'danger' as const
    }
  ]

  return (
    <div style={style}>
      <div
        className={`group flex items-center justify-between px-xs gap-1 rounded-md transition-colors h-full ${
          isSelected ? 'bg-action-primary/10' : 'hover:bg-background-secondary/60'
        }`}
        title="Click to preview, Double click to add to Agenda"
      >
        <Button
          variant="ghost"
          size="sm"
          className="flex flex-col items-start justify-center gap-0 min-w-0 flex-1 p-0 h-full hover:bg-transparent"
          title={[song.title, song.artist].filter(Boolean).join(' — ')}
          aria-pressed={isSelected}
          onClick={() => onSelectSong(song)}
          onDoubleClick={() => onDoubleClickSong(song)}
        >
          <span
            className={`w-full text-left text-xs font-medium truncate ${isSelected ? 'text-action-primary' : 'text-text-primary'}`}
          >
            {song.title}
          </span>
          {song.artist && (
            <span className="w-full text-left text-[11px] font-normal text-text-muted truncate">
              {song.artist}
            </span>
          )}
        </Button>

        <div className="flex items-center shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onEditSong(song)}
            className="size-6 p-0 text-text-muted hover:text-text-primary"
            title="Edit song"
          >
            <Pencil size={14} weight="regular" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => toggleFavorite(song.id)}
            className={`size-6 p-0 ${
              song.isFavorite
                ? 'text-amber-400 opacity-100'
                : 'text-text-muted hover:text-text-primary'
            }`}
            title={song.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
          >
            <Star size={14} weight={song.isFavorite ? 'fill' : 'bold'} />
          </Button>

          <Dropdown
            align="right"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="size-6 p-0 text-text-muted hover:text-text-primary flex items-center justify-center"
                title="More options"
              >
                <DotsThreeVertical size={14} weight="regular" />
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
  onSongAction,
  focusSongAction,
  onActionFocused,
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
  capturePlanGuard = captureAgendaGuard,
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

  const { toast } = useToast()
  const { activeBook, activeChapter, selection, loadedVerses } = useScriptureStore()
  const { primaryLabel: translationLabel, secondaryTranslationId } = useTranslationSelection()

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

  const songSearchRef = useRef<HTMLInputElement>(null)
  const songActionRefs = useRef<Partial<Record<SongAction, HTMLButtonElement | null>>>({})
  useEffect(() => {
    if (!focusSongAction || activeTab !== 'songs' || collapsed) return
    const frame = requestAnimationFrame(() => {
      if (focusSongAction === 'search') songSearchRef.current?.focus()
      else songActionRefs.current[focusSongAction]?.focus()
      onActionFocused?.()
    })
    return () => cancelAnimationFrame(frame)
  }, [focusSongAction, activeTab, collapsed, onActionFocused])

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
      <div className="px-0.5 @[240px]:px-2xs py-0.5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-0.5 shrink-0">
        <div className="flex items-center shrink-0">
          <Tabs
            size="sm"
            variant="underline"
            activeId={activeTab}
            onChange={(id) => onTabChange(id as 'songs' | 'scriptures')}
            className="border-b-0 !gap-0 [&_[role=tab]]:px-0.5 @[240px]:[&_[role=tab]]:px-xs [&_[role=tab]>span]:hidden @[344px]:[&_[role=tab]>span]:flex"
            items={[
              {
                id: 'songs',
                label: 'Songs',
                icon: <MusicNote size={12} weight="bold" />,
                'aria-label': 'Songs'
              },
              {
                id: 'scriptures',
                label: 'Scriptures',
                icon: <BookOpen size={12} weight="bold" />,
                'aria-label': 'Scriptures',
                'data-testid': 'library-tab-scriptures'
              }
            ]}
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Add to Agenda"
          disabled={!isAddEnabled}
          onClick={() => {
            if (activeTab === 'songs') {
              onAddSelectedToFlow()
            } else {
              if (loadedVerses.length === 0 || !onAddScriptureToFlow) return
              const title = `${referenceTitle} (${translationLabel})`
              const referenceLabel = formatReference(selection.segments) || undefined
              const current = captureScriptureAddGuard(capturePlanGuard(), toast)
              const generation = ++scriptureAddGenerationRef.current
              void (async () => {
                const slides = await buildScriptureSlidesFromCurrentSettings(
                  loadedVerses,
                  referenceLabel
                )
                if (!current()) return
                if (
                  generation !== scriptureAddGenerationRef.current ||
                  selection.segments !== useScriptureStore.getState().selection.segments
                )
                  return
                const translationId = loadedVerses[0]?.translationId || selection.translationId
                onAddScriptureToFlow(title, slides, {
                  ...selection,
                  translationId,
                  secondaryTranslationId: effectiveSecondaryTranslation(
                    translationId,
                    secondaryTranslationId
                  )
                })
              })()
            }
          }}
          title={
            isAddEnabled
              ? 'Add to Agenda'
              : activeTab === 'songs'
                ? 'Select a song to add it to Agenda'
                : 'Select verses to add them to Agenda'
          }
          className="h-7 px-0.5 @[240px]:px-1 gap-1 text-[11px] font-semibold text-action-primary hover:bg-action-primary/10 disabled:text-text-muted disabled:opacity-70"
        >
          <Plus className="hidden @[280px]:block" size={13} weight="bold" />
          <span className="hidden @[280px]:inline">Add to Agenda</span>
          <span className="@[280px]:hidden">+ Agenda</span>
        </Button>
      </div>

      {!collapsed &&
        (activeTab === 'songs' ? (
          <>
            <div
              aria-label="Song actions"
              role="group"
              className="flex flex-wrap shrink-0 items-center gap-1 px-1 pt-1"
            >
              {(Object.keys(songActions) as SongAction[]).map((id) => (
                <Button
                  key={id}
                  ref={(node) => {
                    songActionRefs.current[id] = node
                  }}
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="h-6 gap-1 px-1 text-[11px] text-text-secondary hover:text-action-primary focus:ring-2 focus:ring-action-primary"
                  onClick={() => onSongAction(id)}
                >
                  {id === 'new-song' ? <Plus size={13} /> : <UploadSimple size={13} />}
                  {songActions[id]}
                </Button>
              ))}
            </div>
            <div
              data-testid="song-library-toolbar"
              className="px-xs py-[5px] border-b border-border-subtle bg-background-elevated flex items-center gap-2xs shrink-0 min-w-0"
            >
              <SearchInput
                ref={songSearchRef}
                value={searchQuery}
                onChange={handleSearchChange}
                aria-label="Search songs"
                clearLabel="Clear song search"
                placeholder="Search"
                containerClassName="flex-1 min-w-0"
              />

              <div className="flex items-center gap-2xs shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFavoritesOnly(!favoritesOnly)}
                  aria-pressed={favoritesOnly}
                  title={favoritesOnly ? 'Showing favorites only' : 'Filter by favorites'}
                  className={`size-7 p-0 shrink-0 ${
                    favoritesOnly
                      ? 'bg-action-primary/10 text-action-primary'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <Star size={14} weight={favoritesOnly ? 'fill' : 'bold'} />
                </Button>

                <Dropdown
                  align="left"
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      title="Filter by tag"
                      className={`px-xs h-7 min-w-7 max-w-[86px] text-[11px] gap-1 shrink-0 ${
                        selectedTagId
                          ? 'bg-action-primary/10 border-action-primary/30 text-action-primary'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Tag
                        size={14}
                        weight={selectedTagId ? 'fill' : 'bold'}
                        className="shrink-0"
                      />
                      <span className="hidden @[390px]:inline truncate">
                        {selectedTag ? selectedTag.name : 'Tags'}
                      </span>
                    </Button>
                  }
                  items={[
                    {
                      id: 'all-tags',
                      label: 'All Tags',
                      onClick: () => setSelectedTagId(null),
                      icon: <Tag size={14} weight="bold" />
                    },
                    ...tagsList.map((tag) => ({
                      id: tag.id,
                      label: tag.name,
                      active: selectedTagId === tag.id,
                      onClick: () => setSelectedTagId(tag.id),
                      icon: <Tag size={14} weight="bold" />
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
                      className="px-xs h-7 min-w-7 text-[11px] gap-1 text-text-secondary shrink-0"
                    >
                      <ArrowsDownUp size={14} weight="bold" className="shrink-0" />
                      <span className="hidden @[390px]:inline truncate">{sortLabels[sortBy]}</span>
                    </Button>
                  }
                  items={[
                    {
                      id: 'sort-title',
                      active: sortBy === 'title',
                      label: 'Alphabetical: Title',
                      onClick: () => setSortBy('title')
                    },
                    {
                      id: 'sort-artist',
                      active: sortBy === 'artist',
                      label: 'Alphabetical: Artist',
                      onClick: () => setSortBy('artist')
                    },
                    {
                      id: 'sort-recent',
                      active: sortBy === 'recent',
                      label: 'Recently Used',
                      onClick: () => setSortBy('recent')
                    },
                    {
                      id: 'sort-popular',
                      active: sortBy === 'popular',
                      label: 'Most Used',
                      onClick: () => setSortBy('popular')
                    }
                  ]}
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-xs flex flex-col gap-[2px]">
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
                    songs.find((s) => s.id === id) ||
                    recentSongs.find((s) => s.id === id) ||
                    mostUsedSongs.find((s) => s.id === id)
                  if (song) onSelectSong(song)
                }}
              />
              {loading ? (
                <div className="flex-1 flex flex-col items-center justify-center py-xl gap-xs text-center text-text-muted">
                  <Spinner size={20} className="animate-spin text-action-primary" />
                  <span className="text-[10px] font-medium">Loading song library...</span>
                </div>
              ) : filteredSongs.length > 0 ? (
                <div className="flex-1 min-h-10 relative">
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
                <div className="flex-1 flex flex-col items-center justify-center p-xs gap-1 text-center overflow-auto">
                  <span className="text-xs text-text-secondary font-medium">
                    {searchLoading ? 'Searching…' : 'No songs found'}
                  </span>
                  {!searchLoading && (searchQuery || favoritesOnly || selectedTagId) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-action-primary"
                      onClick={() => {
                        setSearchQuery('')
                        setSelectedTagId(null)
                        setFavoritesOnly(false)
                      }}
                    >
                      Clear search and filters
                    </Button>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <ScriptureLibraryBrowser
            onPreviewScripture={onPreviewScripture}
            capturePlanGuard={capturePlanGuard}
            onAddScriptureToFlow={onAddScriptureToFlow}
            projectId={projectId}
          />
        ))}
    </div>
  )
}
