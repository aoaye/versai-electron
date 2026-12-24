import { copyStudio } from '../../studio'
import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { Plus, Star, BookOpen } from '@phosphor-icons/react'
import {
  useScriptureStore,
  usePresentationStore,
  useSettingsStore,
  useOutputStore
} from '../../stores'
import { useToast } from '../ui/Toast'
import { Button } from '../ui'
import {
  continuousScriptureSlideId,
  perVerseScriptureSlideId,
  selectionHasGaps,
  verseBoundsFromList,
  verseRunKey
} from '../../utils/scriptureSlides'
import { resolvePaginatedSlideId } from '../../utils/scriptureSlidesWithDisplayFit'
import { useAlignedScriptureSlides } from '../../hooks/useAlignedScriptureSlides'
import { boundingRange, formatReference } from '../../../../shared/scriptureReference'
import { useVerseSelection } from '../../hooks/useVerseSelection'
import { useTranslationSelection } from '../../hooks/useTranslationSelection'
import { TranslationPicker } from './TranslationPicker'
import { useScriptureBrowse } from '../../hooks/useScriptureBrowse'
import { useElementWidth } from '../../hooks/useElementWidth'
import {
  nextVerseFromArrow,
  type VerseArrowKey,
  splitIntoViewerColumns
} from '../../utils/scriptureViewerLayout'
import { VirtualList, type RowComponentProps } from '../ui/VirtualList'
import type { ScriptureBrowseRow } from '../../utils/scriptureBrowseRows'
import { browseSequenceOriginIndex } from '../../utils/scriptureBrowseRows'
import { applyDoubleClickSlideLive } from '../../live/goLiveSequences'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import type { ProjectSlide, ScriptureVerseInfo } from '../../../../shared/types'

