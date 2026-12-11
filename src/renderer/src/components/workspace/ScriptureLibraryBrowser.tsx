import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  MagnifyingGlass,
  Star,
  Clock,
  Trash,
  Spinner,
  Plus,
  Play,
  SlidersHorizontal
} from '@phosphor-icons/react'
import {
  useBibleStore,
  useScriptureStore,
  usePresentationStore,
  useSettingsStore
} from '../../stores'
import { ScriptureBookInfo, ProjectSlide } from '../../../../shared/types'
import { useToast } from '../ui/Toast'
import { Badge, Banner, Button, Input, SegmentedControl } from '../ui'
import { buildScriptureSlidesFromCurrentSettings } from '../../hooks/useAlignedScriptureSlides'
import { usePresentLive } from '../../live/usePresentLive'
import {
  formatReference,
  favoriteSegmentsFromInfo,
  isChapterOnlyReference,
  segmentsFromLegacyRange,
  splitBookAndNumbers
} from '../../../../shared/scriptureReference'
import { useVerseSelection } from '../../hooks/useVerseSelection'
import { useTranslationSelection } from '../../hooks/useTranslationSelection'
import { TranslationPicker } from './TranslationPicker'
import { formatTranslationLabel } from '../../../../shared/translationSelection'
import { useElementWidth } from '../../hooks/useElementWidth'
import {
  BOOK_HANDLE_WIDTH_PX,
  BOOK_RAIL_DEFAULT_PX,
  BOOK_RAIL_MAX_PX,
  BOOK_RAIL_MIN_PX,
  MIN_NUMERIC_RAIL_PX,
  clampBookRailWidth,
  formatBookRailLabel,
  getAdaptiveChipColumns,
  getBookColumns,
  getBookLabelMode,
  getScripturePickerDensity
} from './scripturePickerDensity'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import type { RetrievalSensitivity } from '../../../../shared/retrieval/sensitivity'
import {
  resolveSearchTranslationIds,
  type SearchCorpusMode
} from '../../../../shared/retrieval/searchCorpus'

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
  const {
    installed,
    primaryTranslationId,
    primaryLabel: translationLabel,
    secondaryTranslationId
  } = useTranslationSelection()
  const {
    books,
    activeBook,
    chaptersCount,
    activeChapter,
    versesCount,
    searchResults,
    retrievalResults,
    retrievalPartialSemantic,
    retrievalSearchError,
    retrievalSemanticAvailable,
    retrievalSemanticCorpusId,
    retrievalPreparing,
    retrievalPrepareStatus,
    retrievalSensitivity,
    favorites,
    recents,
    loading,
    searchQuery,
    lastSearchBackend,
    fetchBooks,
    selectBook,
    selectChapter,
    applyScriptureSelection,
    ensureBookAndChapter,
    loadPreviewVerses,
    performSearch,
    performRetrievalSearch,
    setRetrievalSensitivity,
    refreshRetrievalAvailability,
    prepareSemanticSearch,
    fetchFavorites,
    toggleFavorite,
    loadRecentsForProject,
    clearRecents
  } = useScriptureStore()

  const { toast } = useToast()
  const { scriptureBrowseMode, searchCorpusMode, searchTranslationIds, updateSettings } =
    useSettingsStore()
  const { installedBibles } = useBibleStore()
  const { setTransientPreviewSlides, setActiveSlideId } = usePresentationStore()
  const { presentGeneratedSlides } = usePresentLive()
  const previewGenerationRef = useRef(0)
  const verseSelection = useVerseSelection({
    onEnterPreview: () => {
      if (!onPreviewScripture) return
      const { loadedVerses, selection } = useScriptureStore.getState()
      if (loadedVerses.length === 0) return
      const title = formatReference(selection.segments)
      const settings = useSettingsStore.getState()
      const bible = useBibleStore.getState()
      const translation = bible.installedBibles.find(
        (item) => item.id === settings.primaryTranslationId
      )
      const suffix = formatTranslationLabel(translation, settings.translationLabelFormat)
      const generation = ++previewGenerationRef.current
      void (async () => {
        const slides = (
          await buildScriptureSlidesFromCurrentSettings(loadedVerses, title || undefined)
        ).map((slide) =>
          slide.scripture
            ? {
                ...slide,
                scripture: { ...slide.scripture, triggerSource: 'manual_search' as const }
              }
            : slide
        )
        if (generation !== previewGenerationRef.current) return
        onPreviewScripture(`${title} (${suffix})`, slides)
      })()
    }
  })

  const [subTab, setSubTab] = useState<ScriptureSubTab>('lookup')
  const [searchOptionsOpen, setSearchOptionsOpen] = useState(false)
  const wordingCorpus = resolveSearchTranslationIds({
    mode: searchCorpusMode,
    displayTranslationId: primaryTranslationId,
    selectedIds: searchTranslationIds,
    installedIds: installedBibles.map((bible) => bible.id)
  }).join(', ')
  const lookupRailsRef = useRef<HTMLDivElement>(null)
  const lookupWidth = useElementWidth(lookupRailsRef, subTab)
  const pickerDensity = getScripturePickerDensity(lookupWidth)
  const [bookRailWidth, setBookRailWidth] = useState<number>(BOOK_RAIL_DEFAULT_PX)
  const effectiveBookWidth = clampBookRailWidth(bookRailWidth, lookupWidth)
  const maxBookWidth =
    lookupWidth > 0
      ? Math.max(
          BOOK_RAIL_MIN_PX,
          Math.min(BOOK_RAIL_MAX_PX, lookupWidth - BOOK_HANDLE_WIDTH_PX - MIN_NUMERIC_RAIL_PX * 2)
        )
      : BOOK_RAIL_MAX_PX
  const bookColumns = getBookColumns(effectiveBookWidth)
  const bookLabelMode = getBookLabelMode(effectiveBookWidth, bookColumns)
  const numericChipColumns =
    lookupWidth > 0
      ? getAdaptiveChipColumns(
          Math.floor((lookupWidth - effectiveBookWidth - BOOK_HANDLE_WIDTH_PX) / 2)
        )
      : (Math.min(3, pickerDensity.chipColumns) as 1 | 2 | 3)

  const dragCleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.()
      dragCleanupRef.current = null
    }
  }, [])

  const handleBookResizePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    dragCleanupRef.current?.()
    const startX = e.clientX
    const startWidth = effectiveBookWidth
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // Synthetic pointer events in jsdom may not support setPointerCapture
    }
    const onMove = (ev: PointerEvent): void => {
      setBookRailWidth(clampBookRailWidth(startWidth + (ev.clientX - startX), lookupWidth))
    }
    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      dragCleanupRef.current = null
    }
    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
  }

  const handleBookResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = e.shiftKey ? 16 : 8
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setBookRailWidth(clampBookRailWidth(effectiveBookWidth - step, lookupWidth))
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      setBookRailWidth(clampBookRailWidth(effectiveBookWidth + step, lookupWidth))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setBookRailWidth(BOOK_RAIL_MIN_PX)
    } else if (e.key === 'End') {
      e.preventDefault()
      setBookRailWidth(maxBookWidth)
    }
  }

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
      endChapter?: number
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
      endChapter?: number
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

  const handleContextAction = async (
    action: 'add' | 'present' | 'preview',
    item: {
      bookNumber: number
      bookName: string
      chapter: number
      verseStart: number
      verseEnd: number
      endChapter?: number
    }
  ): Promise<void> => {
    if (!primaryTranslationId) return
    await loadPassage(
      item.bookNumber,
      item.bookName,
      item.chapter,
      item.verseStart,
      item.verseEnd,
      item.endChapter
    )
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
    const generation = ++previewGenerationRef.current
    const slides = (await buildScriptureSlidesFromCurrentSettings(verses, title)).map((slide) =>
      slide.scripture
        ? {
            ...slide,
            scripture: { ...slide.scripture, triggerSource: 'manual_search' as const }
          }
        : slide
    )
    if (generation !== previewGenerationRef.current) return

    if (action === 'add') {
      onAddScriptureToFlow?.(`${title} (${translationLabel})`, slides)
      return
    }

    if (onPreviewScripture) {
      onPreviewScripture(`${title} (${translationLabel})`, slides)
    } else {
      setTransientPreviewSlides(slides)
      setActiveSlideId(slides[0].id)
    }
    presentGeneratedSlides(slides)
    toast(`Presenting ${title} live`, 'success')
  }
  const [searchMode, setSearchMode] = useState<'reference' | 'keyword'>('reference')
  const [searchInput, setSearchInput] = useState('')
  const [highlightedResult, setHighlightedResult] = useState(0)
  const [refSearchValue, setRefSearchValue] = useState('')
  const [refInputFocused, setRefInputFocused] = useState(false)
  const lastInputLength = React.useRef(0)
  const composedRef = refInputFocused ? refSearchValue : verseSelection.formattedReference

  const resultListHandlers = React.useMemo(
    () => ({
      ArrowDown: () => {
        const state = useScriptureStore.getState()
        const count = Math.max(state.retrievalResults.length, state.searchResults.length)
        setHighlightedResult((index) => Math.min(index + 1, Math.max(count - 1, 0)))
        return true
      },
      ArrowUp: () => {
        setHighlightedResult((index) => Math.max(index - 1, 0))
        return true
      },
      ArrowLeft: () => true,
      ArrowRight: () => true
    }),
    []
  )
  const resultListScope = useKeyboardScope('result-list', resultListHandlers)

  useEffect(() => {
    if (subTab === 'search' && searchMode === 'keyword') {
      void refreshRetrievalAvailability()
    }
  }, [subTab, searchMode, refreshRetrievalAvailability])

  useEffect(() => {
    if (!retrievalPreparing || !window.api?.retrieval?.onModelInstallProgress) return
    const unsubscribe = window.api.retrieval.onModelInstallProgress((event) => {
      const pct = Math.round(event.progress * 100)
      const label =
        event.phase === 'downloading'
          ? `Downloading model… ${pct}%`
          : event.phase === 'verifying'
            ? `Verifying model… ${pct}%`
            : event.phase === 'active'
              ? 'Semantic search ready'
              : 'Preparing semantic search…'
      useScriptureStore.setState({ retrievalPrepareStatus: label })
    })
    return unsubscribe
  }, [retrievalPreparing])

  const handleRefInputFocus = (): void => {
    setRefSearchValue(verseSelection.formattedReference)
    setRefInputFocused(true)
  }

  const handleRefInputBlur = (): void => {
    void applyTypedReference(refSearchValue || verseSelection.formattedReference)
    setRefInputFocused(false)
  }

  useEffect(() => {
    if (primaryTranslationId && activeBook && activeChapter) {
      void loadPreviewVerses(primaryTranslationId)
    }
  }, [primaryTranslationId, activeBook, activeChapter, loadPreviewVerses])

  // Sync books when translation changes
  useEffect(() => {
    if (primaryTranslationId) {
      fetchBooks(primaryTranslationId)
    }
  }, [primaryTranslationId, fetchBooks])

  // Initial favorites & recents load
  useEffect(() => {
    fetchFavorites()
    if (projectId) {
      loadRecentsForProject(projectId)
    }
  }, [projectId, fetchFavorites, loadRecentsForProject])

  const openScriptureSegments = async (
    segments: ReturnType<typeof favoriteSegmentsFromInfo>
  ): Promise<void> => {
    if (!primaryTranslationId || segments.length === 0) return
    await applyScriptureSelection({
      translationId: primaryTranslationId,
      secondaryTranslationId,
      segments
    })
    setRefInputFocused(false)
    setSubTab('lookup')
  }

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
    if (primaryTranslationId) {
      await selectBook(primaryTranslationId, book)
    }
  }

  const handleChapterClick = async (chapter: number): Promise<void> => {
    if (primaryTranslationId) {
      // Continuous browse keeps the passage and scrolls; chapter mode resets like VRS-105.
      await selectChapter(primaryTranslationId, chapter, {
        preserveSelection: scriptureBrowseMode === 'continuous'
      })
    }
  }

  // Handle semantic retrieval search submit
  const handleSearchSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (primaryTranslationId && searchInput.trim()) {
      setHighlightedResult(0)
      void performRetrievalSearch(primaryTranslationId, searchInput)
    }
  }

  const handleLikeFallback = (): void => {
    if (primaryTranslationId && searchInput.trim()) {
      setHighlightedResult(0)
      void performSearch(primaryTranslationId, searchInput)
    }
  }

  const sensitivityOptions: Array<{ id: RetrievalSensitivity; label: string }> = [
    { id: 'low', label: 'Low' },
    { id: 'normal', label: 'Normal' },
    { id: 'high', label: 'High' }
  ]

  const corpusOptions: Array<{ id: SearchCorpusMode; label: string }> = [
    { id: 'automatic', label: 'Automatic' },
    { id: 'current', label: 'Current only' },
    { id: 'selected', label: 'Selected' }
  ]

  // Load full passage (from favorites / recents / search results clicks)
  const loadPassage = async (
    bookNumber: number,
    bookName: string,
    chapter: number,
    start: number,
    end: number,
    endChapter?: number
  ): Promise<void> => {
    if (!primaryTranslationId) return
    const book = books.find((b) => b.bookNumber === bookNumber) || {
      bookNumber,
      bookName,
      bookAbbreviation: bookName.substring(0, 3)
    }
    await selectBook(primaryTranslationId, book)
    const spanEndChapter = endChapter && endChapter > chapter ? endChapter : chapter
    let segments = segmentsFromLegacyRange(bookNumber, bookName, chapter, start, end)
    if (spanEndChapter !== chapter) {
      const countRes = await window.api.bible.getVersesCount(
        primaryTranslationId,
        bookNumber,
        chapter
      )
      const lastInStart = countRes.success && countRes.data ? countRes.data : start
      segments = [
        { bookNumber, bookName, chapter, start, end: lastInStart },
        { bookNumber, bookName, chapter: spanEndChapter, start: 1, end }
      ]
    }
    await applyScriptureSelection({
      translationId: primaryTranslationId,
      secondaryTranslationId,
      segments
    })
    setRefInputFocused(false)
    setSubTab('lookup')
  }

  const applyTypedReference = async (raw: string): Promise<void> => {
    if (!primaryTranslationId) return
    const trimmed = raw.trim()
    if (!trimmed) return

    const res = await window.api.bible.parseReference(trimmed, null, 'typed')
    if (res.success && res.data?.ok) {
      const segments = res.data.value.segments
      if (isChapterOnlyReference(trimmed)) {
        const first = segments[0]
        const book = books.find((entry) => entry.bookNumber === first.bookNumber) || {
          bookNumber: first.bookNumber,
          bookName: first.bookName,
          bookAbbreviation: first.bookName.substring(0, 3)
        }
        await ensureBookAndChapter(primaryTranslationId, book, first.chapter)
        return
      }
      await applyScriptureSelection({
        translationId: primaryTranslationId,
        secondaryTranslationId,
        segments
      })
      return
    }

    const { bookPart, numbersPart } = splitBookAndNumbers(trimmed)
    if (!numbersPart && bookPart) {
      const probe = await window.api.bible.parseReference(`${bookPart} 1`, null, 'typed')
      if (probe.success && probe.data?.ok) {
        const first = probe.data.value.segments[0]
        const book = books.find((entry) => entry.bookNumber === first.bookNumber) || {
          bookNumber: first.bookNumber,
          bookName: first.bookName,
          bookAbbreviation: first.bookName.substring(0, 3)
        }
        await selectBook(primaryTranslationId, book)
      }
    }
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

  if (installed.length === 0) {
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
      <div className="px-xs py-[4px] border-b border-border-subtle bg-background-secondary/35 shrink-0">
        <TranslationPicker />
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
            className={`flex-1 py-[4px] h-auto min-h-0 flex items-center justify-center gap-2xs font-semibold text-[10px] border-b-2 cursor-pointer transition-all rounded-none ${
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
              data-chip-columns={numericChipColumns}
              data-book-columns={bookColumns}
              data-book-label-mode={bookLabelMode}
              className="@container flex-1 flex overflow-hidden min-h-0 min-w-0"
            >
              {/* Books Grid (Left, Resizable) */}
              <div
                data-testid="scripture-lookup-books"
                style={{ width: effectiveBookWidth }}
                className="shrink-0 overflow-y-auto overflow-x-hidden p-2xs"
              >
                <div
                  className="gap-[2px]"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${bookColumns}, minmax(0, 1fr))`
                  }}
                >
                  {books.map((b) => {
                    const category = getBookCategory(b.bookNumber)
                    const isSelected = activeBook?.bookNumber === b.bookNumber
                    const displayLabel = formatBookRailLabel(b, bookLabelMode)
                    return (
                      <Button
                        key={b.bookNumber}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleBookClick(b)}
                        aria-label={b.bookName}
                        className={`${pickerDensity.bookLabelClass} min-w-0 w-full truncate leading-tight font-semibold px-[2px] py-[4px] h-auto min-h-0 rounded text-white text-center cursor-pointer transition-all border ${
                          isSelected
                            ? 'border-white ring-1 ring-white/50 scale-[0.97]'
                            : 'border-transparent opacity-85 hover:opacity-100 hover:scale-[1.03]'
                        } ${category.color}`}
                        title={b.bookName}
                      >
                        {displayLabel}
                      </Button>
                    )
                  })}
                </div>
              </div>

              {/* Resizable divider between Books and Chapters */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Bible books column"
                aria-valuemin={BOOK_RAIL_MIN_PX}
                aria-valuemax={maxBookWidth}
                aria-valuenow={effectiveBookWidth}
                tabIndex={0}
                data-testid="scripture-books-resize-handle"
                onPointerDown={handleBookResizePointerDown}
                onKeyDown={handleBookResizeKeyDown}
                style={{ width: BOOK_HANDLE_WIDTH_PX }}
                className="shrink-0 cursor-col-resize bg-border-subtle/50 hover:bg-action-primary/60 focus-visible:bg-action-primary focus-visible:outline-none transition-colors"
              />

              {/* Chapters Grid (Middle) */}
              <div
                data-testid="scripture-lookup-chapters"
                className="flex-1 min-w-0 border-r border-border-subtle/50 overflow-y-auto overflow-x-hidden bg-background-elevated/40 p-2xs content-start"
              >
                {activeBook ? (
                  <div
                    className="gap-[2px]"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${numericChipColumns}, minmax(0, 1fr))`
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
                          className={`${pickerDensity.chipLabelClass} min-w-0 font-bold py-[3px] h-auto min-h-0 rounded text-center transition-all cursor-pointer ${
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
                className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden bg-background-elevated/40 p-2xs content-start focus:outline-none focus-visible:ring-1 focus-visible:ring-action-primary/50"
              >
                {activeBook && activeChapter ? (
                  <div
                    className="gap-[2px]"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${numericChipColumns}, minmax(0, 1fr))`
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
                          className={`${pickerDensity.chipLabelClass} min-w-0 font-medium py-[3px] h-auto min-h-0 rounded text-center transition-all cursor-pointer ${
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
                Semantic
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
                  className="p-sm border-b border-border-subtle/50 flex flex-col gap-2xs shrink-0"
                >
                  <div className="flex gap-2xs">
                    <div className="relative flex-1 flex items-center">
                      <MagnifyingGlass
                        size={12}
                        className="absolute left-xs text-text-muted pointer-events-none"
                      />
                      <Input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Ask or quote (e.g. God so loved the world)..."
                        className="w-full h-auto bg-background border border-border-subtle rounded pl-xl pr-xs py-[4px] text-text-primary placeholder:text-text-muted focus:outline-none"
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
                  </div>
                  <div className="flex items-center justify-between gap-2xs flex-wrap">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      aria-expanded={searchOptionsOpen}
                      aria-controls="semantic-search-options-panel"
                      data-testid="semantic-search-options-toggle"
                      onClick={() => setSearchOptionsOpen((open) => !open)}
                      className="h-6 px-xs text-2xs font-semibold text-text-secondary hover:text-text-primary gap-1"
                    >
                      <SlidersHorizontal size={12} weight="bold" aria-hidden="true" />
                      <span>Search options</span>
                    </Button>
                    {!searchOptionsOpen &&
                    (retrievalSensitivity !== 'normal' || searchCorpusMode !== 'automatic') ? (
                      <Badge
                        variant="info"
                        data-testid="semantic-search-options-summary"
                        className="text-2xs"
                      >
                        {[
                          retrievalSensitivity !== 'normal'
                            ? sensitivityOptions.find((o) => o.id === retrievalSensitivity)?.label
                            : null,
                          searchCorpusMode !== 'automatic'
                            ? corpusOptions.find((o) => o.id === searchCorpusMode)?.label
                            : null
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Badge>
                    ) : null}
                  </div>
                  {searchOptionsOpen ? (
                    <div
                      id="semantic-search-options-panel"
                      className="flex flex-col gap-2xs rounded-md border border-border-subtle bg-background-secondary/40 p-xs"
                    >
                      <div className="flex items-center justify-between gap-xs flex-wrap">
                        <span className="text-2xs font-semibold text-text-secondary">
                          Search sensitivity
                        </span>
                        <SegmentedControl
                          aria-label="Search sensitivity"
                          size="xs"
                          value={retrievalSensitivity}
                          onChange={(value) =>
                            setRetrievalSensitivity(value as 'low' | 'normal' | 'high')
                          }
                          items={sensitivityOptions.map((option) => ({
                            id: option.id,
                            label: option.label
                          }))}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-xs flex-wrap">
                        <span className="text-2xs font-semibold text-text-secondary">
                          Search in
                        </span>
                        <SegmentedControl
                          aria-label="Search in"
                          size="xs"
                          value={searchCorpusMode}
                          onChange={(value) => {
                            void updateSettings({
                              searchCorpusMode: value as 'automatic' | 'current' | 'selected'
                            })
                          }}
                          items={corpusOptions.map((option) => ({
                            id: option.id,
                            label: option.label,
                            'data-testid': `search-corpus-${option.id}`
                          }))}
                        />
                      </div>
                      <p
                        className="text-2xs text-text-secondary"
                        data-testid="scripture-search-corpus-hint"
                      >
                        Search wording in {wordingCorpus || 'available Bibles'}.{' '}
                        {retrievalSemanticAvailable && retrievalSemanticCorpusId
                          ? `Match meaning using ${retrievalSemanticCorpusId}. `
                          : 'Meaning search is unavailable. '}
                        Show passages in {translationLabel || primaryTranslationId}. Sensitivity
                        changes how many candidates are searched and shown.
                      </p>
                      {searchCorpusMode === 'selected' && (
                        <div className="flex flex-wrap gap-2xs">
                          {installedBibles.map((bible) => {
                            const selected = searchTranslationIds.includes(bible.id)
                            return (
                              <Button
                                key={bible.id}
                                type="button"
                                variant={selected ? 'primary' : 'secondary'}
                                size="xs"
                                onClick={() => {
                                  const next = selected
                                    ? searchTranslationIds.filter((id) => id !== bible.id)
                                    : [...searchTranslationIds, bible.id]
                                  void updateSettings({ searchTranslationIds: next })
                                }}
                              >
                                {bible.id}
                              </Button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}
                  {(retrievalSemanticAvailable === false ||
                    retrievalPartialSemantic ||
                    retrievalSearchError ||
                    retrievalPreparing) && (
                    <Banner
                      variant="warning"
                      data-testid="semantic-search-status-banner"
                      action={
                        <>
                          {retrievalSemanticAvailable === false && !retrievalPreparing ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => {
                                void prepareSemanticSearch()
                              }}
                              data-testid="prepare-semantic-search"
                            >
                              Prepare semantic search
                            </Button>
                          ) : null}
                          {!retrievalPreparing && retrievalSearchError ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={handleLikeFallback}
                              disabled={!searchInput.trim()}
                            >
                              Try substring fallback
                            </Button>
                          ) : null}
                        </>
                      }
                    >
                      {retrievalPreparing
                        ? (retrievalPrepareStatus ?? 'Preparing semantic search…')
                        : retrievalSearchError
                          ? retrievalSearchError
                          : retrievalSemanticAvailable === false
                            ? 'Semantic model or index is not ready. Results use lexical matching only.'
                            : 'Semantic ranking timed out or is unavailable. Showing lexical/reference matches.'}
                    </Banner>
                  )}
                </form>

                <div
                  {...resultListScope}
                  className="flex-1 overflow-y-auto p-xs flex flex-col gap-[3px] outline-none"
                >
                  {loading ? (
                    <div className="flex flex-col items-center justify-center py-xl text-text-muted gap-2xs">
                      <Spinner size={16} className="animate-spin text-action-primary" />
                      <span className="text-[10px]">Searching scripture...</span>
                    </div>
                  ) : searchMode === 'keyword' &&
                    lastSearchBackend === 'like' &&
                    searchResults.length > 0 ? (
                    searchResults.map((v, index) => (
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
                        className={`p-xs rounded border cursor-pointer transition-colors ${
                          index === highlightedResult
                            ? 'bg-action-accent/15 border-action-primary/50'
                            : 'bg-background/40 hover:bg-background-secondary border-border-subtle/30'
                        }`}
                      >
                        <div className="flex justify-between font-bold text-[10px] text-action-primary mb-[2px]">
                          <span>
                            {v.bookName} {v.chapter}:{v.verse}
                          </span>
                          <span className="text-2xs text-text-secondary font-normal">
                            substring
                          </span>
                        </div>
                        <p className="text-[10px] text-text-primary line-clamp-2 leading-snug">
                          {v.text}
                        </p>
                        {v.secondarySnippet ? (
                          <p className="text-[9px] text-text-secondary line-clamp-2 leading-snug mt-[2px] italic">
                            {v.secondarySnippet}
                          </p>
                        ) : null}
                      </div>
                    ))
                  ) : retrievalResults.length > 0 ? (
                    retrievalResults.map((row, index) => (
                      <div
                        key={`${row.canonicalVerseId}-${row.spanEndVerseId}`}
                        onClick={() =>
                          loadPassage(
                            row.bookNumber,
                            row.bookName,
                            row.chapter,
                            row.verseStart,
                            row.verseEnd,
                            row.endChapter
                          )
                        }
                        onContextMenu={(e) =>
                          handleContextMenu(e, {
                            bookNumber: row.bookNumber,
                            bookName: row.bookName,
                            chapter: row.chapter,
                            verseStart: row.verseStart,
                            verseEnd: row.verseEnd,
                            endChapter: row.endChapter
                          })
                        }
                        className={`p-xs rounded border cursor-pointer transition-colors ${
                          index === highlightedResult
                            ? 'bg-action-accent/15 border-action-primary/50'
                            : 'bg-background/40 hover:bg-background-secondary border-border-subtle/30'
                        }`}
                      >
                        <div className="flex justify-between font-bold text-[10px] text-action-primary mb-[2px]">
                          <span>
                            {row.bookName}{' '}
                            {row.endChapter && row.endChapter !== row.chapter
                              ? `${row.chapter}:${row.verseStart}–${row.endChapter}:${row.verseEnd}`
                              : `${row.chapter}:${
                                  row.verseStart === row.verseEnd
                                    ? row.verseStart
                                    : `${row.verseStart}–${row.verseEnd}`
                                }`}
                          </span>
                          <span className="text-2xs text-text-secondary font-normal">
                            {row.sources.join(' · ')}
                          </span>
                        </div>
                        <p className="text-[10px] text-text-primary line-clamp-2 leading-snug">
                          {row.text}
                        </p>
                      </div>
                    ))
                  ) : searchQuery ? (
                    <div className="text-center py-lg text-xs text-text-secondary flex flex-col gap-2xs items-center">
                      <span>No matches found for &quot;{searchQuery}&quot;</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleLikeFallback}
                        className="text-xs text-action-primary underline h-auto min-h-0"
                      >
                        Try substring fallback
                      </Button>
                    </div>
                  ) : (
                    <div className="text-center py-lg text-xs text-text-secondary">
                      Search by meaning or phrase — no microphone required.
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
                  onClick={() => void openScriptureSegments(favoriteSegmentsFromInfo(f))}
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
                      {formatReference(favoriteSegmentsFromInfo(f))}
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
                    onClick={() => void openScriptureSegments(favoriteSegmentsFromInfo(r))}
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
