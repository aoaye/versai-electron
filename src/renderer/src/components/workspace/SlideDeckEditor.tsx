import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
  Plus,
  Trash,
  Copy,
  ArrowUp,
  ArrowDown,
  FloppyDisk,
  X,
  Image,
  TextT,
  FileImage
} from '@phosphor-icons/react'
import { SlideInfo, ProjectSlide } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import {
  createPasteCommand,
  imageClipboardPayload,
  parseDeckClipboard,
  projectNativeDeckForPresentation,
  serializeNativeDeckEnvelope,
  stableUuid,
  syncEditorSlidesIntoDocument,
  withEditorSlideDefaults,
  type DeckCommand
} from '../../../../shared/slideDocuments'
import { useToast } from '../ui/Toast'
import {
  Button,
  Checkbox,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '../ui'
import { duplicateSlide, moveSlide } from '../../utils/slideListOps'
import { parseSlideDeckContent } from '../../utils/parseSlideDeckContent'
import { useDeckEditorHistory } from '../../hooks/useDeckEditorHistory'
import { isTextEntryTarget, useKeyboardScope, type KeyboardScopeHandlers } from '../../keyboard'

export interface SlideDeckEditorProps {
  deck: SlideInfo
  onSave: (deckId: string, title: string, content: string) => Promise<void>
  onClose: () => void
  onDirtyChange?: (dirty: boolean) => void
}

const BG_PRESETS = [
  { name: 'Black', value: '#000000' },
  { name: 'Charcoal', value: '#1e293b' },
  { name: 'Deep Navy', value: '#1e3a8a' },
  { name: 'Dark Maroon', value: '#7c2d12' },
  { name: 'Forest Green', value: '#14532d' }
]

const TEXT_COLOR_PRESETS = [
  { name: 'White', value: '#ffffff' },
  { name: 'Black', value: '#000000' },
  { name: 'Soft Gray', value: '#e2e8f0' },
  { name: 'Gold', value: '#fbbf24' },
  { name: 'Sky', value: '#7dd3fc' }
]

export const SlideDeckEditor: React.FC<SlideDeckEditorProps> = ({
  deck,
  onSave,
  onClose,
  onDirtyChange
}) => {
  const { toast } = useToast()

  const [initialDeck] = useState(() =>
    parseSlideDeckContent(deck.content, {
      emptyFallback: { id: `slide-${Date.now()}-1`, text: 'Slide 1 Content' }
    })
  )
  const [initialDocument] = useState(() =>
    syncEditorSlidesIntoDocument(withEditorSlideDefaults(initialDeck.slides), initialDeck.document)
  )
  const history = useDeckEditorHistory(initialDocument)
  const lastSlideTextSelectionRef = useRef('0:0')
  const slides = useMemo(
    () => withEditorSlideDefaults(projectNativeDeckForPresentation(history.document)),
    [history.document]
  )
  const [title, setTitle] = useState(deck.title)
  const [savedTitle, setSavedTitle] = useState(deck.title)
  const [storedSelectedSlideId, setSelectedSlideId] = useState<string>(
    () => initialDeck.slides[0]?.id || ''
  )
  const [loop, setLoop] = useState<boolean>(initialDeck.loop)
  const [savedLoop, setSavedLoop] = useState(initialDeck.loop)
  const isDirty = history.isDirty || title !== savedTitle || loop !== savedLoop

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  useEffect(() => {
    if (initialDeck.compatibility && !initialDeck.compatibility.ok) {
      toast(initialDeck.compatibility.message, 'danger')
    }
    // Only on mount for this deck open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectedSlideId = slides.some((slide) => slide.id === storedSelectedSlideId)
    ? storedSelectedSlideId
    : slides[0]?.id || ''
  const activeSlide = slides.find((slide) => slide.id === selectedSlideId)

  const updateActiveSlide = useCallback(
    (fields: Partial<Omit<ProjectSlide, 'id'>>, typingSelectionKey?: string): void => {
      if (!activeSlide) return
      const projected = slides.map((slide) =>
        slide.id === activeSlide.id ? { ...slide, ...fields } : slide
      )
      const nextDocument = syncEditorSlidesIntoDocument(projected, history.document)
      const nextSlide = nextDocument.slides.find((slide) => slide.id === activeSlide.id)
      if (!nextSlide) return
      history.dispatch(
        { type: 'updateSlide', slideId: activeSlide.id, slide: nextSlide },
        typingSelectionKey === undefined
          ? undefined
          : {
              typing: {
                elementId: `${activeSlide.id}:primary-text`,
                selectionKey: typingSelectionKey
              }
            }
      )
    },
    [activeSlide, history, slides]
  )

  const applyFieldsToAllSlides = (fields: Partial<Omit<ProjectSlide, 'id' | 'text'>>): void => {
    const projected = slides.map((slide) => ({ ...slide, ...fields }))
    const nextDocument = syncEditorSlidesIntoDocument(projected, history.document)
    const commands: DeckCommand[] = nextDocument.slides.map((slide) => ({
      type: 'updateSlide',
      slideId: slide.id,
      slide
    }))
    history.dispatch({ type: 'compound', commands })
    toast('Applied to all slides', 'success')
  }

  // Slide CRUD Actions
  const handleAddSlide = (): void => {
    const newId = stableUuid(`deck-editor:add:${Date.now()}:${Math.random()}`)
    const newSlide: ProjectSlide = {
      id: newId,
      text: `Slide ${slides.length + 1} Content`,
      layout: 'text-only',
      textColor: '#ffffff',
      backgroundType: 'color',
      backgroundColor: '#000000',
      transition: 'fade',
      duration: 0
    }
    const nextDocument = syncEditorSlidesIntoDocument([...slides, newSlide], history.document)
    const nativeSlide = nextDocument.slides.find((slide) => slide.id === newId)
    if (!nativeSlide) return
    history.dispatch({ type: 'insertSlide', slide: nativeSlide, index: slides.length })
    setSelectedSlideId(newId)
    toast('Added new slide', 'success')
  }

  const handleDuplicateSlide = (slide: ProjectSlide, e: React.MouseEvent): void => {
    e.stopPropagation()
    const newId = stableUuid(`deck-editor:duplicate:${Date.now()}:${Math.random()}`)
    const updated = duplicateSlide(slides, slide, newId)

    const nextDocument = syncEditorSlidesIntoDocument(updated, history.document)
    const nativeSlide = nextDocument.slides.find((candidate) => candidate.id === newId)
    if (!nativeSlide) return
    history.dispatch({
      type: 'insertSlide',
      slide: nativeSlide,
      index: updated.findIndex((candidate) => candidate.id === newId)
    })
    setSelectedSlideId(newId)
    toast('Duplicated slide', 'success')
  }

  const handleDeleteSlide = (id: string, e: React.MouseEvent): void => {
    e.stopPropagation()
    if (slides.length <= 1) {
      toast('Decks must have at least one slide', 'danger')
      return
    }

    const updated = slides.filter((s) => s.id !== id)
    history.dispatch({ type: 'removeSlide', slideId: id })

    if (selectedSlideId === id) {
      const deletedIndex = slides.findIndex((s) => s.id === id)
      const nextActiveIndex = deletedIndex === 0 ? 0 : deletedIndex - 1
      setSelectedSlideId(updated[nextActiveIndex]?.id || '')
    }
    toast('Deleted slide', 'success')
  }

  const handleMoveSlide = (id: string, direction: 'up' | 'down', e: React.MouseEvent): void => {
    e.stopPropagation()
    const updated = moveSlide(slides, id, direction)
    if (updated === slides) return
    history.dispatch({
      type: 'reorderSlide',
      slideId: id,
      toIndex: updated.findIndex((slide) => slide.id === id)
    })
  }

  const handlePaste = useCallback(async (): Promise<void> => {
    if (!selectedSlideId || !navigator.clipboard?.readText) return
    try {
      const text = await navigator.clipboard.readText()
      const assetExists = (path: string): boolean => path.trim().length > 0
      const internal = parseDeckClipboard(text, { assetExists })
      if (internal.ok) {
        const command = createPasteCommand(internal.value, selectedSlideId)
        history.dispatch(command)
        if (command.type === 'pasteSlides' && command.slides[0]) {
          setSelectedSlideId(command.slides[0].id)
        }
        return
      }
      if (internal.code === 'missing_asset') {
        toast(internal.message, 'danger')
        return
      }
      if (text.trimStart().startsWith('{')) {
        toast(internal.message, 'danger')
        return
      }
      if (!text) return
      const trimmed = text.trim()
      if (/\.(png|jpe?g|gif|svg|webp)$/i.test(trimmed)) {
        if (!assetExists(trimmed)) {
          toast('Clipboard asset is unavailable', 'danger')
          return
        }
        history.dispatch(createPasteCommand(imageClipboardPayload(trimmed), selectedSlideId))
        return
      }
      // Plain text is visible in the current editor as slide text, not as a free element.
      updateActiveSlide({ text })
    } catch (err) {
      console.error('Failed to paste deck content:', err)
      toast('Unable to read clipboard content', 'danger')
    }
  }, [history, selectedSlideId, toast, updateActiveSlide])

  const keyboardHandlers = useMemo<KeyboardScopeHandlers>(
    () => ({
      'Ctrl+Z': (event) => {
        const target = event.target as HTMLElement | null
        // Deck title is local React state, not document history — keep browser undo there.
        if (target?.closest('[data-deck-meta="title"]')) return false
        history.undo()
        return true
      },
      'Ctrl+Shift+Z': (event) => {
        const target = event.target as HTMLElement | null
        if (target?.closest('[data-deck-meta="title"]')) return false
        history.redo()
        return true
      },
      'Ctrl+Y': (event) => {
        const target = event.target as HTMLElement | null
        if (target?.closest('[data-deck-meta="title"]')) return false
        history.redo()
        return true
      },
      'Ctrl+V': (event) => {
        if (isTextEntryTarget(event.target)) return false
        void handlePaste()
        return true
      }
    }),
    [handlePaste, history]
  )
  const deckEditorScope = useKeyboardScope('deck-editor', keyboardHandlers)

  // Image browsing via main process dialogue
  const handleBrowseImage = async (): Promise<void> => {
    try {
      const res = await window.api.fs.selectFile([
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg'] }
      ])
      if (res.success && res.data) {
        updateActiveSlide({ imagePath: res.data })
      }
    } catch (err) {
      console.error('Failed to browse slide image:', err)
      toast('Failed to select file', 'danger')
    }
  }

  const handleBrowseBackground = async (): Promise<void> => {
    try {
      const res = await window.api.fs.selectFile([
        {
          name: 'Media Backgrounds (Images & Videos)',
          extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'mp4', 'webm', 'mov', 'avi']
        }
      ])
      if (res.success && res.data) {
        const isVideo = /\.(mp4|webm|mov|avi)$/i.test(res.data)
        updateActiveSlide({
          backgroundImage: res.data,
          backgroundType: isVideo ? 'video' : 'image'
        })
      }
    } catch (err) {
      console.error('Failed to browse background media:', err)
      toast('Failed to select file', 'danger')
    }
  }

  const handleSave = async (): Promise<void> => {
    if (!title.trim()) {
      toast('Slide deck title cannot be empty', 'danger')
      return
    }

    const payload = serializeNativeDeckEnvelope(history.document, loop)

    try {
      await onSave(deck.id, title.trim(), payload)
      history.saveRevision()
      setSavedTitle(title.trim())
      setTitle(title.trim())
      setSavedLoop(loop)
    } catch (err) {
      console.error('Failed to save slide deck:', err)
    }
  }

  const handleClose = (): void => {
    if (isDirty) {
      const confirm = window.confirm('You have unsaved changes. Are you sure you want to close?')
      if (!confirm) return
    }
    onClose()
  }

  return (
    <div
      {...deckEditorScope}
      className="flex flex-col h-full bg-background select-none overflow-hidden border border-border-subtle rounded-md"
    >
      {/* Top Header */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-md">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Slide Deck Editor
          </span>
          <div className="w-60">
            <Input
              type="text"
              data-deck-meta="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-auto min-h-0 bg-background border border-border-subtle hover:border-border focus:border-action-primary rounded px-sm py-[2px] text-xs font-bold text-text-primary focus:outline-none transition-all"
              placeholder="Enter deck title..."
            />
          </div>
        </div>
        <div className="flex items-center gap-xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSave}
            disabled={!isDirty}
            className={`h-auto min-h-0 [&_svg]:size-[unset] flex items-center gap-2xs px-md py-xs text-[10px] font-bold uppercase rounded-md border-0 cursor-pointer transition-all duration-fast select-none ${
              isDirty
                ? 'bg-action-primary hover:bg-action-primary-hover active:scale-95 text-white shadow-sm'
                : 'bg-background-secondary text-text-muted cursor-not-allowed'
            }`}
          >
            <FloppyDisk size={12} weight="bold" />
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClose}
            className="h-auto min-h-0 [&_svg]:size-[unset] flex items-center gap-2xs px-md py-xs text-[10px] font-bold uppercase rounded-md bg-background-secondary hover:bg-background border-0 text-text-primary cursor-pointer active:scale-95 transition-all duration-fast select-none border border-border-subtle"
          >
            <X size={12} weight="bold" />
            Close
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left column: Slide thumbnails */}
        <div className="w-56 border-r border-border-subtle bg-background-elevated/40 flex flex-col overflow-hidden">
          <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/20 flex items-center justify-between shrink-0">
            <span className="text-[10px] font-bold text-text-secondary uppercase">Slides</span>
            <span className="text-[10px] text-text-muted font-mono">{slides.length} Slides</span>
          </div>

          <div className="flex-1 overflow-y-auto p-sm flex flex-col gap-sm scrollbar-thin">
            {slides.map((slide, idx) => {
              const isSelected = slide.id === selectedSlideId
              return (
                <div
                  key={slide.id}
                  onClick={() => setSelectedSlideId(slide.id)}
                  className={`w-full aspect-video border rounded p-xs flex flex-col justify-between cursor-pointer transition-all relative select-none group/card ${
                    isSelected
                      ? 'border-action-primary bg-background shadow-sm ring-1 ring-action-primary/30'
                      : 'border-border-subtle bg-background/50 hover:bg-background hover:border-border'
                  }`}
                >
                  <div className="flex-1 flex items-center justify-center p-2xs overflow-hidden">
                    {slide.layout === 'image-only' ? (
                      <div className="text-[10px] text-text-muted flex items-center gap-3xs">
                        <FileImage size={12} /> Image
                      </div>
                    ) : (
                      <span className="text-[7px] text-text-secondary font-semibold text-center line-clamp-3 select-none pointer-events-none break-all">
                        {slide.text}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between items-center text-[7px] text-text-muted font-mono pt-2xs border-t border-border-subtle/40">
                    <span>Slide {idx + 1}</span>
                    <div className="flex gap-2xs opacity-0 group-hover/card:opacity-100 transition-opacity">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={(e) => handleMoveSlide(slide.id, 'up', e)}
                        disabled={idx === 0}
                        className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp size={8} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={(e) => handleMoveSlide(slide.id, 'down', e)}
                        disabled={idx === slides.length - 1}
                        className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown size={8} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={(e) => handleDuplicateSlide(slide, e)}
                        className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-action-primary border-0 bg-transparent cursor-pointer"
                        title="Duplicate"
                      >
                        <Copy size={8} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={(e) => handleDeleteSlide(slide.id, e)}
                        className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-status-danger border-0 bg-transparent cursor-pointer"
                        title="Delete"
                      >
                        <Trash size={8} />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="p-sm border-t border-border-subtle shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleAddSlide}
              className="h-auto min-h-0 [&_svg]:size-[unset] w-full flex items-center justify-center gap-xs py-sm bg-action-primary/10 hover:bg-action-primary/20 text-action-primary text-[10px] font-bold uppercase rounded border-0 cursor-pointer active:scale-95 transition-all duration-fast select-none"
            >
              <Plus size={12} weight="bold" />
              Add Slide
            </Button>
          </div>
        </div>

        {/* Center Panel: Preview & Content form */}
        <div className="flex-1 bg-background-secondary/10 overflow-y-auto p-lg flex flex-col items-center gap-lg select-none">
          {activeSlide ? (
            <>
              {/* Aspect Ratio Slide Preview Container */}
              <div
                className="max-w-[500px] w-full aspect-video shadow-md rounded border border-border overflow-hidden relative flex items-center justify-center p-md text-center transition-all"
                style={{
                  backgroundColor:
                    activeSlide.backgroundType === 'color'
                      ? activeSlide.backgroundColor || '#000000'
                      : '#000000',
                  backgroundImage:
                    (activeSlide.backgroundType === 'image' ||
                      activeSlide.backgroundType === 'video') &&
                    activeSlide.backgroundImage &&
                    !/\.(mp4|webm|mov|avi)$/i.test(activeSlide.backgroundImage)
                      ? `url(${toLocalFileUrl(activeSlide.backgroundImage)})`
                      : 'none',
                  backgroundSize: 'cover',
                  backgroundPosition: 'center'
                }}
              >
                {/* Video Loop Background Preview */}
                {(activeSlide.backgroundType === 'image' ||
                  activeSlide.backgroundType === 'video') &&
                  activeSlide.backgroundImage &&
                  /\.(mp4|webm|mov|avi)$/i.test(activeSlide.backgroundImage) && (
                    <video
                      src={toLocalFileUrl(activeSlide.backgroundImage)}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="absolute inset-0 z-0 w-full h-full object-cover pointer-events-none"
                    />
                  )}
                {/* Layout Preset Preview Renders */}
                {activeSlide.layout === 'image-only' ? (
                  activeSlide.imagePath ? (
                    <img
                      src={toLocalFileUrl(activeSlide.imagePath)}
                      alt="Slide graphic"
                      className="max-h-full max-w-full object-contain pointer-events-none"
                    />
                  ) : (
                    <div className="text-[10px] text-text-muted flex flex-col items-center gap-xs">
                      <FileImage size={24} />
                      <span>No Image Selected</span>
                    </div>
                  )
                ) : activeSlide.layout === 'split-horizontal' ? (
                  <div className="w-full h-full flex flex-row items-center gap-md">
                    <div
                      className="flex-1 text-[11px] font-bold whitespace-pre-line text-left leading-normal break-all"
                      style={{ color: activeSlide.textColor || '#ffffff' }}
                    >
                      {activeSlide.text || 'Slide text here...'}
                    </div>
                    <div className="w-[45%] h-full flex items-center justify-center">
                      {activeSlide.imagePath ? (
                        <img
                          src={toLocalFileUrl(activeSlide.imagePath)}
                          alt="Slide graphic"
                          className="max-h-[90%] max-w-full object-contain pointer-events-none"
                        />
                      ) : (
                        <div className="h-full w-full border border-dashed border-white/20 rounded flex flex-col items-center justify-center gap-2xs text-[8px] text-white/40">
                          <FileImage size={16} />
                          <span>No Image</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : activeSlide.layout === 'split-vertical' ? (
                  <div className="w-full h-full flex flex-col items-center gap-xs">
                    <div
                      className="flex-1 text-[11px] font-bold whitespace-pre-line text-center leading-normal break-all pt-2xs"
                      style={{ color: activeSlide.textColor || '#ffffff' }}
                    >
                      {activeSlide.text || 'Slide text here...'}
                    </div>
                    <div className="w-full h-[55%] flex items-center justify-center pb-2xs">
                      {activeSlide.imagePath ? (
                        <img
                          src={toLocalFileUrl(activeSlide.imagePath)}
                          alt="Slide graphic"
                          className="max-h-full max-w-[90%] object-contain pointer-events-none"
                        />
                      ) : (
                        <div className="h-full w-full border border-dashed border-white/20 rounded flex flex-col items-center justify-center gap-2xs text-[8px] text-white/40">
                          <FileImage size={14} />
                          <span>No Image</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : activeSlide.layout === 'lower-third' ? (
                  <div className="absolute bottom-sm left-sm right-sm bg-black/75 backdrop-blur-xs p-xs rounded border border-white/10 text-center flex flex-col items-center">
                    <span
                      className="text-[10px] font-semibold leading-normal max-w-[90%]"
                      style={{ color: activeSlide.textColor || '#ffffff' }}
                    >
                      {activeSlide.text || 'Slide text here...'}
                    </span>
                  </div>
                ) : (
                  // text-only (default)
                  <span
                    className="text-[13px] font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line max-w-[90%] break-all"
                    style={{ color: activeSlide.textColor || '#ffffff' }}
                  >
                    {activeSlide.text || 'Slide text here...'}
                  </span>
                )}
              </div>

              {/* Edit Properties Form */}
              <div className="max-w-[500px] w-full bg-background border border-border-subtle p-md rounded-md flex flex-col gap-md">
                {/* 1. Slide Text */}
                <div className="flex flex-col gap-2xs">
                  <label className="text-[10px] font-bold text-text-secondary uppercase">
                    Slide Text
                  </label>
                  <Textarea
                    value={activeSlide.text}
                    onChange={(e) => {
                      const target = e.target
                      lastSlideTextSelectionRef.current = `${target.selectionStart ?? 0}:${target.selectionEnd ?? 0}`
                      updateActiveSlide({ text: target.value }, 'slide-text')
                    }}
                    onSelect={(e) => {
                      const target = e.currentTarget
                      const key = `${target.selectionStart ?? 0}:${target.selectionEnd ?? 0}`
                      if (key !== lastSlideTextSelectionRef.current) {
                        lastSlideTextSelectionRef.current = key
                        history.breakTypingCoalescing()
                      }
                    }}
                    onBlur={history.breakTypingCoalescing}
                    className="w-full h-24 min-h-24 bg-background-elevated border border-border rounded p-sm text-xs text-text-primary focus:outline-none focus:border-action-primary resize-y"
                    placeholder="Enter slide lyrics, notice, or scriptural text..."
                  />
                  <div className="flex flex-col gap-2xs mt-2xs">
                    <label className="text-[10px] font-bold text-text-secondary uppercase">
                      Text Color
                    </label>
                    <div className="flex items-center gap-xs">
                      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color input */}
                      <input
                        type="color"
                        value={activeSlide.textColor || '#ffffff'}
                        onChange={(e) => updateActiveSlide({ textColor: e.target.value })}
                        className="h-7 w-12 border border-border bg-transparent p-0 rounded cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-text-secondary">
                        {activeSlide.textColor || '#ffffff'}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          applyFieldsToAllSlides({ textColor: activeSlide.textColor || '#ffffff' })
                        }
                        className="h-auto min-h-0 [&_svg]:size-[unset] ml-auto px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                      >
                        Apply to all
                      </Button>
                    </div>
                    <div className="grid grid-cols-5 gap-3xs">
                      {TEXT_COLOR_PRESETS.map((preset) => (
                        <Button
                          key={preset.value}
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updateActiveSlide({ textColor: preset.value })}
                          className="h-5 min-h-0 [&_svg]:size-[unset] rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90"
                          style={{ backgroundColor: preset.value }}
                          title={preset.name}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* 2. Layout Selection */}
                <div className="flex flex-col gap-2xs">
                  <label className="text-[10px] font-bold text-text-secondary uppercase">
                    Layout Preset
                  </label>
                  <div className="grid grid-cols-5 gap-2xs">
                    {(
                      [
                        { id: 'text-only', label: 'Text Only', icon: <TextT size={12} /> },
                        { id: 'image-only', label: 'Image Only', icon: <Image size={12} /> },
                        {
                          id: 'split-horizontal',
                          label: 'Split Horiz',
                          icon: <span className="text-[10px] font-bold font-mono">◧</span>
                        },
                        {
                          id: 'split-vertical',
                          label: 'Split Vert',
                          icon: <span className="text-[10px] font-bold font-mono">◰</span>
                        },
                        {
                          id: 'lower-third',
                          label: 'Lower 3rd',
                          icon: (
                            <span className="text-[9px] font-bold border-b border-text-primary px-[1px]">
                              L3
                            </span>
                          )
                        }
                      ] as const
                    ).map((l) => (
                      <Button
                        key={l.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => updateActiveSlide({ layout: l.id })}
                        className={`h-auto min-h-0 [&_svg]:size-[unset] flex flex-col items-center justify-center py-sm gap-3xs border rounded text-[9px] font-semibold cursor-pointer select-none active:scale-95 transition-all ${
                          activeSlide.layout === l.id
                            ? 'border-action-primary bg-action-primary/10 text-action-primary'
                            : 'border-border bg-background-secondary/20 text-text-secondary hover:text-text-primary hover:border-border-strong'
                        }`}
                      >
                        {l.icon}
                        <span>{l.label}</span>
                      </Button>
                    ))}
                  </div>
                </div>

                {/* 3. Image Link selector */}
                {activeSlide.layout !== 'text-only' && activeSlide.layout !== 'lower-third' && (
                  <div className="flex flex-col gap-2xs">
                    <div className="flex items-center justify-between gap-xs">
                      <label className="text-[10px] font-bold text-text-secondary uppercase">
                        Slide Graphic Asset (QR, Flyer)
                      </label>
                      {activeSlide.imagePath && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            applyFieldsToAllSlides({ imagePath: activeSlide.imagePath })
                          }
                          className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                        >
                          Apply to all
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-xs">
                      <div className="flex-1 min-w-0">
                        <Input
                          type="text"
                          value={activeSlide.imagePath || ''}
                          readOnly
                          placeholder="No graphic asset loaded"
                          className="h-auto min-h-0 bg-background-secondary/35 border border-border rounded px-sm py-[5px] text-[10px] text-text-muted focus:outline-none truncate"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleBrowseImage}
                        className="h-auto min-h-0 [&_svg]:size-[unset] px-md py-[5px] bg-background-secondary border border-border hover:bg-background rounded text-[10px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                      >
                        Browse
                      </Button>
                      {activeSlide.imagePath && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updateActiveSlide({ imagePath: undefined })}
                          className="h-auto min-h-0 [&_svg]:size-[unset] text-status-danger hover:underline text-[10px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-text-muted">
              <span>Select or add a slide to start editing</span>
            </div>
          )}
        </div>

        {/* Right column: Slide properties sidebar */}
        <div className="w-56 border-l border-border-subtle bg-background-elevated/40 flex flex-col overflow-y-auto">
          <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/20 shrink-0">
            <span className="text-[10px] font-bold text-text-secondary uppercase">Properties</span>
          </div>

          {/* Deck properties */}
          <div className="p-md border-b border-border-subtle flex flex-col gap-xs shrink-0 bg-background-secondary/10">
            <span className="text-[10px] font-bold text-text-secondary uppercase">
              Deck Settings
            </span>
            <label className="flex items-center gap-xs cursor-pointer select-none text-xs text-text-primary mt-3xs font-semibold">
              <Checkbox
                checked={loop}
                onCheckedChange={(checked) => setLoop(checked === true)}
                className="h-3.5 w-3.5 rounded border-border bg-background focus:ring-action-primary text-action-primary cursor-pointer"
              />
              <span>Loop Presentation</span>
            </label>
            <span className="text-[8px] text-text-muted leading-tight mt-3xs">
              When enabled, the presentation loops back to the first slide automatically.
            </span>
          </div>

          {activeSlide ? (
            <div className="p-md flex flex-col gap-lg">
              {/* Background Color/Image controls */}
              <div className="flex flex-col gap-xs">
                <div className="flex items-center justify-between gap-xs">
                  <span className="text-[10px] font-bold text-text-secondary uppercase">
                    Background
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      applyFieldsToAllSlides({
                        backgroundType: activeSlide.backgroundType,
                        backgroundColor: activeSlide.backgroundColor,
                        backgroundImage: activeSlide.backgroundImage
                      })
                    }
                    className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                  >
                    Apply to all
                  </Button>
                </div>
                <Select
                  value={activeSlide.backgroundType || 'none'}
                  onValueChange={(value) =>
                    updateActiveSlide({
                      backgroundType: value as 'color' | 'image' | 'video' | 'none'
                    })
                  }
                >
                  <SelectTrigger
                    className="w-full h-auto min-h-0 bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                    aria-label="Background type"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No custom background</SelectItem>
                    <SelectItem value="color">Solid color</SelectItem>
                    <SelectItem value="image">Custom image</SelectItem>
                    <SelectItem value="video">Motion / Video loop</SelectItem>
                  </SelectContent>
                </Select>

                {activeSlide.backgroundType === 'color' && (
                  <div className="flex flex-col gap-2xs mt-2xs">
                    <div className="flex items-center gap-xs">
                      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color input */}
                      <input
                        type="color"
                        value={activeSlide.backgroundColor || '#000000'}
                        onChange={(e) => updateActiveSlide({ backgroundColor: e.target.value })}
                        className="h-7 w-12 border border-border bg-transparent p-0 rounded cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-text-secondary">
                        {activeSlide.backgroundColor || '#000000'}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-3xs mt-3xs">
                      {BG_PRESETS.map((preset) => (
                        <Button
                          key={preset.value}
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updateActiveSlide({ backgroundColor: preset.value })}
                          className="h-5 min-h-0 [&_svg]:size-[unset] rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90"
                          style={{ backgroundColor: preset.value }}
                          title={preset.name}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {(activeSlide.backgroundType === 'image' ||
                  activeSlide.backgroundType === 'video') && (
                  <div className="flex flex-col gap-2xs mt-2xs">
                    <Input
                      type="text"
                      value={activeSlide.backgroundImage || ''}
                      readOnly
                      placeholder="No media file selected"
                      className="h-auto min-h-0 w-full bg-background-secondary/35 border border-border rounded px-xs py-xs text-[9px] text-text-muted focus:outline-none truncate"
                    />
                    <div className="flex justify-between items-center gap-xs mt-3xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleBrowseBackground}
                        className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-2xs bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                      >
                        Browse File
                      </Button>
                      {activeSlide.backgroundImage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => updateActiveSlide({ backgroundImage: undefined })}
                          className="h-auto min-h-0 [&_svg]:size-[unset] text-status-danger hover:underline text-[9px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Timing settings */}
              <div className="flex flex-col gap-xs">
                <span className="text-[10px] font-bold text-text-secondary uppercase">
                  Timer / Advanced
                </span>
                <div className="flex flex-col gap-3xs">
                  <label className="text-[9px] text-text-secondary font-semibold">
                    Auto-Advance (seconds)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="600"
                    value={activeSlide.duration || 0}
                    onChange={(e) =>
                      updateActiveSlide({ duration: Math.max(0, parseInt(e.target.value) || 0) })
                    }
                    className="h-auto min-h-0 w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
                    placeholder="0 = manual"
                  />
                  <span className="text-[8px] text-text-muted leading-tight">
                    Set to 0 to advance manually, or set duration to auto-advance during live loops.
                  </span>
                </div>
              </div>

              {/* Transition settings */}
              <div className="flex flex-col gap-xs">
                <span className="text-[10px] font-bold text-text-secondary uppercase">
                  Transition
                </span>
                <Select
                  value={activeSlide.transition || 'fade'}
                  onValueChange={(value) =>
                    updateActiveSlide({ transition: value as 'cut' | 'fade' })
                  }
                >
                  <SelectTrigger
                    className="w-full h-auto min-h-0 bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                    aria-label="Transition"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fade">Fade (Dissolve)</SelectItem>
                    <SelectItem value="cut">Cut (Instant)</SelectItem>
                  </SelectContent>
                </Select>

                {activeSlide.transition !== 'cut' && (
                  <div className="flex flex-col gap-3xs mt-2xs">
                    <div className="flex justify-between items-center text-[9px] text-text-secondary font-semibold">
                      <span>Transition Speed (ms)</span>
                      <span className="font-mono text-text-muted">
                        {activeSlide.transitionDuration ?? 300}ms
                      </span>
                    </div>
                    {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range for transition duration */}
                    <input
                      type="range"
                      min="100"
                      max="3000"
                      step="50"
                      value={activeSlide.transitionDuration ?? 300}
                      onChange={(e) =>
                        updateActiveSlide({ transitionDuration: parseInt(e.target.value) || 300 })
                      }
                      className="w-full h-1 bg-border rounded-lg appearance-none cursor-pointer accent-action-primary"
                    />
                    <Input
                      type="number"
                      min="100"
                      max="3000"
                      step="50"
                      value={activeSlide.transitionDuration ?? 300}
                      onChange={(e) =>
                        updateActiveSlide({
                          transitionDuration: Math.max(0, parseInt(e.target.value) || 0)
                        })
                      }
                      className="h-auto min-h-0 w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
                      placeholder="300 ms"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-md text-center text-text-muted text-[10px]">
              No slide properties active
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