interface ScriptureViewerProps {
  onPreviewScripture?: (title: string, slides: ProjectSlide[]) => void
  onDoubleClickVerse?: (slides: ProjectSlide[], slideId: string) => void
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
        className="flex items-center px-md min-h-7 text-xs font-semibold text-text-secondary bg-background-elevated border-b border-border-subtle"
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
  onDoubleClickVerse,
  onAddScriptureToFlow,
  projectId
}) => {
  const { toast } = useToast()
  const onPreviewScriptureRef = useRef(onPreviewScripture)
  useEffect(() => {
    onPreviewScriptureRef.current = onPreviewScripture
  }, [onPreviewScripture])
  const {
    primaryTranslationId,
    primaryLabel: translationLabel,
    secondaryTranslationId,
    secondaryLabel,
    installed
  } = useTranslationSelection()
  const {
    scriptureVerseLayout,
    scriptureDualArrangement,
    displayTemplates,
    displayTemplateAssignments,
    defaultPresentationFont
  } = useSettingsStore()
  const verseGridRef = useRef<HTMLDivElement>(null)
  const pendingGoLiveRef = useRef<{ bookNumber: number; chapter: number; verse: number } | null>(
    null
  )
  const hasPassage = useScriptureStore((s) => Boolean(s.activeBook && s.activeChapter))
  const listWidth = useElementWidth(verseGridRef, hasPassage)
  const browse = useScriptureBrowse(listWidth)
  const {
    activeBook,
    activeChapter,
    selection,
    chapterVerses,
    externalPreviewSegments,
    loadedVerses,
    favorites,
    toggleFavorite,
    loading,
    addRecentScripture,
    loadPreviewVerses
  } = useScriptureStore()

  const { activeSlideId, setActiveSlideId, setTransientPreviewSlides } = usePresentationStore()

  const selectionReference = useMemo(
    () => (activeBook ? formatReference(selection.segments) : ''),
    [activeBook, selection.segments]
  )
  const slideBounds = verseBoundsFromList(loadedVerses)

  const displayFit = useMemo(
    () => ({
      templates: displayTemplates,
      assignments: displayTemplateAssignments,
      defaultPresentationFont
    }),
    [displayTemplates, displayTemplateAssignments, defaultPresentationFont]
  )

  const { slides: currentSlides, isAligning } = useAlignedScriptureSlides({
    enabled: loadedVerses.length > 0 && Boolean(primaryTranslationId),
    verses: loadedVerses,
    layout: scriptureVerseLayout,
    translationLabel,
    rangeStart: slideBounds.rangeStart,
    rangeEnd: slideBounds.rangeEnd,
    referenceLabel: selectionReference || undefined,
    arrangement: scriptureDualArrangement,
    secondaryTranslationId,
    secondaryTranslationLabel: secondaryLabel ?? undefined,
    displayFit
  })

  const onEnterPreview = useCallback((): void => {
    if (!onPreviewScripture) return
    if (isAligning || currentSlides.length === 0 || !primaryTranslationId) return
    onPreviewScripture(`${selectionReference} (${translationLabel})`, currentSlides)
  }, [
    currentSlides,
    isAligning,
    onPreviewScripture,
    translationLabel,
    primaryTranslationId,
    selectionReference
  ])

  const takeScriptureLive = useCallback(
    (slides: ProjectSlide[], slideId: string): void => {
      if (slides.length === 0 || !slideId) return
      if (onDoubleClickVerse) {
        onDoubleClickVerse(slides, slideId)
      } else {
        applyDoubleClickSlideLive(slides, slideId, useServiceFlowStore.getState().activeId)
      }
    },
    [onDoubleClickVerse]
  )

  const resolveSlideIdForVerse = useCallback(
    (
      slides: ProjectSlide[],
      v: { translationId: string; bookNumber: number; chapter: number; verse: number },
      selected: typeof loadedVerses
    ): string => {
      if (scriptureVerseLayout === 'continuous' && selected.length > 0) {
        const bounds = verseBoundsFromList(selected)
        const baseId = continuousScriptureSlideId({
          translationId: v.translationId,
          bookNumber: v.bookNumber,
          chapter: v.chapter,
          rangeStart: bounds.rangeStart,
          rangeEnd: bounds.rangeEnd,
          verseKey: selectionHasGaps(selected) ? verseRunKey(selected) : undefined
        })
        return resolvePaginatedSlideId(baseId, slides)
      }
      return resolvePaginatedSlideId(
        perVerseScriptureSlideId({
          translationId: v.translationId,
          bookNumber: v.bookNumber,
          chapter: v.chapter,
          verse: v.verse
        }),
        slides
      )
    },
    [scriptureVerseLayout]
  )

  const handlePlainArrow = useCallback(
    (key: VerseArrowKey): boolean => {
      const pres = usePresentationStore.getState()
      const direction: 'next' | 'prev' =
        key === 'ArrowDown' || key === 'ArrowRight' ? 'next' : 'prev'

      // Multi-slide live deck: step through liveSlides and keep Preview locked to Live.
      if (pres.liveSlides.length > 1 && pres.liveSlides.some((s) => s.id === pres.liveSlideId)) {
        if (direction === 'next') pres.nextSlide()
        else pres.prevSlide()
        const updatedSlideId = usePresentationStore.getState().liveSlideId.replace(/-p\d+$/, '')
        const scrState = useScriptureStore.getState()
        const versePool = scrState.bookVerses.length > 0 ? scrState.bookVerses : chapterVerses
        const matched = versePool.find((v) => perVerseScriptureSlideId(v) === updatedSlideId)
        if (matched) {
          scrState.moveSelectionFocus(matched.chapter, matched.verse)
          if (browse.isContinuous) {
            browse.scrollToVerse(matched.chapter, matched.verse)
          }
        }
        return true
      }

      if (!activeBook || !activeChapter) return true
      const scrState = useScriptureStore.getState()
      const liveSlide = pres.liveSlides.find((s) => s.id === pres.liveSlideId)
      const isLiveScripture = Boolean(
        liveSlide &&
        (liveSlide.generatedContentType === 'scripture' || liveSlide.id.startsWith('scripture-'))
      )
      const liveBaseId = isLiveScripture ? pres.liveSlideId.replace(/-p\d+$/, '') : ''
      const versePool = scrState.bookVerses.length > 0 ? scrState.bookVerses : chapterVerses
      const liveMatchedVerse = liveBaseId
        ? versePool.find((v) => perVerseScriptureSlideId(v) === liveBaseId)
        : undefined
      const originFocus = liveMatchedVerse
        ? { chapter: liveMatchedVerse.chapter, verse: liveMatchedVerse.verse }
        : scrState.selectionFocus
      let target: { chapter: number; verse: number } | null = null

      if (browse.browseSequence && browse.browseSequence.length > 0) {
        const delta = direction === 'next' ? 1 : -1
        const originIndex = browseSequenceOriginIndex(
          browse.browseSequence,
          originFocus,
          activeChapter,
          delta > 0
        )
        target = browse.browseSequence[originIndex + delta] ?? null
      } else {
        const count = scrState.versesCount
        if (count < 1) return true
        const origin = originFocus?.verse ?? (direction === 'next' ? 0 : count + 1)
        const effectiveKey: VerseArrowKey =
          browse.effectiveColumns === 1
            ? key === 'ArrowRight'
              ? 'ArrowDown'
              : key === 'ArrowLeft'
                ? 'ArrowUp'
                : key
            : key
        const nextVerse = nextVerseFromArrow({
          origin,
          verseCount: count,
          key: effectiveKey,
          layout: browse.effectiveColumns
        })
        if (nextVerse != null) {
          target = { chapter: activeChapter, verse: nextVerse }
        }
      }

      if (!target) return true

      scrState.applyVersePointer(
        activeBook.bookNumber,
        activeBook.bookName,
        target.chapter,
        target.verse,
        { shift: false, ctrl: false }
      )
      if (browse.isContinuous) {
        browse.scrollToVerse(target.chapter, target.verse)
      }
      if (isLiveScripture) {
        pendingGoLiveRef.current = {
          bookNumber: activeBook.bookNumber,
          chapter: target.chapter,
          verse: target.verse
        }
      }
      return true
    },
    [activeBook, activeChapter, browse, chapterVerses]
  )

  const verseSelection = useVerseSelection({
    onEnterPreview,
    columnCount: browse.effectiveColumns,
    browseSequence: browse.browseSequence,
    onFocusMoved: browse.isContinuous ? browse.scrollToVerse : undefined,
    onPlainArrow: handlePlainArrow
  })

  useEffect(() => {
    if (primaryTranslationId && activeBook && activeChapter) {
      void loadPreviewVerses(primaryTranslationId)
    }
  }, [primaryTranslationId, activeBook, activeChapter, loadPreviewVerses])

  useEffect(() => {
    if (browse.isContinuous) return
    verseGridRef.current?.scrollTo?.(0, 0)
  }, [activeChapter, browse.isContinuous])

  const revealed = useRef<typeof externalPreviewSegments>(null)
  useEffect(() => {
    const target = externalPreviewSegments?.[0]
    if (
      !target ||
      externalPreviewSegments !== selection.segments ||
      revealed.current === externalPreviewSegments
    )
      return
    if (browse.isContinuous) return
    const selected = verseGridRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!selected) return
    selected.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    revealed.current = externalPreviewSegments
  }, [browse.isContinuous, chapterVerses, externalPreviewSegments, selection.segments])

  const referenceTitle = verseSelection.formattedReference

  useEffect(() => {
    // A promoted card or Agenda item already owns its fitted, tagged slides.
    const current = useScriptureStore.getState()
    if (
      isAligning ||
      (current.externalPreviewSegments === selection.segments &&
        (current.externalPreviewSlides === usePresentationStore.getState().transientPreviewSlides ||
          (!usePresentationStore.getState().transientPreviewSlides.length &&
            current.externalPreviewSlides ===
              useServiceFlowStore.getState().slidesByItemId[
                useServiceFlowStore.getState().activeId
              ]))) ||
      current.selection.segments !== selection.segments
    )
      return
    const previewScripture = onPreviewScriptureRef.current
    if (currentSlides.length === 0) {
      if (previewScripture) previewScripture('', currentSlides)
      else setTransientPreviewSlides(currentSlides)
      return
    }
    if (!primaryTranslationId) return
    if (previewScripture) {
      previewScripture(`${referenceTitle} (${translationLabel})`, currentSlides)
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
    isAligning,
    primaryTranslationId,
    setTransientPreviewSlides,
    setActiveSlideId,
    referenceTitle,
    translationLabel,
    projectId,
    activeBook,
    selection.segments,
    addRecentScripture
  ])

  useEffect(() => {
    if (selection.segments === useScriptureStore.getState().externalPreviewSegments) {
      pendingGoLiveRef.current = null
      return
    }
    if (isAligning || currentSlides.length === 0) return
    const pending = pendingGoLiveRef.current
    if (!pending) return
    const matchedVerse = loadedVerses.find(
      (v) =>
        v.bookNumber === pending.bookNumber &&
        v.chapter === pending.chapter &&
        v.verse === pending.verse
    )
    if (!matchedVerse) return
    pendingGoLiveRef.current = null
    const targetId = resolveSlideIdForVerse(currentSlides, matchedVerse, loadedVerses)
    takeScriptureLive(currentSlides, targetId)
  }, [
    currentSlides,
    isAligning,
    loadedVerses,
    resolveSlideIdForVerse,
    takeScriptureLive,
    selection.segments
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
      const baseId = continuousScriptureSlideId({
        translationId: v.translationId,
        bookNumber: v.bookNumber,
        chapter: v.chapter,
        rangeStart: bounds.rangeStart,
        rangeEnd: bounds.rangeEnd,
        verseKey: selectionHasGaps(selected) ? verseRunKey(selected) : undefined
      })
      setActiveSlideId(resolvePaginatedSlideId(baseId, currentSlides))
    } else {
      setActiveSlideId(resolvePaginatedSlideId(perVerseScriptureSlideId(v), currentSlides))
    }

    const isDirectLive = useSettingsStore.getState().presentationMode === 'direct-live'
    const isFrozen = useOutputStore.getState().isFrozen
    if (!isDirectLive || isFrozen) return

    const alreadyLoaded = loadedVerses.some(
      (lv) => lv.bookNumber === v.bookNumber && lv.chapter === v.chapter && lv.verse === v.verse
    )
    if (
      !isAligning &&
      alreadyLoaded &&
      currentSlides.length > 0 &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      const targetId = resolveSlideIdForVerse(currentSlides, v, loadedVerses)
      takeScriptureLive(currentSlides, targetId)
      return
    }
    pendingGoLiveRef.current = {
      bookNumber: v.bookNumber,
      chapter: v.chapter,
      verse: v.verse
    }
  }

  const handleVerseDoubleClick = (v: ScriptureVerseInfo, event: React.MouseEvent): void => {
    const alreadyLoaded = loadedVerses.some(
      (lv) => lv.bookNumber === v.bookNumber && lv.chapter === v.chapter && lv.verse === v.verse
    )
    if (!alreadyLoaded) {
      verseSelection.onVerseClick(v.verse, event, v.chapter)
    }
    verseGridRef.current?.focus()
    if (!isAligning && alreadyLoaded && currentSlides.length > 0) {
      const targetId = resolveSlideIdForVerse(currentSlides, v, loadedVerses)
      takeScriptureLive(currentSlides, targetId)
      return
    }
    pendingGoLiveRef.current = {
      bookNumber: v.bookNumber,
      chapter: v.chapter,
      verse: v.verse
    }
  }

  const triggerAddToFlow = (): void => {
    if (isAligning || currentSlides.length === 0 || !onAddScriptureToFlow) return
    onAddScriptureToFlow(`${referenceTitle} (${translationLabel})`, currentSlides)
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
        <span className="text-xs font-semibold text-text-primary">
          {installed.length ? 'No scripture selected' : 'Set up Scripture'}
        </span>
        <span className="text-xs text-text-muted max-w-[280px]">
          {installed.length
            ? 'Choose a book and chapter in Library → Scriptures, or enter a reference such as John 3:16.'
            : 'Choose Install Translation in Library → Scriptures to open a Bible file.'}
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
        data-passage={v.chapter + '-' + v.verse}
        role="button"
        tabIndex={-1}
        aria-pressed={isRangeSelected}
        onClick={(e) => handleVerseClick(v, e)}
        onDoubleClick={(e) => handleVerseDoubleClick(v, e)}
        className={`px-sm py-xs rounded-md text-[13px] leading-relaxed break-words cursor-pointer transition-colors border ${
          isActive
            ? 'bg-action-primary/15 border-action-primary text-text-primary'
            : isRangeSelected
              ? 'bg-action-primary/10 border-action-primary/30 text-text-primary'
              : 'bg-transparent border-transparent hover:bg-background-secondary/40 text-text-primary/95'
        } ${focused ? 'ring-1 ring-action-primary' : ''}`}
      >
        <span className="font-semibold text-action-primary mr-sm select-none text-xs tabular-nums">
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
      <div className="px-md py-xs border-b border-border-subtle bg-background flex flex-wrap justify-between items-center shrink-0 gap-xs">
        <div className="flex flex-1 flex-wrap items-center gap-xs min-w-[min(100%,240px)]">
          <span className="text-sm font-semibold text-text-primary truncate">
            {referenceTitle || `${activeBook.bookName} ${activeChapter}`}{' '}
            <span className="text-text-secondary font-normal">({translationLabel})</span>
          </span>
          <Button
            variant="ghost"
            size="xs"
            disabled={!loadedVerses.length}
            onClick={() =>
              void copyStudio({
                kind: 'scripture',
                reference: referenceTitle,
                translation: translationLabel,
                text: loadedVerses.map((v) => v.text).join(' ')
              }).catch(() => toast('Copy failed', 'warning'))
            }
          >
            Copy passage
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={isFavorited}
            onClick={handleFavoriteClick}
            className={`p-[3px] h-auto min-h-0 rounded-md hover:bg-background-secondary transition-colors border-0 cursor-pointer ${
              isFavorited ? 'text-amber-400' : 'text-text-secondary hover:text-text-primary'
            }`}
            title={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star size={16} weight={isFavorited ? 'fill' : 'bold'} />
          </Button>

          {installed.length > 1 ? (
            <div className="min-w-0 flex-auto max-w-full">
              <TranslationPicker />
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-xs shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => verseSelection.selectAllInChapter()}
          >
            Select all
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerAddToFlow}
            disabled={isAligning || currentSlides.length === 0}
          >
            <Plus size={14} weight="bold" /> Add to Agenda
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
                className="flex h-7 shrink-0 items-center px-md min-h-7 text-xs font-semibold text-text-secondary bg-background-elevated border-b border-border-subtle"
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
