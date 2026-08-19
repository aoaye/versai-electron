import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  MagnifyingGlass,
  Star,
  Clock,
  Trash,
  Spinner,
  Plus,
  Play
} from '@phosphor-icons/react'
import {
  useBibleStore,
  useScriptureStore,
  usePresentationStore,
  useSettingsStore
} from '../../stores'
import { ScriptureBookInfo, ProjectSlide } from '../../../../shared/types'
import { useToast } from '../ui/Toast'
import { Button, Input } from '../ui'
import { buildScriptureSlides, verseBoundsFromList } from '../../utils/scriptureSlides'
import { usePresentLive } from '../../live/usePresentLive'
import {
  formatReference,
  resolveBookFromCatalog,
  segmentsFromLegacyRange,
  splitBookAndNumbers,
  toScriptureRef,
  typedReferenceIntent
} from '../../../../shared/scriptureReference'
import { useVerseSelection } from '../../hooks/useVerseSelection'
import { useElementWidth } from '../../hooks/useElementWidth'
import { getScripturePickerDensity } from './scripturePickerDensity'

interface ScriptureLibraryBrowserProps {
  onPreviewScripture?: (title: string, slides: ProjectSlide[]) => void
  onAddScriptureToFlow?: (title: string, slides: ProjectSlide[]) => void
  projectId?: string
}

type ScriptureSubTab = 'lookup' | 'search' | 'favorites' | 'recents'

interface BookCategory {
  name: string
  color: string
}

function getBookCategory(bookNum: number): BookCategory {
  if (bookNum <= 5) return { name: 'Law', color: 'bg-[#7c5a3c]' }
  if (bookNum <= 17) return { name: 'History', color: 'bg-[#d97706]' }
  if (bookNum <= 22) return { name: 'Poetry', color: 'bg-[#b91c1c]' }
  if (bookNum <= 39) return { name: 'Prophets', color: 'bg-[#7e22ce]' }
  if (bookNum <= 44) return { name: 'Gospels & Acts', color: 'bg-[#0891b2]' }
  if (bookNum <= 65) return { name: 'Epistles', color: 'bg-[#059669]' }
  return { name: 'Revelation', color: 'bg-[#84cc16]' }
}

