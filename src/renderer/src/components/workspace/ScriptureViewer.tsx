import React, { useEffect, useMemo } from 'react'
import { Play, Plus, Star, BookOpen } from '@phosphor-icons/react'
import { useScriptureStore, useBibleStore, usePresentationStore } from '../../stores'
import { useToast } from '../ui/Toast'

interface ScriptureViewerProps {
  onPreviewScripture?: (title: string, slides: { id: string; text: string }[]) => void
  onAddScriptureToFlow?: (title: string, slides: { id: string; text: string }[]) => void
  projectId?: string
}

export const ScriptureViewer: React.FC<ScriptureViewerProps> = ({
  onAddScriptureToFlow,
  projectId
}) => {
  const { toast } = useToast()
  const { activeTranslationId } = useBibleStore()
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
    if (selectedVerseStart) {
      if (selectedVerseEnd && selectedVerseEnd > selectedVerseStart) {
        return `${activeBook.bookName} ${activeChapter}:${selectedVerseStart}-${selectedVerseEnd}`
      }
      return `${activeBook.bookName} ${activeChapter}:${selectedVerseStart}`
    }
    return `${activeBook.bookName} ${activeChapter}`
  }, [activeBook, activeChapter, selectedVerseStart, selectedVerseEnd])

  // Convert loaded verses to presentation slides
  const currentSlides = useMemo(() => {
    if (loadedVerses.length === 0 || !activeTranslationId) return []
    return loadedVerses.map((v) => ({
      id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`,
      text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
    }))
  }, [loadedVerses, activeTranslationId])

  // Sync verses to PresentationStore when loadedVerses changes
  useEffect(() => {
    if (currentSlides.length > 0 && activeTranslationId) {
      // Auto-preview the first verse slide or keep the current slide if active
      setSlides(currentSlides)
      const isAlreadyPreviewed = currentSlides.some((s) => s.id === activeSlideId)
      if (!isAlreadyPreviewed) {
        setActiveSlideId(currentSlides[0].id)
      }
    }
  }, [currentSlides, activeTranslationId, setSlides, setActiveSlideId, activeSlideId])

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

  // Handle single verse preview click
  const handleVerseClick = (v: (typeof loadedVerses)[0]): void => {
    const slideId = `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
    setActiveSlideId(slideId)

    // Add to project-keyed recents history
    if (projectId) {
      addRecentScripture(projectId, v.bookNumber, v.bookName, v.chapter, v.verse, v.verse)
    }
  }

  // Action: Go Live
  const triggerGoLive = (): void => {
    if (currentSlides.length === 0) return
    const activeSlide = currentSlides.find((s) => s.id === activeSlideId) || currentSlides[0]

    // Set live presentation state directly
    import('../../stores').then(({ usePresentationStore, useOutputStore }) => {
      usePresentationStore.setState({
        liveSlides: currentSlides,
        liveSlideId: activeSlide.id
      })
      useOutputStore.getState().setLiveOutputText(activeSlide.text)
    })

    toast(`Scripture Live: ${referenceTitle}`, 'success')

    // Add reference to recents
    if (projectId && activeBook && activeChapter) {
      addRecentScripture(
        projectId,
        activeBook.bookNumber,
        activeBook.bookName,
        activeChapter,
        selectedVerseStart ?? 1,
        selectedVerseEnd ?? loadedVerses[loadedVerses.length - 1]?.verse ?? 1
      )
    }
  }

  // Action: Add to Flow
  const triggerAddToFlow = (): void => {
    if (currentSlides.length === 0 || !onAddScriptureToFlow) return
    onAddScriptureToFlow(`${referenceTitle} (${activeTranslationId})`, currentSlides)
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
    <div className="flex flex-col h-full bg-background select-none overflow-hidden border-l border-border-subtle">
      {/* Header action bar */}
      <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/20 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-xs">
          <span className="text-xs font-bold text-text-primary">
            {referenceTitle}{' '}
            <span className="text-text-muted font-normal">({activeTranslationId})</span>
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
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-xs">
          <button
            type="button"
            onClick={triggerGoLive}
            className="px-sm py-xs bg-action-accent hover:bg-action-accent-hover text-white rounded text-[10px] font-bold transition-all flex items-center gap-xs border-0 cursor-pointer shadow-sm"
          >
            <Play size={10} weight="fill" /> Go Live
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

      {/* Main Scripture Text Viewer */}
      <div className="flex-1 overflow-y-auto p-md scrollbar-thin">
        <div className="grid grid-cols-2 gap-x-lg gap-y-sm">
          {/* Column 1 */}
          <div className="flex flex-col gap-sm">
            {column1.map((v) => {
              const slideId = `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
              const isSelected = activeSlideId === slideId
              return (
                <div
                  key={v.id}
                  onClick={() => handleVerseClick(v)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-action-primary/10 border-action-primary/30 text-text-primary font-medium'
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
              const slideId = `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
              const isSelected = activeSlideId === slideId
              return (
                <div
                  key={v.id}
                  onClick={() => handleVerseClick(v)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-action-primary/10 border-action-primary/30 text-text-primary font-medium'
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
