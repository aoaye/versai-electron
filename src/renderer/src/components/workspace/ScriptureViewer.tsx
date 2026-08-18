import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { Plus, Star, BookOpen } from '@phosphor-icons/react'
import {
  useScriptureStore,
  useBibleStore,
  usePresentationStore,
  useSettingsStore
} from '../../stores'
import { useToast } from '../ui/Toast'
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
import type { ProjectSlide } from '../../../../shared/types'

interface ScriptureViewerProps {
  onPreviewScripture?: (title: string, slides: ProjectSlide[]) => void
  onAddScriptureToFlow?: (title: string, slides: ProjectSlide[]) => void
  projectId?: string
}

export const ScriptureViewer: React.FC<ScriptureViewerProps> = ({
  onPreviewScripture,
  onAddScriptureToFlow,
  projectId
}) => {
  const { toast } = useToast()
  const { activeTranslationId, installedBibles, setActiveTranslationId } = useBibleStore()
  const { bibleVersionDisplay, scriptureVerseLayout } = useSettingsStore()
  const {
    activeBook,
    activeChapter,
    selection,
    chapterVerses,
    loadedVerses,
    favorites,
    versesCount,
    toggleFavorite,
    loading,
    addRecentScripture,
    loadPreviewVerses
  } = useScriptureStore()

  const { activeSlideId, setActiveSlideId, setTransientPreviewSlides } = usePresentationStore()
  const verseGridRef = useRef<HTMLDivElement>(null)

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

  const verseSelection = useVerseSelection({ onEnterPreview })

  useEffect(() => {
    if (activeTranslationId && activeBook && activeChapter) {
      void loadPreviewVerses(activeTranslationId)
    }
  }, [activeTranslationId, activeBook, activeChapter, loadPreviewVerses])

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

    if (projectId && activeBook && activeChapter) {
      const bounds = boundingRange(selection.segments)
      if (bounds) {
        addRecentScripture(
          projectId,
          activeBook.bookNumber,
          activeBook.bookName,
          activeChapter,
          bounds.verseStart ?? 1,
          bounds.verseEnd ?? versesCount ?? bounds.verseStart ?? 1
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
    activeChapter,
    versesCount,
    selection.segments,
    addRecentScripture
  ])

  const [column1, column2] = useMemo(() => {
    const half = Math.ceil(chapterVerses.length / 2)
    return [chapterVerses.slice(0, half), chapterVerses.slice(half)]
  }, [chapterVerses])

  const favoriteBounds = boundingRange(selection.segments)
  const isFavorited = useMemo(() => {
    if (!activeBook || !activeChapter || favoriteBounds?.verseStart == null) return false
    return favorites.some(
      (fav) =>
        fav.bookNumber === activeBook.bookNumber &&
        fav.chapter === activeChapter &&
        fav.verseStart === favoriteBounds.verseStart &&
        fav.verseEnd === (favoriteBounds.verseEnd ?? favoriteBounds.verseStart)
    )
  }, [activeBook, activeChapter, favoriteBounds, favorites])

  const handleFavoriteClick = (): void => {
    if (!activeBook || !activeChapter || favoriteBounds?.verseStart == null) {
      toast('Please select a verse range to save it as a favorite', 'warning')
      return
    }
    void toggleFavorite(
      activeBook.bookNumber,
      activeBook.bookName,
      activeChapter,
      favoriteBounds.verseStart,
      favoriteBounds.verseEnd ?? favoriteBounds.verseStart
    )
  }

  const isVerseActive = (v: (typeof chapterVerses)[0]): boolean => {
    if (!activeSlideId) return false
    if (scriptureVerseLayout === 'continuous') {
      return (
        verseSelection.isSelected(v.verse) &&
        activeSlideId.includes('-continuous') &&
        activeSlideId.includes(`-${v.bookNumber}-${v.chapter}-`)
      )
    }
    return activeSlideId === perVerseScriptureSlideId(v)
  }

  const handleVerseClick = (v: (typeof chapterVerses)[0], event: React.MouseEvent): void => {
    verseSelection.onVerseClick(v.verse, event)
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

  if (loading && chapterVerses.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-background text-text-muted select-none flex-col gap-sm">
        <div className="animate-spin rounded-full h-6 w-6 border-2 border-action-primary border-t-transparent" />
        <span className="text-xs">Loading Scripture passages...</span>
      </div>
    )
  }

  if (!activeBook || !activeChapter) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-background text-text-muted select-none p-lg text-center gap-xs">
        <BookOpen size={32} className="text-text-muted/40 mb-xs" />
        <span className="text-xs font-semibold text-text-primary">No Scripture Selected</span>
        <span className="text-[10px] text-text-muted max-w-[280px]">
          Select a book, chapter, and optional verse range in the lookup panel to load it here.
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none overflow-hidden border-l border-border-subtle">
      <div className="px-md py-xs border-b border-border-subtle bg-background flex justify-between items-center shrink-0 gap-sm">
        <div className="flex items-center gap-xs min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary truncate">
            Scripture Viewer: {referenceTitle || `${activeBook.bookName} ${activeChapter}`}{' '}
            <span className="text-text-muted font-normal uppercase">({versionSuffix})</span>
          </span>
          <button
            type="button"
            onClick={handleFavoriteClick}
            className={`p-[3px] rounded-md hover:bg-background-secondary transition-colors border-0 cursor-pointer ${
              isFavorited ? 'text-amber-400' : 'text-text-muted/30 hover:text-text-muted'
            }`}
            title={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star size={12} weight={isFavorited ? 'fill' : 'bold'} />
          </button>

          {installedBibles.length > 1 && (
            <div className="flex items-center gap-[2px] ml-sm border-l border-border-subtle pl-sm">
              {installedBibles.map((bible) => {
                const isActive = bible.id === activeTranslationId
                return (
                  <button
                    key={bible.id}
                    type="button"
                    onClick={() => setActiveTranslationId(bible.id)}
                    className={`px-[5px] py-[2px] rounded text-[9px] font-bold uppercase transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-action-primary/15 border-action-primary text-action-primary shadow-xs'
                        : 'bg-background border-border-subtle text-text-muted hover:text-text-primary hover:border-border-strong'
                    }`}
                    title={`Switch to ${bible.name}`}
                  >
                    {bible.id}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-xs shrink-0">
          <button
            type="button"
            onClick={() => verseSelection.selectAllInChapter()}
            className="px-sm py-xs bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded text-[10px] font-bold transition-all cursor-pointer"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={triggerAddToFlow}
            className="px-sm py-xs bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded text-[10px] font-bold transition-all flex items-center gap-xs cursor-pointer"
          >
            <Plus size={10} weight="bold" /> Add to Flow
          </button>
        </div>
      </div>

      <div
        ref={verseGridRef}
        {...verseSelection.verseGridScope}
        className="flex-1 overflow-y-auto p-md scrollbar-thin focus:outline-none focus-visible:ring-1 focus-visible:ring-action-primary/50"
      >
        <div className="grid grid-cols-2 gap-x-lg gap-y-sm">
          <div className="flex flex-col gap-sm">
            {column1.map((v) => {
              const isActive = isVerseActive(v)
              const isRangeSelected = verseSelection.isSelected(v.verse)
              const focused = verseSelection.isFocused(v.verse)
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
            })}
          </div>

          <div className="flex flex-col gap-sm">
            {column2.map((v) => {
              const isActive = isVerseActive(v)
              const isRangeSelected = verseSelection.isSelected(v.verse)
              const focused = verseSelection.isFocused(v.verse)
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
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
