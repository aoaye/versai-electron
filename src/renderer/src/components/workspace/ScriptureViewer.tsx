import React, { useEffect, useMemo, useState } from 'react'
import { Plus, Star, BookOpen } from '@phosphor-icons/react'
import {
  useScriptureStore,
  useBibleStore,
  usePresentationStore,
  useSettingsStore
} from '../../stores'
import { useToast } from '../ui/Toast'

interface ScriptureViewerProps {
  onPreviewScripture?: (title: string, slides: { id: string; text: string }[]) => void
  onAddScriptureToFlow?: (title: string, slides: { id: string; text: string }[]) => void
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
    selectedVerseStart,
    selectedVerseEnd,
    loadedVerses,
    favorites,
    toggleFavorite,
    loading,
    addRecentScripture,
    loadPreviewVerses
  } = useScriptureStore()

  const { activeSlideId, setActiveSlideId, setSlides } = usePresentationStore()

  const [localSelectionStart, setLocalSelectionStart] = useState<number | null>(null)
  const [localSelectionEnd, setLocalSelectionEnd] = useState<number | null>(null)
  const [lastClickedVerse, setLastClickedVerse] = useState<number | null>(null)

  const gridSelectionStart = useMemo(() => {
    if (localSelectionStart !== null) return localSelectionStart
    if (selectedVerseStart !== null) return selectedVerseStart
    return loadedVerses[0]?.verse ?? null
  }, [localSelectionStart, selectedVerseStart, loadedVerses])

  const gridSelectionEnd = useMemo(() => {
    if (localSelectionEnd !== null) return localSelectionEnd
    if (selectedVerseEnd !== null) return selectedVerseEnd
    return gridSelectionStart
  }, [localSelectionEnd, selectedVerseEnd, gridSelectionStart])

  // Auto load preview verses when range, book, chapter or translation changes
  useEffect(() => {
    if (activeTranslationId && activeBook && activeChapter) {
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

  // Format scripture reference title
  const referenceTitle = useMemo(() => {
    if (!activeBook || !activeChapter) return ''
    const start = gridSelectionStart
    const end = gridSelectionEnd
    if (start !== null) {
      const actualEnd = end ?? start
      if (actualEnd > start) {
        return `${activeBook.bookName} ${activeChapter}:${start}-${actualEnd}`
      }
      return `${activeBook.bookName} ${activeChapter}:${start}`
    }
    return `${activeBook.bookName} ${activeChapter}`
  }, [activeBook, activeChapter, gridSelectionStart, gridSelectionEnd])

  const activeTranslation = useMemo(() => {
    return installedBibles.find((b) => b.id === activeTranslationId)
  }, [installedBibles, activeTranslationId])

  const versionSuffix = useMemo(() => {
    if (!activeTranslationId) return ''
    if (bibleVersionDisplay === 'name' && activeTranslation) {
      return activeTranslation.name
    }
    return activeTranslationId
  }, [activeTranslationId, bibleVersionDisplay, activeTranslation])

  // Convert loaded verses to presentation slides
  const currentSlides = useMemo(() => {
    if (loadedVerses.length === 0 || !activeTranslationId) return []

    // Filter verses in the selected range
    const start = gridSelectionStart ?? 1
    const end = gridSelectionEnd ?? start
    const selectedVerses = loadedVerses.filter((v) => v.verse >= start && v.verse <= end)

    if (selectedVerses.length === 0) return []

    if (scriptureVerseLayout === 'continuous') {
      const first = selectedVerses[0]
      const combinedText = selectedVerses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
      const rangeText =
        selectedVerses.length > 1
          ? `${first.bookName} ${first.chapter}:${start}-${end}`
          : `${first.bookName} ${first.chapter}:${start}`
      return [
        {
          id: `scripture-${first.translationId}-${first.bookNumber}-${first.chapter}-${start}-${end}-continuous`,
          text: `${rangeText} (${versionSuffix})\n\n${combinedText}`
        }
      ]
    }
    return selectedVerses.map((v) => ({
      id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`,
      text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
    }))
  }, [
    loadedVerses,
    activeTranslationId,
    scriptureVerseLayout,
    versionSuffix,
    gridSelectionStart,
    gridSelectionEnd
  ])

  // Sync verses to PresentationStore when currentSlides changes
  useEffect(() => {
    if (currentSlides.length > 0 && activeTranslationId) {
      if (onPreviewScripture) {
        onPreviewScripture(`${referenceTitle} (${versionSuffix})`, currentSlides)
      } else {
        setSlides(currentSlides)
        const currentActiveId = usePresentationStore.getState().activeSlideId
        const isAlreadyPreviewed = currentSlides.some((s) => s.id === currentActiveId)
        if (!isAlreadyPreviewed) {
          setActiveSlideId(currentSlides[0].id)
        }
      }

      // Add looked up range to recent history
      if (projectId && activeBook && activeChapter) {
        const start = gridSelectionStart || 1
        const end = gridSelectionEnd || start
        addRecentScripture(
          projectId,
          activeBook.bookNumber,
          activeBook.bookName,
          activeChapter,
          start,
          end
        )
      }
    }
  }, [
    currentSlides,
    activeTranslationId,
    setSlides,
    setActiveSlideId,
    onPreviewScripture,
    referenceTitle,
    versionSuffix,
    projectId,
    activeBook,
    activeChapter,
    gridSelectionStart,
    gridSelectionEnd,
    addRecentScripture
  ])

  // Split verses into two columns
  const [column1, column2] = useMemo(() => {
    const half = Math.ceil(loadedVerses.length / 2)
    return [loadedVerses.slice(0, half), loadedVerses.slice(half)]
  }, [loadedVerses])

  // Check if favorited
  const isFavorited = useMemo(() => {
    if (!activeBook || !activeChapter || !selectedVerseStart) return false
    const endVerse = selectedVerseEnd ?? selectedVerseStart
    return favorites.some(
      (f) =>
        f.bookNumber === activeBook.bookNumber &&
        f.chapter === activeChapter &&
        f.verseStart === selectedVerseStart &&
        f.verseEnd === endVerse
    )
  }, [activeBook, activeChapter, selectedVerseStart, selectedVerseEnd, favorites])

  const handleFavoriteClick = (): void => {
    if (!activeBook || !activeChapter || !selectedVerseStart) {
      toast('Please select a verse range to save it as a favorite', 'warning')
      return
    }
    const endVerse = selectedVerseEnd ?? selectedVerseStart
    toggleFavorite(
      activeBook.bookNumber,
      activeBook.bookName,
      activeChapter,
      selectedVerseStart,
      endVerse
    )
    toast(isFavorited ? 'Removed from favorites' : 'Saved to favorites', 'success')
  }

  const isVerseActive = (v: (typeof loadedVerses)[0]): boolean => {
    if (!activeSlideId) return false
    if (scriptureVerseLayout === 'continuous') {
      return (
        activeSlideId.endsWith('-continuous') &&
        activeSlideId.includes(`-${v.bookNumber}-${v.chapter}-`)
      )
    } else {
      return (
        activeSlideId === `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
      )
    }
  }

  const isVerseSelected = (v: (typeof loadedVerses)[0]): boolean => {
    const start = gridSelectionStart
    const end = gridSelectionEnd
    if (start === null) return false
    const actualEnd = end ?? start
    return v.verse >= start && v.verse <= actualEnd
  }

  // Handle single verse preview click
  const handleVerseClick = (v: (typeof loadedVerses)[0], event: React.MouseEvent): void => {
    const verseNum = v.verse
    let start = verseNum
    let end = verseNum

    const baseClicked = lastClickedVerse !== null ? lastClickedVerse : gridSelectionStart

    if (event.shiftKey && baseClicked !== null) {
      start = Math.min(baseClicked, verseNum)
      end = Math.max(baseClicked, verseNum)
      setLocalSelectionStart(start)
      setLocalSelectionEnd(end)
    } else {
      setLocalSelectionStart(verseNum)
      setLocalSelectionEnd(verseNum)
      setLastClickedVerse(verseNum)
    }

    const slideId =
      scriptureVerseLayout === 'continuous'
        ? `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${start}-${end}-continuous`
        : `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
    setActiveSlideId(slideId)
  }

  // Action: Add to Flow
  const triggerAddToFlow = (): void => {
    if (currentSlides.length === 0 || !onAddScriptureToFlow) return
    onAddScriptureToFlow(`${referenceTitle} (${versionSuffix})`, currentSlides)
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-background text-text-muted select-none flex-col gap-sm">
        <div className="animate-spin rounded-full h-6 w-6 border-2 border-action-primary border-t-transparent" />
        <span className="text-xs">Loading Scripture passages...</span>
      </div>
    )
  }

  if (!activeBook || !activeChapter || loadedVerses.length === 0) {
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
      {/* Header action bar */}
      <div className="px-md py-xs border-b border-border-subtle bg-background flex justify-between items-center shrink-0">
        <div className="flex items-center gap-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Scripture Viewer: {referenceTitle}{' '}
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

          {/* Quick Translation Switcher */}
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

        {/* Buttons */}
        <div className="flex items-center gap-xs">
          <button
            type="button"
            onClick={triggerAddToFlow}
            className="px-sm py-xs bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded text-[10px] font-bold transition-all flex items-center gap-xs cursor-pointer"
          >
            <Plus size={10} weight="bold" /> Add to Flow
          </button>
        </div>
      </div>

      {/* Main Scripture Text Viewer */}
      <div className="flex-1 overflow-y-auto p-md scrollbar-thin">
        <div className="grid grid-cols-2 gap-x-lg gap-y-sm">
          {/* Column 1 */}
          <div className="flex flex-col gap-sm">
            {column1.map((v) => {
              const isActive = isVerseActive(v)
              const isRangeSelected = isVerseSelected(v)
              return (
                <div
                  key={v.id}
                  onClick={(e) => handleVerseClick(v, e)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isActive
                      ? 'bg-action-primary/20 border-action-primary text-text-primary font-semibold shadow-xs'
                      : isRangeSelected
                        ? 'bg-action-primary/10 border-action-primary/30 text-text-primary/95 font-medium'
                        : 'bg-transparent border-transparent hover:bg-background-secondary/40 text-text-primary/95'
                  }`}
                >
                  <span className="font-bold text-action-primary mr-sm select-none text-[10px]">
                    {v.verse}
                  </span>
                  {v.text}
                </div>
              )
            })}
          </div>

          {/* Column 2 */}
          <div className="flex flex-col gap-sm">
            {column2.map((v) => {
              const isActive = isVerseActive(v)
              const isRangeSelected = isVerseSelected(v)
              return (
                <div
                  key={v.id}
                  onClick={(e) => handleVerseClick(v, e)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isActive
                      ? 'bg-action-primary/20 border-action-primary text-text-primary font-semibold shadow-xs'
                      : isRangeSelected
                        ? 'bg-action-primary/10 border-action-primary/30 text-text-primary/95 font-medium'
                        : 'bg-transparent border-transparent hover:bg-background-secondary/40 text-text-primary/95'
                  }`}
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
