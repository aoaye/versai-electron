import React, { useState, useEffect } from 'react'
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
import { SlideInfo } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { Slide } from './SlideEditor'
import { useToast } from '../ui/Toast'

export interface SlideDeckEditorProps {
  deck: SlideInfo
  onSave: (deckId: string, title: string, content: string) => Promise<void>
  onClose: () => void
  onDirtyChange?: (dirty: boolean) => void
}

const getInitialSlides = (content?: string): Slide[] => {
  let parsed: Slide[] = []
  if (content) {
    try {
      const data = JSON.parse(content)
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        parsed = data.slides || []
      } else if (Array.isArray(data)) {
        parsed = data
      }
    } catch (e) {
      console.error('Failed to parse slide content:', e)
    }
  }

  if (parsed.length === 0) {
    parsed = [{ id: `slide-${Date.now()}-1`, text: 'Slide 1 Content' }]
  }

  return parsed.map((slide) => ({
    layout: 'text-only' as const,
    textColor: '#ffffff',
    backgroundType: 'color' as const,
    backgroundColor: '#000000',
    transition: 'fade' as const,
    duration: 0,
    ...slide
  }))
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

  // Parsing slides from content
  const [slides, setSlides] = useState<Slide[]>(() => getInitialSlides(deck.content || undefined))
  const [title, setTitle] = useState(deck.title)
  const [selectedSlideId, setSelectedSlideId] = useState<string>(() => {
    const initial = getInitialSlides(deck.content || undefined)
    return initial[0]?.id || ''
  })
  const [isDirty, setIsDirty] = useState(false)

  const [loop, setLoop] = useState<boolean>(() => {
    if (deck.content) {
      try {
        const data = JSON.parse(deck.content)
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          return data.loop !== undefined ? data.loop : true
        }
      } catch (e) {
        console.error('Failed to parse loop setting:', e)
      }
    }
    return true
  })

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const activeSlide = slides.find((s) => s.id === selectedSlideId) || slides[0]

  const updateActiveSlide = (fields: Partial<Omit<Slide, 'id'>>): void => {
    if (!activeSlide) return
    setSlides(slides.map((s) => (s.id === activeSlide.id ? { ...s, ...fields } : s)))
    setIsDirty(true)
  }

  const applyFieldsToAllSlides = (fields: Partial<Omit<Slide, 'id' | 'text'>>): void => {
    setSlides(slides.map((s) => ({ ...s, ...fields })))
    setIsDirty(true)
    toast('Applied to all slides', 'success')
  }

  // Slide CRUD Actions
  const handleAddSlide = (): void => {
    const newId = `slide-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const newSlide: Slide = {
      id: newId,
      text: `Slide ${slides.length + 1} Content`,
      layout: 'text-only',
      textColor: '#ffffff',
      backgroundType: 'color',
      backgroundColor: '#000000',
      transition: 'fade',
      duration: 0
    }
    setSlides([...slides, newSlide])
    setSelectedSlideId(newId)
    setIsDirty(true)
    toast('Added new slide', 'success')
  }

  const handleDuplicateSlide = (slide: Slide, e: React.MouseEvent): void => {
    e.stopPropagation()
    const newId = `slide-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const duplicated: Slide = {
      ...slide,
      id: newId
    }

    const index = slides.findIndex((s) => s.id === slide.id)
    const updated = [...slides]
    updated.splice(index + 1, 0, duplicated)

    setSlides(updated)
    setSelectedSlideId(newId)
    setIsDirty(true)
    toast('Duplicated slide', 'success')
  }

  const handleDeleteSlide = (id: string, e: React.MouseEvent): void => {
    e.stopPropagation()
    if (slides.length <= 1) {
      toast('Decks must have at least one slide', 'danger')
      return
    }

    const updated = slides.filter((s) => s.id !== id)
    setSlides(updated)

    if (selectedSlideId === id) {
      const deletedIndex = slides.findIndex((s) => s.id === id)
      const nextActiveIndex = deletedIndex === 0 ? 0 : deletedIndex - 1
      setSelectedSlideId(updated[nextActiveIndex]?.id || '')
    }
    setIsDirty(true)
    toast('Deleted slide', 'success')
  }

  const handleMoveSlide = (id: string, direction: 'up' | 'down', e: React.MouseEvent): void => {
    e.stopPropagation()
    const index = slides.findIndex((s) => s.id === id)
    if (index === -1) return
    if (direction === 'up' && index === 0) return
    if (direction === 'down' && index === slides.length - 1) return

    const targetIndex = direction === 'up' ? index - 1 : index + 1
    const updated = [...slides]
    const temp = updated[index]
    updated[index] = updated[targetIndex]
    updated[targetIndex] = temp

    setSlides(updated)
    setIsDirty(true)
  }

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

    const payload = JSON.stringify({
      type: 'native',
      loop,
      slides
    })

    try {
      await onSave(deck.id, title.trim(), payload)
      setIsDirty(false)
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
    <div className="flex flex-col h-full bg-background select-none overflow-hidden border border-border-subtle rounded-md">
      {/* Top Header */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-md">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Slide Deck Editor
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setIsDirty(true)
            }}
            className="bg-background border border-border-subtle hover:border-border focus:border-action-primary rounded px-sm py-[2px] text-xs font-bold text-text-primary focus:outline-none w-60 transition-all"
            placeholder="Enter deck title..."
          />
        </div>
        <div className="flex items-center gap-xs">
          <button
            onClick={handleSave}
            disabled={!isDirty}
            className={`flex items-center gap-2xs px-md py-xs text-[10px] font-bold uppercase rounded-md border-0 cursor-pointer transition-all duration-fast select-none ${
              isDirty
                ? 'bg-action-primary hover:bg-action-primary-hover active:scale-95 text-white shadow-sm'
                : 'bg-background-secondary text-text-muted cursor-not-allowed'
            }`}
          >
            <FloppyDisk size={12} weight="bold" />
            Save
          </button>
          <button
            onClick={handleClose}
            className="flex items-center gap-2xs px-md py-xs text-[10px] font-bold uppercase rounded-md bg-background-secondary hover:bg-background border-0 text-text-primary cursor-pointer active:scale-95 transition-all duration-fast select-none border border-border-subtle"
          >
            <X size={12} weight="bold" />
            Close
          </button>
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
                      <button
                        onClick={(e) => handleMoveSlide(slide.id, 'up', e)}
                        disabled={idx === 0}
                        className="p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp size={8} />
                      </button>
                      <button
                        onClick={(e) => handleMoveSlide(slide.id, 'down', e)}
                        disabled={idx === slides.length - 1}
                        className="p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown size={8} />
                      </button>
                      <button
                        onClick={(e) => handleDuplicateSlide(slide, e)}
                        className="p-[1px] hover:text-action-primary border-0 bg-transparent cursor-pointer"
                        title="Duplicate"
                      >
                        <Copy size={8} />
                      </button>
                      <button
                        onClick={(e) => handleDeleteSlide(slide.id, e)}
                        className="p-[1px] hover:text-status-danger border-0 bg-transparent cursor-pointer"
                        title="Delete"
                      >
                        <Trash size={8} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="p-sm border-t border-border-subtle shrink-0">
            <button
              onClick={handleAddSlide}
              className="w-full flex items-center justify-center gap-xs py-sm bg-action-primary/10 hover:bg-action-primary/20 text-action-primary text-[10px] font-bold uppercase rounded border-0 cursor-pointer active:scale-95 transition-all duration-fast select-none"
            >
              <Plus size={12} weight="bold" />
              Add Slide
            </button>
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
                  <textarea
                    value={activeSlide.text}
                    onChange={(e) => updateActiveSlide({ text: e.target.value })}
                    className="w-full h-24 bg-background-elevated border border-border rounded p-sm text-xs text-text-primary focus:outline-none focus:border-action-primary resize-y"
                    placeholder="Enter slide lyrics, notice, or scriptural text..."
                  />
                  <div className="flex flex-col gap-2xs mt-2xs">
                    <label className="text-[10px] font-bold text-text-secondary uppercase">
                      Text Color
                    </label>
                    <div className="flex items-center gap-xs">
                      <input
                        type="color"
                        value={activeSlide.textColor || '#ffffff'}
                        onChange={(e) => updateActiveSlide({ textColor: e.target.value })}
                        className="h-7 w-12 border border-border bg-transparent p-0 rounded cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-text-secondary">
                        {activeSlide.textColor || '#ffffff'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          applyFieldsToAllSlides({ textColor: activeSlide.textColor || '#ffffff' })
                        }
                        className="ml-auto px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                      >
                        Apply to all
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-3xs">
                      {TEXT_COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() => updateActiveSlide({ textColor: preset.value })}
                          className="h-5 rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90"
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
                      <button
                        key={l.id}
                        onClick={() => updateActiveSlide({ layout: l.id })}
                        className={`flex flex-col items-center justify-center py-sm gap-3xs border rounded text-[9px] font-semibold cursor-pointer select-none active:scale-95 transition-all ${
                          activeSlide.layout === l.id
                            ? 'border-action-primary bg-action-primary/10 text-action-primary'
                            : 'border-border bg-background-secondary/20 text-text-secondary hover:text-text-primary hover:border-border-strong'
                        }`}
                      >
                        {l.icon}
                        <span>{l.label}</span>
                      </button>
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
                        <button
                          type="button"
                          onClick={() =>
                            applyFieldsToAllSlides({ imagePath: activeSlide.imagePath })
                          }
                          className="px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                        >
                          Apply to all
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-xs">
                      <input
                        type="text"
                        value={activeSlide.imagePath || ''}
                        readOnly
                        placeholder="No graphic asset loaded"
                        className="flex-1 bg-background-secondary/35 border border-border rounded px-sm py-[5px] text-[10px] text-text-muted focus:outline-none truncate"
                      />
                      <button
                        onClick={handleBrowseImage}
                        className="px-md py-[5px] bg-background-secondary border border-border hover:bg-background rounded text-[10px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                      >
                        Browse
                      </button>
                      {activeSlide.imagePath && (
                        <button
                          onClick={() => updateActiveSlide({ imagePath: undefined })}
                          className="text-status-danger hover:underline text-[10px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                        >
                          Clear
                        </button>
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
              <input
                type="checkbox"
                checked={loop}
                onChange={(e) => {
                  setLoop(e.target.checked)
                  setIsDirty(true)
                }}
                className="rounded border-border bg-background h-3.5 w-3.5 focus:ring-action-primary text-action-primary cursor-pointer"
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
                  <button
                    type="button"
                    onClick={() =>
                      applyFieldsToAllSlides({
                        backgroundType: activeSlide.backgroundType,
                        backgroundColor: activeSlide.backgroundColor,
                        backgroundImage: activeSlide.backgroundImage
                      })
                    }
                    className="px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                  >
                    Apply to all
                  </button>
                </div>
                <select
                  value={activeSlide.backgroundType || 'none'}
                  onChange={(e) =>
                    updateActiveSlide({
                      backgroundType: e.target.value as 'color' | 'image' | 'video' | 'none'
                    })
                  }
                  className="w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                >
                  <option value="none">No custom background</option>
                  <option value="color">Solid color</option>
                  <option value="image">Custom image</option>
                  <option value="video">Motion / Video loop</option>
                </select>

                {activeSlide.backgroundType === 'color' && (
                  <div className="flex flex-col gap-2xs mt-2xs">
                    <div className="flex items-center gap-xs">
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
                        <button
                          key={preset.value}
                          onClick={() => updateActiveSlide({ backgroundColor: preset.value })}
                          className={`h-5 rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90`}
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
                    <input
                      type="text"
                      value={activeSlide.backgroundImage || ''}
                      readOnly
                      placeholder="No media file selected"
                      className="w-full bg-background-secondary/35 border border-border rounded px-xs py-xs text-[9px] text-text-muted focus:outline-none truncate"
                    />
                    <div className="flex justify-between items-center gap-xs mt-3xs">
                      <button
                        onClick={handleBrowseBackground}
                        className="px-sm py-2xs bg-background-secondary border border-border hover:bg-background rounded text-[9px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                      >
                        Browse File
                      </button>
                      {activeSlide.backgroundImage && (
                        <button
                          onClick={() => updateActiveSlide({ backgroundImage: undefined })}
                          className="text-status-danger hover:underline text-[9px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                        >
                          Clear
                        </button>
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
                  <input
                    type="number"
                    min="0"
                    max="600"
                    value={activeSlide.duration || 0}
                    onChange={(e) =>
                      updateActiveSlide({ duration: Math.max(0, parseInt(e.target.value) || 0) })
                    }
                    className="w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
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
                <select
                  value={activeSlide.transition || 'fade'}
                  onChange={(e) =>
                    updateActiveSlide({ transition: e.target.value as 'cut' | 'fade' })
                  }
                  className="w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                >
                  <option value="fade">Fade (Dissolve)</option>
                  <option value="cut">Cut (Instant)</option>
                </select>

                {activeSlide.transition !== 'cut' && (
                  <div className="flex flex-col gap-3xs mt-2xs">
                    <div className="flex justify-between items-center text-[9px] text-text-secondary font-semibold">
                      <span>Transition Speed (ms)</span>
                      <span className="font-mono text-text-muted">
                        {activeSlide.transitionDuration ?? 300}ms
                      </span>
                    </div>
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
                    <input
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
                      className="w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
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
