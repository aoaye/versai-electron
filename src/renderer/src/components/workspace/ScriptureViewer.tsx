import React, { useEffect, useMemo, useState } from 'react'
import { Plus, Star, BookOpen, Gear } from '@phosphor-icons/react'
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
  const { activeTranslationId, installedBibles } = useBibleStore()
  const {
    bibleVersionDisplay,
    scriptureFont,
    scriptureLayout,
    scriptureBackground,
    scriptureVerseLayout,
    updateSettings
  } = useSettingsStore()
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
  const [showStylesToolbar, setShowStylesToolbar] = useState(false)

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
    if (scriptureVerseLayout === 'continuous') {
      const first = loadedVerses[0]
      const combinedText = loadedVerses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
      return [
        {
          id: `scripture-${first.translationId}-${first.bookNumber}-${first.chapter}-continuous`,
          text: `${referenceTitle} (${versionSuffix})\n\n${combinedText}`
        }
      ]
    }
    return loadedVerses.map((v) => ({
      id: `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`,
      text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
    }))
  }, [loadedVerses, activeTranslationId, scriptureVerseLayout, referenceTitle, versionSuffix])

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
        const start = selectedVerseStart || 1
        const end =
          selectedVerseEnd ||
          (selectedVerseStart
            ? selectedVerseStart
            : (loadedVerses[loadedVerses.length - 1]?.verse ?? 1))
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
    selectedVerseStart,
    selectedVerseEnd,
    loadedVerses,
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

  // Handle single verse preview click
  const handleVerseClick = (v: (typeof loadedVerses)[0]): void => {
    const slideId =
      scriptureVerseLayout === 'continuous'
        ? `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-continuous`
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
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-xs">
          <button
            type="button"
            onClick={() => setShowStylesToolbar(!showStylesToolbar)}
            className={`px-sm py-xs border text-text-primary rounded text-[10px] font-bold transition-all flex items-center gap-xs cursor-pointer ${
              showStylesToolbar
                ? 'bg-background-secondary border-action-primary'
                : 'bg-background border-border-subtle hover:border-border-strong'
            }`}
            title="Scripture Styling Options"
          >
            <Gear size={10} weight="bold" /> Style Settings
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

      {showStylesToolbar && (
        <div className="px-md py-sm bg-background-secondary border-b border-border-subtle flex flex-wrap gap-sm items-center justify-between shrink-0 transition-all duration-200">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-sm w-full">
            {/* Layout */}
            <div className="flex flex-col gap-[2px]">
              <label className="text-[9px] uppercase tracking-wider font-bold text-text-muted">
                Layout
              </label>
              <select
                value={scriptureLayout}
                onChange={(e) =>
                  updateSettings({
                    scriptureLayout: e.target.value as 'fullscreen' | 'lower-third'
                  })
                }
                className="bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded px-xs py-[2px] text-[10px] outline-none cursor-pointer"
              >
                <option value="fullscreen">Full Screen</option>
                <option value="lower-third">Lower Third</option>
              </select>
            </div>

            {/* Font */}
            <div className="flex flex-col gap-[2px]">
              <label className="text-[9px] uppercase tracking-wider font-bold text-text-muted">
                Font Family
              </label>
              <select
                value={scriptureFont}
                onChange={(e) =>
                  updateSettings({
                    scriptureFont: e.target.value as
                      | 'sans'
                      | 'serif'
                      | 'mono'
                      | 'outfit'
                      | 'playfair'
                  })
                }
                className="bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded px-xs py-[2px] text-[10px] outline-none cursor-pointer"
              >
                <option value="sans">Sans-Serif</option>
                <option value="serif">Serif</option>
                <option value="mono">Monospace</option>
                <option value="outfit">Outfit</option>
                <option value="playfair">Playfair Display</option>
              </select>
            </div>

            {/* Background */}
            <div className="flex flex-col gap-[2px]">
              <label className="text-[9px] uppercase tracking-wider font-bold text-text-muted">
                Background
              </label>
              <select
                value={scriptureBackground}
                onChange={(e) =>
                  updateSettings({
                    scriptureBackground: e.target.value as 'theme' | 'black' | 'green'
                  })
                }
                className="bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded px-xs py-[2px] text-[10px] outline-none cursor-pointer"
              >
                <option value="theme">Theme Gradient</option>
                <option value="black">Solid Black</option>
                <option value="green">Chroma Key Green</option>
              </select>
            </div>

            {/* Verse Layout */}
            <div className="flex flex-col gap-[2px]">
              <label className="text-[9px] uppercase tracking-wider font-bold text-text-muted">
                Verse Mode
              </label>
              <select
                value={scriptureVerseLayout}
                onChange={(e) =>
                  updateSettings({
                    scriptureVerseLayout: e.target.value as 'per-verse' | 'continuous'
                  })
                }
                className="bg-background border border-border-subtle hover:border-border-strong text-text-primary rounded px-xs py-[2px] text-[10px] outline-none cursor-pointer"
              >
                <option value="per-verse">One Verse per Slide</option>
                <option value="continuous">Continuous Paragraph</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Main Scripture Text Viewer */}
      <div className="flex-1 overflow-y-auto p-md scrollbar-thin">
        <div className="grid grid-cols-2 gap-x-lg gap-y-sm">
          {/* Column 1 */}
          <div className="flex flex-col gap-sm">
            {column1.map((v) => {
              const slideId = `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-${v.verse}`
              const isSelected =
                scriptureVerseLayout === 'continuous'
                  ? activeSlideId ===
                    `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-continuous`
                  : activeSlideId === slideId
              return (
                <div
                  key={v.id}
                  onClick={() => handleVerseClick(v)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-background border-action-primary text-text-primary font-semibold shadow-xs'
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
              const isSelected =
                scriptureVerseLayout === 'continuous'
                  ? activeSlideId ===
                    `scripture-${v.translationId}-${v.bookNumber}-${v.chapter}-continuous`
                  : activeSlideId === slideId
              return (
                <div
                  key={v.id}
                  onClick={() => handleVerseClick(v)}
                  className={`p-xs rounded text-[11px] leading-relaxed cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-background border-action-primary text-text-primary font-semibold shadow-xs'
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
