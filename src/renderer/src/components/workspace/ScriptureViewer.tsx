import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { Plus, Star, BookOpen } from '@phosphor-icons/react'
import {
  useScriptureStore,
  useBibleStore,
  usePresentationStore,
  useSettingsStore
} from '../../stores'
import { useToast } from '../ui/Toast'
import { Button } from '../ui'
import {
  buildScriptureSlides,
  continuousScriptureSlideId,
  perVerseScriptureSlideId,
  selectionHasGaps,
  verseBoundsFromList,
  verseRunKey
} from '../../utils/scriptureSlides'
import { boundingRange, formatReference } from '../../../../shared/scriptureReference'
import { useVerseSelection } from '../../hooks/useVerseSelection'
import { useScriptureBrowse } from '../../hooks/useScriptureBrowse'
import { useElementWidth } from '../../hooks/useElementWidth'
import { splitIntoViewerColumns } from '../../utils/scriptureViewerLayout'
import { VirtualList, type RowComponentProps } from '../ui/VirtualList'
import type { ScriptureBrowseRow } from '../../utils/scriptureBrowseRows'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../../shared/types'

interface ScriptureViewerProps {
  onPreviewScripture?: (title: string, slides: ProjectSlide[]) => void
  onAddScriptureToFlow?: (title: string, slides: ProjectSlide[]) => void
  projectId?: string
}

type BrowseListRowProps = {
  rows: ScriptureBrowseRow[]
  bookName: string
  renderVerse: (verse: ScriptureVerseInfo) => React.ReactElement
}

function ScriptureBrowseListRow({
  index,
  style,
  rows,
  bookName,
  renderVerse
}: RowComponentProps<BrowseListRowProps>): React.ReactElement | null {
  const row = rows[index]
  if (!row) return null
  if (row.type === 'header') {
    return (
      <div
        style={style}
        data-testid="scripture-browse-header"
        data-chapter={row.chapter}
        className="flex items-center px-md text-[10px] font-bold uppercase tracking-wider text-text-secondary bg-background-elevated border-b border-border-subtle"
      >
        {bookName} {row.chapter}
      </div>
    )
  }
  return (
    <div style={style} className="px-md py-[2px] box-border">
      {renderVerse(row.verse)}
    </div>
  )
}

