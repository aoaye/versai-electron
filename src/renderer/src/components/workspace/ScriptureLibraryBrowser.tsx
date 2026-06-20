import React, { useEffect, useState } from 'react'
import {
  BookOpen,
  MagnifyingGlass,
  Star,
  Clock,
  Plus,
  Play,
  Trash,
  Spinner,
  ArrowRight
} from '@phosphor-icons/react'
import { useBibleStore, useScriptureStore } from '../../stores'
import { useToast } from '../ui/Toast'

interface ScriptureLibraryBrowserProps {
  onPreviewScripture?: (title: string, slides: { id: string; text: string }[]) => void
  onAddScriptureToFlow?: (title: string, slides: { id: string; text: string }[]) => void
  projectId?: string
}

type ScriptureSubTab = 'lookup' | 'search' | 'favorites' | 'recents'

export const ScriptureLibraryBrowser: React.FC<ScriptureLibraryBrowserProps> = ({
  onPreviewScripture,
  onAddScriptureToFlow,
  projectId
}) => {
  const { toast } = useToast()
  const { installedBibles, activeTranslationId, setActiveTranslationId } = useBibleStore()
  const {
    books,
    activeBook,
    chaptersCount,
    activeChapter,
    versesCount,
    selectedVerseStart,
    selectedVerseEnd,
    loadedVerses,
    searchResults,
    favorites,
    recents,
    loading,
    searchQuery,
    fetchBooks,
    selectBook,
    selectChapter,
    setVerseRange,
    loadPreviewVerses,
    performSearch,
    fetchFavorites,
    toggleFavorite,
    loadRecentsForProject,
    addRecentScripture,
    clearRecents
  } = useScriptureStore()

  const [subTab, setSubTab] = useState<ScriptureSubTab>('lookup')
  const [searchInput, setSearchInput] = useState('')

  // Sync books when translation changes
  useEffect(() => {
    if (activeTranslationId) {
      fetchBooks(activeTranslationId)
    }
  }, [activeTranslationId, fetchBooks])

  // Initial favorites & recents load
  useEffect(() => {
    fetchFavorites()
    if (projectId) {
      loadRecentsForProject(projectId)
    }
  }, [projectId, fetchFavorites, loadRecentsForProject])

  // Auto load preview verses when range changes
  useEffect(() => {
    if (activeTranslationId && activeBook && activeChapter && selectedVerseStart) {
      loadPreviewVerses(activeTranslationId)
    }
  }, [
    activeTranslationId,
    activeBook,
    activeChapter,
    selectedVerseStart,
    selectedVerseEnd,
    loadPreviewVerses
  ])

  // Helper to format scripture reference
  const getReferenceString = (
    bookName: string,
    chapter: number,
    start: number,
    end?: number | null
  ): string => {
    if (end && end > start) {
      return `${bookName} ${chapter}:${start}-${end}`
    }
    return `${bookName} ${chapter}:${start}`
  }

  // Handle book select
  const handleBookChange = (e: React.ChangeEvent<HTMLSelectElement>): void => {
    const bookNum = parseInt(e.target.value, 10)
    const book = books.find((b) => b.bookNumber === bookNum) || null
    if (activeTranslationId) {
      selectBook(activeTranslationId, book)
    }
  }

  // Handle chapter select
  const handleChapterChange = (e: React.ChangeEvent<HTMLSelectElement>): void => {
    const ch = parseInt(e.target.value, 10) || null
    if (activeTranslationId) {
      selectChapter(activeTranslationId, ch)
    }
  }

  // Run keyword search
  const handleSearchSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (activeTranslationId && searchInput.trim()) {
      performSearch(activeTranslationId, searchInput)
    }
  }

  // Load a full passage (from favorites/recents/search click)
  const loadPassage = async (
    bookNumber: number,
    bookName: string,
    chapter: number,
    start: number,
    end: number
  ): Promise<void> => {
    const book = books.find((b) => b.bookNumber === bookNumber) || {
      bookNumber,
      bookName,
      bookAbbreviation: bookName.substring(0, 3)
    }
    if (activeTranslationId) {
      await selectBook(activeTranslationId, book)
      await selectChapter(activeTranslationId, chapter)
      setVerseRange(start, end)
      setSubTab('lookup')
    }
  }

  // Prepare slides format for flow/presentation preview
  const getSlidesForCurrentRange = (): { id: string; text: string }[] => {
    if (loadedVerses.length === 0) return []
    return loadedVerses.map((v) => ({
      id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}-${Date.now()}`,
      text: `${v.bookName} ${v.chapter}:${v.verse}\n\n${v.text}`
    }))
  }

  // Trigger preview in center pane
  const triggerPreview = (): void => {
    if (
      !onPreviewScripture ||
      loadedVerses.length === 0 ||
      !activeBook ||
      !activeChapter ||
      !selectedVerseStart
    )
      return
    const refTitle = getReferenceString(
      activeBook.bookName,
      activeChapter,
      selectedVerseStart,
      selectedVerseEnd
    )
    const slides = getSlidesForCurrentRange()
    onPreviewScripture(`Preview: ${refTitle} (${activeTranslationId})`, slides)

    // Add to project-keyed recents history
    if (projectId) {
      addRecentScripture(
        projectId,
        activeBook.bookNumber,
        activeBook.bookName,
        activeChapter,
        selectedVerseStart,
        selectedVerseEnd ?? selectedVerseStart
      )
    }
  }

  // Trigger Go Live directly
  const triggerGoLive = (): void => {
    if (loadedVerses.length === 0 || !activeBook || !activeChapter || !selectedVerseStart) return
    const slides = getSlidesForCurrentRange()

    // Register slides to live presentation state directly
    // @ts-ignore (external Zustand stores)
    import('../../stores').then(({ usePresentationStore, useOutputStore }) => {
      usePresentationStore.setState({
        liveSlides: slides,
        liveSlideId: slides[0]?.id || ''
      })
      useOutputStore.getState().setLiveOutputText(slides[0]?.text || '')
    })

    toast(
      `Go Live: ${getReferenceString(activeBook.bookName, activeChapter, selectedVerseStart, selectedVerseEnd)}`,
      'success'
    )

    // Add to recents
    if (projectId) {
      addRecentScripture(
        projectId,
        activeBook.bookNumber,
        activeBook.bookName,
        activeChapter,
        selectedVerseStart,
        selectedVerseEnd ?? selectedVerseStart
      )
    }
  }

  // Trigger Add to Service Flow
  const triggerAddToFlow = (): void => {
    if (
      !onAddScriptureToFlow ||
      loadedVerses.length === 0 ||
      !activeBook ||
      !activeChapter ||
      !selectedVerseStart
    )
      return
    const refTitle = getReferenceString(
      activeBook.bookName,
      activeChapter,
      selectedVerseStart,
      selectedVerseEnd
    )
    const slides = getSlidesForCurrentRange()
    onAddScriptureToFlow(`${refTitle} (${activeTranslationId})`, slides)
  }

  // Handle Favorites toggle
  const handleFavoriteToggle = (): void => {
    if (!activeBook || !activeChapter || !selectedVerseStart) return
    toggleFavorite(
      activeBook.bookNumber,
      activeBook.bookName,
      activeChapter,
      selectedVerseStart,
      selectedVerseEnd ?? selectedVerseStart
    )
  }

  // Check if current preview is in favorites
  const isCurrentFavorited = (): boolean => {
    if (!activeBook || !activeChapter || !selectedVerseStart) return false
    return favorites.some(
      (f) =>
        f.bookNumber === activeBook.bookNumber &&
        f.chapter === activeChapter &&
        f.verseStart === selectedVerseStart &&
        f.verseEnd === (selectedVerseEnd ?? selectedVerseStart)
    )
  }

  if (installedBibles.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-md text-center bg-background-elevated">
        <BookOpen size={36} className="text-text-muted/40 mb-sm" />
        <span className="text-xs font-semibold text-text-primary">No Bible Translations</span>
        <span className="text-[10px] text-text-muted mt-2xs max-w-[200px]">
          Please go to Settings to install one of the supported Bible formats.
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none overflow-hidden text-xs">
      {/* Translation Selector Bar */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between shrink-0 gap-sm">
        <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
          Bible:
        </span>
        <select
          value={activeTranslationId || ''}
          onChange={(e) => setActiveTranslationId(e.target.value)}
          className="flex-1 text-xs bg-background border border-border-subtle rounded px-xs py-[3px] text-text-primary focus:outline-none focus:border-action-primary"
        >
          {installedBibles.map((bible) => (
            <option key={bible.id} value={bible.id}>
              {bible.name} ({bible.id})
            </option>
          ))}
        </select>
      </div>

      {/* Sub tabs */}
      <div className="flex border-b border-border-subtle shrink-0 bg-background/50">
        {(
          [
            { id: 'lookup', label: 'Lookup', icon: <BookOpen size={11} /> },
            { id: 'search', label: 'Search', icon: <MagnifyingGlass size={11} /> },
            { id: 'favorites', label: 'Favs', icon: <Star size={11} /> },
            { id: 'recents', label: 'History', icon: <Clock size={11} /> }
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`flex-1 py-xs flex items-center justify-center gap-2xs font-semibold text-[10px] border-b-2 cursor-pointer transition-all ${
              subTab === tab.id
                ? 'border-action-primary text-text-primary bg-background-elevated'
                : 'border-transparent text-text-muted hover:text-text-primary hover:bg-background-secondary/30'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Tab 1: Lookup */}
        {subTab === 'lookup' && (
          <div className="p-sm flex flex-col gap-xs shrink-0 bg-background/20 border-b border-border-subtle/50">
            {/* Book Selector */}
            <div className="flex items-center gap-xs">
              <span className="w-10 text-[10px] text-text-muted font-medium">Book:</span>
              <select
                value={activeBook?.bookNumber || ''}
                onChange={handleBookChange}
                className="flex-1 bg-background border border-border-subtle rounded px-xs py-[4px] text-text-primary focus:outline-none"
              >
                <option value="">-- Select Book --</option>
                {books.map((b) => (
                  <option key={b.bookNumber} value={b.bookNumber}>
                    {b.bookName}
                  </option>
                ))}
              </select>
            </div>

            {/* Chapter Selector */}
            {activeBook && (
              <div className="flex items-center gap-xs animate-fade-in">
                <span className="w-10 text-[10px] text-text-muted font-medium">Chapter:</span>
                <select
                  value={activeChapter || ''}
                  onChange={handleChapterChange}
                  className="flex-1 bg-background border border-border-subtle rounded px-xs py-[4px] text-text-primary focus:outline-none"
                >
                  <option value="">-- Select Chapter --</option>
                  {Array.from({ length: chaptersCount }, (_, i) => i + 1).map((ch) => (
                    <option key={ch} value={ch}>
                      Chapter {ch}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Verse Range Selector */}
            {activeBook && activeChapter && (
              <div className="flex items-center gap-xs animate-fade-in">
                <span className="w-10 text-[10px] text-text-muted font-medium">Verses:</span>
                <div className="flex-1 flex items-center gap-2xs">
                  <select
                    value={selectedVerseStart || ''}
                    onChange={(e) => {
                      const start = parseInt(e.target.value, 10) || null
                      setVerseRange(
                        start,
                        selectedVerseEnd && selectedVerseEnd >= (start ?? 1)
                          ? selectedVerseEnd
                          : start
                      )
                    }}
                    className="flex-1 bg-background border border-border-subtle rounded px-2xs py-[4px] text-text-primary focus:outline-none text-center"
                  >
                    <option value="">From</option>
                    {Array.from({ length: versesCount }, (_, i) => i + 1).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <ArrowRight size={10} className="text-text-muted" />
                  <select
                    value={selectedVerseEnd || ''}
                    disabled={!selectedVerseStart}
                    onChange={(e) => {
                      const end = parseInt(e.target.value, 10) || null
                      setVerseRange(selectedVerseStart, end)
                    }}
                    className="flex-1 bg-background border border-border-subtle rounded px-2xs py-[4px] text-text-primary focus:outline-none text-center disabled:opacity-50"
                  >
                    <option value="">To</option>
                    {selectedVerseStart &&
                      Array.from(
                        { length: versesCount - selectedVerseStart + 1 },
                        (_, i) => i + selectedVerseStart
                      ).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Keyword Search */}
        {subTab === 'search' && (
          <div className="flex-1 overflow-hidden flex flex-col">
            <form
              onSubmit={handleSearchSubmit}
              className="p-sm border-b border-border-subtle/50 flex gap-2xs shrink-0"
            >
              <div className="relative flex-1 flex items-center">
                <MagnifyingGlass
                  size={12}
                  className="absolute left-xs text-text-muted pointer-events-none"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Enter keyword (e.g. grace, light)..."
                  className="w-full bg-background border border-border-subtle rounded pl-xl pr-xs py-[4px] text-text-primary placeholder:text-text-muted/40 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!searchInput.trim()}
                className="px-sm py-[4px] bg-action-primary text-white font-semibold rounded hover:bg-action-primary-hover disabled:opacity-40 cursor-pointer"
              >
                Search
              </button>
            </form>

            {/* Results */}
            <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[3px]">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-xl text-text-muted gap-2xs">
                  <Spinner size={16} className="animate-spin text-action-primary" />
                  <span className="text-[10px]">Searching scripture...</span>
                </div>
              ) : searchResults.length > 0 ? (
                searchResults.map((v) => (
                  <div
                    key={v.id}
                    onClick={() =>
                      loadPassage(v.bookNumber, v.bookName, v.chapter, v.verse, v.verse)
                    }
                    className="p-xs bg-background/40 hover:bg-background-secondary rounded border border-border-subtle/30 cursor-pointer transition-colors"
                  >
                    <div className="flex justify-between font-bold text-[10px] text-action-primary mb-[2px]">
                      <span>
                        {v.bookName} {v.chapter}:{v.verse}
                      </span>
                    </div>
                    <p className="text-[10px] text-text-primary line-clamp-2 leading-snug">
                      {v.text}
                    </p>
                  </div>
                ))
              ) : searchQuery ? (
                <div className="text-center py-lg text-[10px] text-text-muted italic">
                  No matches found for &quot;{searchQuery}&quot;
                </div>
              ) : (
                <div className="text-center py-lg text-[10px] text-text-muted italic">
                  Type a word above to search the translation.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Favorites */}
        {subTab === 'favorites' && (
          <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[2px]">
            {favorites.length > 0 ? (
              favorites.map((f) => (
                <div
                  key={f.id}
                  onClick={() =>
                    loadPassage(f.bookNumber, f.bookName, f.chapter, f.verseStart, f.verseEnd)
                  }
                  className="group flex items-center justify-between p-xs bg-background/30 hover:bg-background-secondary rounded border border-border-subtle/30 cursor-pointer transition-colors"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-bold text-text-primary">
                      {getReferenceString(f.bookName, f.chapter, f.verseStart, f.verseEnd)}
                    </span>
                    <span className="text-[9px] text-text-muted">
                      Saved: {new Date(f.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleFavorite(f.bookNumber, f.bookName, f.chapter, f.verseStart, f.verseEnd)
                    }}
                    className="p-[3px] rounded hover:bg-background/80 text-amber-400 cursor-pointer"
                  >
                    <Star size={11} weight="fill" />
                  </button>
                </div>
              ))
            ) : (
              <div className="text-center py-lg text-[10px] text-text-muted italic">
                No favorite scriptures saved. Tap the star icon on any preview to bookmark it.
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Recents */}
        {subTab === 'recents' && (
          <div className="flex-1 overflow-hidden flex flex-col">
            {recents.length > 0 && (
              <div className="p-xs shrink-0 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (projectId && window.confirm('Clear search history?')) {
                      clearRecents(projectId)
                    }
                  }}
                  className="text-[9px] text-status-danger hover:underline cursor-pointer flex items-center gap-2xs"
                >
                  <Trash size={10} /> Clear History
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-xs flex flex-col gap-[2px]">
              {recents.length > 0 ? (
                recents.map((r) => (
                  <div
                    key={r.id}
                    onClick={() =>
                      loadPassage(r.bookNumber, r.bookName, r.chapter, r.verseStart, r.verseEnd)
                    }
                    className="p-xs bg-background/30 hover:bg-background-secondary rounded border border-border-subtle/30 cursor-pointer transition-colors flex items-center justify-between"
                  >
                    <div className="flex flex-col">
                      <span className="font-bold text-text-primary">
                        {getReferenceString(r.bookName, r.chapter, r.verseStart, r.verseEnd)}
                      </span>
                      <span className="text-[9px] text-text-muted">
                        Opened:{' '}
                        {new Date(r.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-lg text-[10px] text-text-muted italic">
                  No recent scripture history.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Preview & Action Panel at bottom */}
        {subTab === 'lookup' && activeBook && activeChapter && selectedVerseStart && (
          <div className="flex-1 border-t border-border-subtle bg-background-secondary/20 flex flex-col overflow-hidden animate-fade-in">
            {/* Passage title & Favorite switch */}
            <div className="px-md py-xs border-b border-border-subtle/40 flex items-center justify-between bg-background-elevated/40">
              <span className="font-bold text-text-primary">
                {getReferenceString(
                  activeBook.bookName,
                  activeChapter,
                  selectedVerseStart,
                  selectedVerseEnd
                )}
              </span>
              <button
                type="button"
                onClick={handleFavoriteToggle}
                className={`p-xs rounded-full hover:bg-background-secondary cursor-pointer ${
                  isCurrentFavorited()
                    ? 'text-amber-400'
                    : 'text-text-muted/40 hover:text-amber-400'
                }`}
                title={isCurrentFavorited() ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Star size={12} weight={isCurrentFavorited() ? 'fill' : 'bold'} />
              </button>
            </div>

            {/* Verse content preview list */}
            <div className="flex-1 overflow-y-auto p-md flex flex-col gap-sm">
              {loading ? (
                <div className="flex-1 flex flex-col items-center justify-center text-text-muted gap-2xs">
                  <Spinner size={16} className="animate-spin text-action-primary" />
                  <span className="text-[10px]">Loading verses...</span>
                </div>
              ) : loadedVerses.length > 0 ? (
                loadedVerses.map((v) => (
                  <div key={v.id} className="text-xs leading-relaxed text-text-primary">
                    <span className="font-bold text-action-primary mr-xs bg-action-primary/10 px-xs py-[1px] rounded text-[9px] select-none">
                      {v.verse}
                    </span>
                    {v.text}
                  </div>
                ))
              ) : (
                <div className="text-center py-lg text-[10px] text-text-muted italic">
                  No verses loaded.
                </div>
              )}
            </div>

            {/* Actions Footer */}
            <div className="p-sm border-t border-border-subtle bg-background-secondary/30 flex gap-sm shrink-0">
              <button
                type="button"
                onClick={triggerPreview}
                disabled={loadedVerses.length === 0}
                className="flex-1 py-sm bg-background border border-border-subtle rounded-md text-[10px] font-bold text-text-primary hover:border-border-strong hover:bg-background-secondary cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                👁 Preview
              </button>
              <button
                type="button"
                onClick={triggerGoLive}
                disabled={loadedVerses.length === 0}
                className="flex-1 py-sm bg-action-accent text-white rounded-md text-[10px] font-bold hover:bg-violet-700 cursor-pointer shadow transition-all flex items-center justify-center gap-xs disabled:opacity-40 disabled:cursor-not-allowed border-0"
              >
                <Play size={10} weight="fill" /> Go Live
              </button>
              {onAddScriptureToFlow && (
                <button
                  type="button"
                  onClick={triggerAddToFlow}
                  disabled={loadedVerses.length === 0}
                  className="p-sm bg-background border border-border-subtle rounded-md hover:border-border-strong hover:bg-background-secondary cursor-pointer flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Add to Service Flow"
                >
                  <Plus size={11} weight="bold" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