export const ScriptureLibraryBrowser: React.FC<ScriptureLibraryBrowserProps> = ({
  projectId,
  onPreviewScripture,
  onAddScriptureToFlow
}) => {
  const { installedBibles, activeTranslationId, setActiveTranslationId } = useBibleStore()
  const {
    books,
    activeBook,
    chaptersCount,
    activeChapter,
    versesCount,
    searchResults,
    favorites,
    recents,
    loading,
    searchQuery,
    fetchBooks,
    selectBook,
    selectChapter,
    applyScriptureRef,
    ensureBookAndChapter,
    loadPreviewVerses,
    performSearch,
    fetchFavorites,
    toggleFavorite,
    loadRecentsForProject,
    clearRecents
  } = useScriptureStore()

  const { toast } = useToast()
  const { bibleVersionDisplay, scriptureVerseLayout, scriptureBrowseMode } = useSettingsStore()
  const { setTransientPreviewSlides, setActiveSlideId } = usePresentationStore()
  const { presentGeneratedSlides } = usePresentLive()
  const verseSelection = useVerseSelection({
    onEnterPreview: () => {
      if (!onPreviewScripture) return
      const { loadedVerses, selection } = useScriptureStore.getState()
      if (loadedVerses.length === 0) return
      const title = formatReference(selection.segments)
      const bounds = verseBoundsFromList(loadedVerses)
      const bible = useBibleStore.getState()
      const settings = useSettingsStore.getState()
      const translation = bible.installedBibles.find(
        (item) => item.id === bible.activeTranslationId
      )
      const suffix = bible.activeTranslationId
        ? settings.bibleVersionDisplay === 'name' && translation
          ? translation.name
          : bible.activeTranslationId
        : ''
      onPreviewScripture(
        `${title} (${suffix})`,
        buildScriptureSlides(loadedVerses, {
          layout: settings.scriptureVerseLayout,
          versionSuffix: suffix,
          rangeStart: bounds.rangeStart,
          rangeEnd: bounds.rangeEnd,
          referenceLabel: title || undefined
        })
      )
    }
  })

  const [subTab, setSubTab] = useState<ScriptureSubTab>('lookup')
  const lookupRailsRef = useRef<HTMLDivElement>(null)
  const lookupWidth = useElementWidth(lookupRailsRef, subTab)
  const pickerDensity = getScripturePickerDensity(lookupWidth)

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    visible: boolean
    item: {
      bookNumber: number
      bookName: string
      chapter: number
      verseStart: number
      verseEnd: number
    }
  } | null>(null)

  // Close context menu on outside click
  useEffect(() => {
    const handleCloseMenu = (): void => {
      if (contextMenu) setContextMenu(null)
    }
    window.addEventListener('click', handleCloseMenu)
    return () => window.removeEventListener('click', handleCloseMenu)
  }, [contextMenu])

  const handleContextMenu = (
    e: React.MouseEvent,
    item: {
      bookNumber: number
      bookName: string
      chapter: number
      verseStart: number
      verseEnd: number
    }
  ): void => {
    e.preventDefault()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      visible: true,
      item
    })
  }

  // Active translation details for versionSuffix
  const activeTranslation = installedBibles.find((b) => b.id === activeTranslationId)
  const versionSuffix = activeTranslationId
    ? bibleVersionDisplay === 'name' && activeTranslation
      ? activeTranslation.name
      : activeTranslationId
    : ''

  const handleContextAction = async (
    action: 'add' | 'present' | 'preview',
    item: {
      bookNumber: number
      bookName: string
      chapter: number
      verseStart: number
      verseEnd: number
    }
  ): Promise<void> => {
    if (!activeTranslationId) return
    await loadPassage(item.bookNumber, item.bookName, item.chapter, item.verseStart, item.verseEnd)
    if (action === 'preview') return

    const verses = useScriptureStore.getState().loadedVerses
    if (verses.length === 0) {
      toast(`Failed to load verses for ${item.bookName}`, 'danger')
      return
    }
    const title = formatReference(
      segmentsFromLegacyRange(
        item.bookNumber,
        item.bookName,
        item.chapter,
        item.verseStart,
        item.verseEnd
      )
    )
    const bounds = verseBoundsFromList(verses)
    const slides = buildScriptureSlides(verses, {
      layout: scriptureVerseLayout,
      versionSuffix,
      rangeStart: bounds.rangeStart,
      rangeEnd: bounds.rangeEnd,
      referenceLabel: title
    })

    if (action === 'add') {
      onAddScriptureToFlow?.(`${title} (${versionSuffix})`, slides)
      return
    }

    if (onPreviewScripture) {
      onPreviewScripture(`${title} (${versionSuffix})`, slides)
    } else {
      setTransientPreviewSlides(slides)
      setActiveSlideId(slides[0].id)
    }
    presentGeneratedSlides(slides)
    toast(`Presenting ${title} live`, 'success')
  }
  const [searchMode, setSearchMode] = useState<'reference' | 'keyword'>('reference')
  const [searchInput, setSearchInput] = useState('')
  const [refSearchValue, setRefSearchValue] = useState('')
  const [refInputFocused, setRefInputFocused] = useState(false)
  const lastInputLength = React.useRef(0)
  const composedRef = refInputFocused ? refSearchValue : verseSelection.formattedReference

  const handleRefInputFocus = (): void => {
    setRefSearchValue(verseSelection.formattedReference)
    setRefInputFocused(true)
  }

  const handleRefInputBlur = (): void => {
    void applyTypedReference(refSearchValue || verseSelection.formattedReference)
    setRefInputFocused(false)
  }

  useEffect(() => {
    if (activeTranslationId && activeBook && activeChapter) {
      void loadPreviewVerses(activeTranslationId)
    }
  }, [activeTranslationId, activeBook, activeChapter, loadPreviewVerses])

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

  // Helper to format scripture reference
  const getReferenceString = (
    bookName: string,
    chapter: number,
    start: number,
    end?: number | null
  ): string => {
    return formatReference(segmentsFromLegacyRange(0, bookName, chapter, start, end ?? start))
  }

  const handleBookClick = async (book: ScriptureBookInfo): Promise<void> => {
    if (activeTranslationId) {
      await selectBook(activeTranslationId, book)
    }
  }

  const handleChapterClick = async (chapter: number): Promise<void> => {
    if (activeTranslationId) {
      // Continuous browse keeps the passage and scrolls; chapter mode resets like VRS-105.
      await selectChapter(activeTranslationId, chapter, {
        preserveSelection: scriptureBrowseMode === 'continuous'
      })
    }
  }

  // Handle keyword search submit
  const handleSearchSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (activeTranslationId && searchInput.trim()) {
      performSearch(activeTranslationId, searchInput)
    }
  }

  // Load full passage (from favorites / recents / search results clicks)
  const loadPassage = async (
    bookNumber: number,
    bookName: string,
    chapter: number,
    start: number,
    end: number
  ): Promise<void> => {
    if (!activeTranslationId) return
    const book = books.find((b) => b.bookNumber === bookNumber) || {
      bookNumber,
      bookName,
      bookAbbreviation: bookName.substring(0, 3)
    }
    await selectBook(activeTranslationId, book)
    await applyScriptureRef({
      bookNumber,
      bookName,
      chapter,
      verseStart: start,
      verseEnd: end,
      translationId: activeTranslationId,
      segments: segmentsFromLegacyRange(bookNumber, bookName, chapter, start, end)
    })
    setRefInputFocused(false)
    setSubTab('lookup')
  }

  const applyTypedReference = async (raw: string): Promise<void> => {
    if (!activeTranslationId) return
    const intent = typedReferenceIntent(raw, (part) => resolveBookFromCatalog(part, books))
    if (intent.type === 'none') return
    if (intent.type === 'navigate-book') {
      const book = books.find((entry) => entry.bookNumber === intent.book.bookNumber)
      if (book) await selectBook(activeTranslationId, book)
      return
    }
    if (intent.type === 'navigate-chapter') {
      const book = books.find((entry) => entry.bookNumber === intent.book.bookNumber) || {
        bookNumber: intent.book.bookNumber,
        bookName: intent.book.bookName,
        bookAbbreviation: intent.book.bookName.substring(0, 3)
      }
      await ensureBookAndChapter(activeTranslationId, book, intent.chapter)
      return
    }
    const ref = toScriptureRef(intent.segments, activeTranslationId)
    if (!ref) return
    await applyScriptureRef(ref)
  }

  const handleRefSearchChange = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const val = e.target.value
    const filtered = val.replace(/[^a-zA-Z0-9\s:\-,;]/g, '')

    const isAddition = filtered.length > lastInputLength.current
    lastInputLength.current = filtered.length

    if (isAddition) {
      const { bookPart, numbersPart } = splitBookAndNumbers(filtered)
      const searchLower = bookPart.trim().toLowerCase()
      if (searchLower.length > 0) {
        const matches = books.filter((b) => b.bookName.toLowerCase().startsWith(searchLower))
        if (matches.length === 1) {
          const matchedBook = matches[0]
          if (bookPart.toLowerCase() !== matchedBook.bookName.toLowerCase()) {
            const autocompleted = `${matchedBook.bookName} ${numbersPart}`.trim()
            setRefSearchValue(autocompleted)
            lastInputLength.current = autocompleted.length
            await applyTypedReference(autocompleted)
            return
          }
        }
      }
    }

    setRefSearchValue(filtered)
    await applyTypedReference(filtered)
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
      <div className="p-xs border-b border-border-subtle bg-background-secondary/35 shrink-0 flex flex-col gap-2xs">
        {/* Horizontal scroll of versions */}
        <div className="flex items-center gap-2xs overflow-x-auto pb-[2px] scrollbar-thin">
          {installedBibles.map((bible) => {
            const isSelected = activeTranslationId === bible.id
            const abbreviation = bible.id.split(/[\s_-]+/)[0].toUpperCase()
            return (
              <Button
                key={bible.id}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActiveTranslationId(bible.id)}
                className={`px-sm py-[3px] h-auto min-h-0 text-[10px] font-bold rounded cursor-pointer transition-all border whitespace-nowrap ${
                  isSelected
                    ? 'bg-action-primary border-action-primary text-white shadow-sm'
                    : 'bg-background border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong'
                }`}
              >
                {abbreviation}
              </Button>
            )
          })}
        </div>
        {/* Active translation full name */}
        {activeTranslationId && (
          <div className="px-xs text-[10px] font-semibold text-text-muted truncate">
            {installedBibles.find((b) => b.id === activeTranslationId)?.name || activeTranslationId}
          </div>
        )}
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
          <Button
            key={tab.id}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRefInputFocused(false)
              setSubTab(tab.id)
            }}
            className={`flex-1 py-xs h-auto min-h-0 flex items-center justify-center gap-2xs font-semibold text-[10px] border-b-2 cursor-pointer transition-all rounded-none ${
              subTab === tab.id
                ? 'border-action-primary text-text-primary bg-background-elevated'
                : 'border-transparent text-text-muted hover:text-text-primary hover:bg-background-secondary/30'
            }`}
          >
            {tab.icon}
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Tab 1: Lookup */}
        {subTab === 'lookup' && (
          <div className="flex-1 flex flex-col overflow-hidden min-h-0">
            <div className="px-xs py-2xs border-b border-border-subtle/50 bg-background/40 flex items-center gap-xs shrink-0">
              <Input
                type="text"
                value={composedRef}
                onChange={handleRefSearchChange}
                onFocus={handleRefInputFocus}
                onBlur={handleRefInputBlur}
                placeholder="Select verses"
                aria-label="Composed scripture reference"
                className="flex-1 min-w-0 h-auto bg-transparent border-0 shadow-none text-[10px] font-semibold text-text-primary placeholder:text-text-muted/50 focus:outline-none focus-visible:ring-0"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => verseSelection.selectAllInChapter()}
                className="px-xs py-[2px] h-auto min-h-0 rounded text-[10px] font-bold border border-border-subtle text-text-primary hover:border-border-strong cursor-pointer"
              >
                Select all
              </Button>
            </div>
            <div
              ref={lookupRailsRef}
              data-testid="scripture-lookup-rails"
              data-chip-columns={pickerDensity.chipColumns}
              data-book-columns={pickerDensity.bookColumns}
              className="@container flex-1 flex overflow-hidden min-h-0 min-w-0"
            >
              {/* Books Grid (Left) */}
              <div
                data-testid="scripture-lookup-books"
                className="flex-1 min-w-0 overflow-y-auto border-r border-border-subtle/50 p-2xs"
              >
                <div
                  className="gap-[2px]"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${pickerDensity.bookColumns}, minmax(0, 1fr))`
                  }}
                >
                  {books.map((b) => {
                    const category = getBookCategory(b.bookNumber)
                    const isSelected = activeBook?.bookNumber === b.bookNumber
                    return (
                      <Button
                        key={b.bookNumber}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleBookClick(b)}
                        className={`${pickerDensity.bookLabelClass} leading-tight font-semibold px-[2px] py-[4px] h-auto min-h-0 rounded text-white text-center cursor-pointer transition-all border ${
                          pickerDensity.truncateBooks ? 'truncate' : 'whitespace-normal'
                        } ${
                          isSelected
                            ? 'border-white ring-1 ring-white/50 scale-[0.97]'
                            : 'border-transparent opacity-85 hover:opacity-100 hover:scale-[1.03]'
                        } ${category.color}`}
                        title={b.bookName}
                      >
                        {b.bookName}
                      </Button>
                    )
                  })}
                </div>
              </div>

              {/* Chapters Grid (Middle) */}
              <div
                data-testid="scripture-lookup-chapters"
                style={{ width: pickerDensity.railWidthPx }}
                className="shrink-0 border-r border-border-subtle/50 overflow-y-auto overflow-x-hidden bg-background-elevated/40 p-2xs content-start"
              >
                {activeBook ? (
                  <div
                    className="gap-[2px]"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${pickerDensity.chipColumns}, minmax(0, 1fr))`
                    }}
                  >
                    {Array.from({ length: chaptersCount }, (_, i) => i + 1).map((ch) => {
                      const isSelected = activeChapter === ch
                      return (
                        <Button
                          key={ch}
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleChapterClick(ch)}
                          className={`${pickerDensity.chipLabelClass} font-bold py-[3px] h-auto min-h-0 rounded text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-action-primary text-white'
                              : 'text-text-muted hover:text-text-primary hover:bg-background-secondary/35'
                          }`}
                        >
                          {ch}
                        </Button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="text-[10px] text-text-muted/40 text-center py-sm">Ch</div>
                )}
              </div>

              {/* Verses Grid (Right) */}
              <div
                {...verseSelection.verseGridScope}
                data-testid="scripture-lookup-verses"
                style={{ width: pickerDensity.railWidthPx }}
                className="shrink-0 overflow-y-auto overflow-x-hidden bg-background-elevated/40 p-2xs content-start focus:outline-none focus-visible:ring-1 focus-visible:ring-action-primary/50"
              >
                {activeBook && activeChapter ? (
                  <div
                    className="gap-[2px]"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${pickerDensity.chipColumns}, minmax(0, 1fr))`
                    }}
                  >
                    {Array.from({ length: versesCount }, (_, i) => i + 1).map((v) => {
                      const isSelected = verseSelection.isSelected(v)
                      const focused = verseSelection.isFocused(v)
                      return (
                        <Button
                          key={v}
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-pressed={isSelected}
                          onClick={(event) => verseSelection.onVerseClick(v, event)}
                          className={`${pickerDensity.chipLabelClass} font-medium py-[3px] h-auto min-h-0 rounded text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-action-accent text-white'
                              : 'text-text-muted hover:text-text-primary hover:bg-background-secondary/35'
                          } ${focused ? 'ring-1 ring-action-primary' : ''}`}
                        >
                          {v}
                        </Button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="text-[10px] text-text-muted/40 text-center py-sm">Vs</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Keyword Search */}
        {subTab === 'search' && (
          <div className="flex-1 overflow-hidden flex flex-col bg-background/20 border-b border-border-subtle/50">
            {/* Search Type Toggle */}
            <div className="px-sm pt-xs border-b border-border-subtle/30 flex gap-xs shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchMode('reference')}
                className={`pb-xs h-auto min-h-0 text-[10px] font-bold border-b-2 cursor-pointer transition-all rounded-none ${
                  searchMode === 'reference'
                    ? 'border-action-primary text-text-primary'
                    : 'border-transparent text-text-muted hover:text-text-primary'
                }`}
              >
                By Reference
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchMode('keyword')}
                className={`pb-xs h-auto min-h-0 text-[10px] font-bold border-b-2 cursor-pointer transition-all rounded-none ${
                  searchMode === 'keyword'
                    ? 'border-action-primary text-text-primary'
                    : 'border-transparent text-text-muted hover:text-text-primary'
                }`}
              >
                By Keyword
              </Button>
            </div>

            {searchMode === 'reference' ? (
              <div className="p-sm flex flex-col gap-xs shrink-0">
                <div className="relative flex items-center">
                  <MagnifyingGlass
                    size={12}
                    className="absolute left-xs text-text-muted pointer-events-none"
                  />
                  <Input
                    type="text"
                    value={composedRef}
                    onChange={handleRefSearchChange}
                    onFocus={handleRefInputFocus}
                    onBlur={handleRefInputBlur}
                    placeholder="John 3:16 or 1 Kings 11:2-4,7,12-18"
                    className="w-full h-auto bg-background border border-border-subtle rounded pl-xl pr-xs py-[4px] text-text-primary placeholder:text-text-muted/40 focus:outline-none"
                  />
                </div>
                <div className="text-[9px] text-text-muted italic px-xs">
                  Commas separate verse runs; semicolons separate chapters.
                </div>
              </div>
            ) : (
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
                    <Input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Enter keyword (e.g. grace, love)..."
                      className="w-full h-auto bg-background border border-border-subtle rounded pl-xl pr-xs py-[4px] text-text-primary placeholder:text-text-muted/40 focus:outline-none"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={!searchInput.trim()}
                    className="px-sm py-[4px] h-auto min-h-0 bg-action-primary text-white font-semibold rounded hover:bg-action-primary-hover disabled:opacity-40 cursor-pointer"
                  >
                    Search
                  </Button>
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
                        onContextMenu={(e) =>
                          handleContextMenu(e, {
                            bookNumber: v.bookNumber,
                            bookName: v.bookName,
                            chapter: v.chapter,
                            verseStart: v.verse,
                            verseEnd: v.verse
                          })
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
                      Type a word above to search.
                    </div>
                  )}
                </div>
              </div>
            )}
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
                  onContextMenu={(e) =>
                    handleContextMenu(e, {
                      bookNumber: f.bookNumber,
                      bookName: f.bookName,
                      chapter: f.chapter,
                      verseStart: f.verseStart,
                      verseEnd: f.verseEnd
                    })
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleFavorite(f.bookNumber, f.bookName, f.chapter, f.verseStart, f.verseEnd)
                    }}
                    className="p-[3px] h-auto min-h-0 rounded hover:bg-background/80 text-amber-400 cursor-pointer"
                  >
                    <Star size={11} weight="fill" />
                  </Button>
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (projectId && window.confirm('Clear search history?')) {
                      clearRecents(projectId)
                    }
                  }}
                  className="text-[9px] h-auto min-h-0 text-status-danger hover:underline cursor-pointer flex items-center gap-2xs"
                >
                  <Trash size={10} /> Clear History
                </Button>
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
                    onContextMenu={(e) =>
                      handleContextMenu(e, {
                        bookNumber: r.bookNumber,
                        bookName: r.bookName,
                        chapter: r.chapter,
                        verseStart: r.verseStart,
                        verseEnd: r.verseEnd
                      })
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
      </div>

      {contextMenu?.visible && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed w-44 rounded-md bg-background-elevated border border-border-subtle shadow-lg z-50 overflow-hidden py-2xs"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleContextAction('preview', contextMenu.item)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs h-auto min-h-0 text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent rounded-none justify-start"
          >
            <BookOpen size={11} weight="bold" />
            Preview Passage
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleContextAction('add', contextMenu.item)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs h-auto min-h-0 text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent rounded-none justify-start"
          >
            <Plus size={11} weight="bold" />
            Add to Agenda
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleContextAction('present', contextMenu.item)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs h-auto min-h-0 text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs rounded-none justify-start"
          >
            <Play size={11} weight="fill" />
            Present Live
          </Button>
        </div>
      )}
    </div>
  )
}