export const ScriptureViewer: React.FC<ScriptureViewerProps> = ({
  onPreviewScripture,
  onAddScriptureToFlow,
  projectId
}) => {
  const { toast } = useToast()
  const { activeTranslationId, installedBibles, setActiveTranslationId } = useBibleStore()
  const { bibleVersionDisplay, scriptureVerseLayout } = useSettingsStore()
  const verseGridRef = useRef<HTMLDivElement>(null)
  const hasPassage = useScriptureStore((s) => Boolean(s.activeBook && s.activeChapter))
  const listWidth = useElementWidth(verseGridRef, hasPassage)
  const browse = useScriptureBrowse(listWidth)
  const {
    activeBook,
    activeChapter,
    selection,
    chapterVerses,
    loadedVerses,
    favorites,
    toggleFavorite,
    loading,
    addRecentScripture,
    loadPreviewVerses
  } = useScriptureStore()

  const { activeSlideId, setActiveSlideId, setTransientPreviewSlides } = usePresentationStore()

  const activeTranslation = useMemo(() => {
    return installedBibles.find((bible) => bible.id === activeTranslationId)
  }, [installedBibles, activeTranslationId])

  const versionSuffix = useMemo(() => {
    if (!activeTranslationId) return ''
    if (bibleVersionDisplay === 'name' && activeTranslation) {
      return activeTranslation.name
    }
    return activeTranslationId
  }, [activeTranslationId, bibleVersionDisplay, activeTranslation])

  const onEnterPreview = useCallback((): void => {
    if (!onPreviewScripture) return
    const { selection: current, loadedVerses: verses } = useScriptureStore.getState()
    if (verses.length === 0 || !activeTranslationId) return
    const title = formatReference(current.segments)
    const bounds = verseBoundsFromList(verses)
    onPreviewScripture(
      `${title} (${versionSuffix})`,
      buildScriptureSlides(verses, {
        layout: scriptureVerseLayout,
        versionSuffix,
        rangeStart: bounds.rangeStart,
        rangeEnd: bounds.rangeEnd,
        referenceLabel: title || undefined
      })
    )
  }, [activeTranslationId, onPreviewScripture, scriptureVerseLayout, versionSuffix])

  const verseSelection = useVerseSelection({
    onEnterPreview,
    columnCount: browse.effectiveColumns,
    browseSequence: browse.browseSequence,
    onFocusMoved: browse.isContinuous ? browse.scrollToVerse : undefined
  })

  useEffect(() => {
    if (activeTranslationId && activeBook && activeChapter) {
      void loadPreviewVerses(activeTranslationId)
    }
  }, [activeTranslationId, activeBook, activeChapter, loadPreviewVerses])

  useEffect(() => {
    if (browse.isContinuous) return
    verseGridRef.current?.scrollTo(0, 0)
  }, [activeChapter, browse.isContinuous])

  const referenceTitle = verseSelection.formattedReference

  const currentSlides = useMemo(() => {
    if (loadedVerses.length === 0 || !activeTranslationId) return []
    const bounds = verseBoundsFromList(loadedVerses)
    return buildScriptureSlides(loadedVerses, {
      layout: scriptureVerseLayout,
      versionSuffix,
      rangeStart: bounds.rangeStart,
      rangeEnd: bounds.rangeEnd,
      referenceLabel: referenceTitle || undefined
    })
  }, [loadedVerses, activeTranslationId, scriptureVerseLayout, versionSuffix, referenceTitle])

  useEffect(() => {
    if (currentSlides.length === 0) {
      if (onPreviewScripture) onPreviewScripture('', [])
      else setTransientPreviewSlides([])
      return
    }
    if (!activeTranslationId) return
    if (onPreviewScripture) {
      onPreviewScripture(`${referenceTitle} (${versionSuffix})`, currentSlides)
    } else {
      setTransientPreviewSlides(currentSlides)
      const currentActiveId = usePresentationStore.getState().activeSlideId
      const isAlreadyPreviewed = currentSlides.some((slide) => slide.id === currentActiveId)
      if (!isAlreadyPreviewed) {
        setActiveSlideId(currentSlides[0].id)
      }
    }

    if (projectId && activeBook) {
      const bounds = boundingRange(selection.segments)
      if (bounds) {
        const snapshot = useScriptureStore.getState()
        const chapterVerseCount =
          snapshot.bookVerses.filter(
            (verse) => verse.bookNumber === bounds.bookNumber && verse.chapter === bounds.chapter
          ).length || (bounds.chapter === snapshot.activeChapter ? snapshot.versesCount : 0)
        addRecentScripture(
          projectId,
          bounds.bookNumber,
          bounds.bookName,
          bounds.chapter,
          bounds.verseStart ?? 1,
          bounds.verseEnd ?? bounds.verseStart ?? chapterVerseCount ?? 1
        )
      }
    }
  }, [
    currentSlides,
    activeTranslationId,
    setTransientPreviewSlides,
    setActiveSlideId,
    onPreviewScripture,
    referenceTitle,
    versionSuffix,
    projectId,
    activeBook,
    selection.segments,
    addRecentScripture
  ])

  const columns = useMemo(
    () => splitIntoViewerColumns(chapterVerses, browse.effectiveColumns),
    [chapterVerses, browse.effectiveColumns]
  )

  const favoriteBounds = boundingRange(selection.segments)
  const isFavorited = useMemo(() => {
    if (!favoriteBounds) return false
    return favorites.some(
      (fav) =>
        fav.bookNumber === favoriteBounds.bookNumber &&
        fav.chapter === favoriteBounds.chapter &&
        fav.verseStart === (favoriteBounds.verseStart ?? 1) &&
        fav.verseEnd === (favoriteBounds.verseEnd ?? favoriteBounds.verseStart ?? 1)
    )
  }, [favoriteBounds, favorites])

  const handleFavoriteClick = (): void => {
    if (!favoriteBounds) {
      toast('Please select a verse range to save it as a favorite', 'warning')
      return
    }
    void toggleFavorite(
      favoriteBounds.bookNumber,
      favoriteBounds.bookName,
      favoriteBounds.chapter,
      favoriteBounds.verseStart ?? 1,
      favoriteBounds.verseEnd ?? favoriteBounds.verseStart ?? 1
    )
  }

  const isVerseActive = (v: (typeof chapterVerses)[0]): boolean => {
    if (!activeSlideId) return false
    if (scriptureVerseLayout === 'continuous') {
      return (
        verseSelection.isSelected(v.verse, v.chapter) &&
        activeSlideId.includes('-continuous') &&
        activeSlideId.includes(`-${v.bookNumber}-${v.chapter}-`)
      )
    }
    return activeSlideId === perVerseScriptureSlideId(v)
  }

  const handleVerseClick = (v: (typeof chapterVerses)[0], event: React.MouseEvent): void => {
    verseSelection.onVerseClick(v.verse, event, v.chapter)
    verseGridRef.current?.focus()
    const selected = useScriptureStore.getState().loadedVerses
    if (selected.length === 0) return
    if (scriptureVerseLayout === 'continuous') {
      const bounds = verseBoundsFromList(selected)
      setActiveSlideId(
        continuousScriptureSlideId({
          translationId: v.translationId,
          bookNumber: v.bookNumber,
          chapter: v.chapter,
          rangeStart: bounds.rangeStart,
          rangeEnd: bounds.rangeEnd,
          verseKey: selectionHasGaps(selected) ? verseRunKey(selected) : undefined
        })
      )
      return
    }
    setActiveSlideId(perVerseScriptureSlideId(v))
  }

  const triggerAddToFlow = (): void => {
    if (currentSlides.length === 0 || !onAddScriptureToFlow) return
    onAddScriptureToFlow(`${referenceTitle} (${versionSuffix})`, currentSlides)
  }

  if (loading && chapterVerses.length === 0 && !browse.isContinuous) {
    return (
      <div
        data-testid="scripture-viewer"
        data-viewer-columns={browse.effectiveColumns}
        data-browse-mode={browse.isContinuous ? 'continuous' : 'chapter'}
        className="flex h-full items-center justify-center bg-background text-text-muted select-none flex-col gap-sm"
      >
        <div className="animate-spin rounded-full h-6 w-6 border-2 border-action-primary border-t-transparent" />
        <span className="text-xs">Loading Scripture passages...</span>
      </div>
    )
  }

  if (!activeBook || !activeChapter) {
    return (
      <div
        data-testid="scripture-viewer"
        data-viewer-columns={browse.effectiveColumns}
        data-browse-mode={browse.isContinuous ? 'continuous' : 'chapter'}
        className="flex h-full flex-col items-center justify-center bg-background text-text-muted select-none p-lg text-center gap-xs"
      >
        <BookOpen size={32} className="text-text-muted/40 mb-xs" />
        <span className="text-xs font-semibold text-text-primary">No Scripture Selected</span>
        <span className="text-[10px] text-text-muted max-w-[280px]">
          Select a book, chapter, and optional verse range in the lookup panel to load it here.
        </span>
      </div>
    )
  }

  const renderVerse = (v: ScriptureVerseInfo): React.ReactElement => {
    const isActive = isVerseActive(v)
    const isRangeSelected = verseSelection.isSelected(v.verse, v.chapter)
    const focused = verseSelection.isFocused(v.verse, v.chapter)
    return (
      <div
        key={v.id}
        role="button"
        tabIndex={-1}
        aria-pressed={isRangeSelected}
        onClick={(e) => handleVerseClick(v, e)}
        className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
          isActive
            ? 'bg-action-primary/20 border-action-primary text-text-primary font-semibold shadow-xs'
            : isRangeSelected
              ? 'bg-action-primary/10 border-action-primary/30 text-text-primary/95 font-medium'
              : 'bg-transparent border-transparent hover:bg-background-secondary/40 text-text-primary/95'
        } ${focused ? 'ring-1 ring-action-primary' : ''}`}
      >
        <span className="font-bold text-action-primary mr-sm select-none text-[10px]">
          {v.verse}
        </span>
        {v.text}
      </div>
    )
  }

  return (
    <div
      data-testid="scripture-viewer"
      data-viewer-columns={browse.effectiveColumns}
      data-browse-mode={browse.isContinuous ? 'continuous' : 'chapter'}
      className="@container flex flex-col h-full bg-background-elevated select-none overflow-hidden border-l border-border-subtle"
    >
      <div className="px-md py-xs border-b border-border-subtle bg-background flex justify-between items-center shrink-0 gap-sm">
        <div className="flex items-center gap-xs min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary truncate">
            Scripture Viewer: {referenceTitle || `${activeBook.bookName} ${activeChapter}`}{' '}
            <span className="text-text-muted font-normal uppercase">({versionSuffix})</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleFavoriteClick}
            className={`p-[3px] h-auto min-h-0 rounded-md hover:bg-background-secondary transition-colors border-0 cursor-pointer ${
              isFavorited ? 'text-amber-400' : 'text-text-muted/30 hover:text-text-muted'
            }`}
            title={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star size={12} weight={isFavorited ? 'fill' : 'bold'} />
          </Button>

          {installedBibles.length > 1 && (
            <div className="flex items-center gap-[2px] ml-sm border-l border-border-subtle pl-sm">
              {installedBibles.map((bible) => {
                const isActive = bible.id === activeTranslationId
                return (
                  <Button
                    key={bible.id}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTranslationId(bible.id)}
                    className={`px-[5px] py-[2px] h-auto min-h-0 rounded text-[9px] font-bold uppercase transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-action-primary/15 border-action-primary text-action-primary shadow-xs'
                        : 'bg-background border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong'
                    }`}
                    title={`Switch to ${bible.name}`}
                  >
                    {bible.id}
                  </Button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-xs shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => verseSelection.selectAllInChapter()}
            className="px-sm py-xs h-auto min-h-0 bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded text-[10px] font-bold transition-all cursor-pointer"
          >
            Select all
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={triggerAddToFlow}
            className="px-sm py-xs h-auto min-h-0 bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded text-[10px] font-bold transition-all flex items-center gap-xs cursor-pointer"
          >
            <Plus size={10} weight="bold" /> Add to Flow
          </Button>
        </div>
      </div>

      <div
        {...verseSelection.verseGridScope}
        ref={(el) => {
          verseGridRef.current = el
          verseSelection.verseGridScope.ref(el)
        }}
        className={`flex-1 min-h-0 scrollbar-thin focus:outline-none focus-visible:ring-1 focus-visible:ring-action-primary/50 ${
          browse.isContinuous
            ? 'relative overflow-hidden'
            : 'overflow-y-auto overflow-x-hidden p-md'
        }`}
      >
        {browse.isContinuous ? (
          browse.bookVersesLoading && browse.rows.length === 0 ? (
            <div className="flex h-full items-center justify-center flex-col gap-sm text-text-muted">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-action-primary border-t-transparent" />
              <span className="text-xs">Loading book...</span>
            </div>
          ) : (
            <div className="flex h-full min-h-0 flex-col">
              <div
                data-testid="scripture-browse-sticky"
                data-chapter={browse.stickyChapter ?? activeChapter}
                className="flex h-7 shrink-0 items-center px-md text-[10px] font-bold uppercase tracking-wider text-text-secondary bg-background-elevated border-b border-border-subtle"
              >
                {activeBook.bookName} {browse.stickyChapter ?? activeChapter}
              </div>
              <div className="min-h-0 flex-1">
                <VirtualList
                  listRef={browse.listRef}
                  rowCount={browse.rows.length}
                  rowHeight={browse.rowHeight}
                  rowProps={{
                    rows: browse.rows,
                    bookName: activeBook.bookName,
                    renderVerse
                  }}
                  rowComponent={ScriptureBrowseListRow}
                  onRowsRendered={browse.onRowsRendered}
                  className="scrollbar-thin"
                  defaultHeight={320}
                />
              </div>
            </div>
          )
        ) : (
          <div
            className={
              browse.effectiveColumns === 2 && columns.length === 2
                ? 'grid grid-cols-2 gap-x-lg gap-y-sm'
                : 'flex flex-col gap-sm'
            }
          >
            {columns.map((column, index) => (
              <div key={index} className="flex min-w-0 flex-col gap-sm">
                {column.map(renderVerse)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
