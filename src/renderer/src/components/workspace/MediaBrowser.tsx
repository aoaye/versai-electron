import React, { useEffect, useState } from 'react'
import { Plus, Play, Trash, BookOpen, Pencil } from '@phosphor-icons/react'
import {
  useMediaStore,
  useSlideStore,
  usePresentationStore,
  useOutputStore,
  useServiceFlowStore
} from '../../stores'
import { SlideInfo } from '../../../../shared/types'
import { useToast } from '../ui/Toast'

export interface MediaBrowserProps {
  onSelectMedia: (name: string) => void
  onPreviewSlideDeck?: (deck: SlideInfo) => void
  onAddSlideDeckToFlow?: (deck: SlideInfo) => void
  onEditSlideDeck?: (deck: SlideInfo) => void
}

export const MediaBrowser: React.FC<MediaBrowserProps> = ({
  onSelectMedia,
  onPreviewSlideDeck,
  onAddSlideDeckToFlow,
  onEditSlideDeck
}) => {
  const { activeCategory, setActiveCategory } = useMediaStore()
  const { slidesList, fetchSlides, createSlideDeck, deleteSlideDeck } = useSlideStore()
  const { setSlides, setActiveSlideId, setLiveSlides, setLiveSlideId } = usePresentationStore()
  const { toast } = useToast()

  // Load slides when 'slides' category is selected
  useEffect(() => {
    if (activeCategory === 'slides') {
      fetchSlides()
    }
  }, [activeCategory, fetchSlides])

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    visible: boolean
    deck: SlideInfo
  } | null>(null)

  useEffect(() => {
    const handleCloseMenu = (): void => {
      if (contextMenu) setContextMenu(null)
    }
    window.addEventListener('click', handleCloseMenu)
    return () => window.removeEventListener('click', handleCloseMenu)
  }, [contextMenu])

  const handleContextMenu = (e: React.MouseEvent, deck: SlideInfo): void => {
    e.preventDefault()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      visible: true,
      deck
    })
  }

  const handleCreateNewDeck = async (): Promise<void> => {
    const title = window.prompt('Enter slide deck title:')
    if (!title || !title.trim()) return

    // Create a new slide deck with 3 placeholder slides
    const placeholderSlides = [
      { id: `slide-1`, text: `${title.trim()}\n\nSlide 1 text content` },
      { id: `slide-2`, text: `Key teachings and details` },
      { id: `slide-3`, text: `Benediction & Closing notes` }
    ]

    await createSlideDeck(title.trim(), JSON.stringify(placeholderSlides))
    toast(`Created slide deck "${title.trim()}"`, 'success')
  }

  const isImportedDeck = (deck: SlideInfo): boolean => {
    if (!deck.content) return false
    try {
      const data = JSON.parse(deck.content)
      return data && typeof data === 'object' && !Array.isArray(data) && data.type === 'powerpoint'
    } catch {
      return false
    }
  }

  const handleContextAction = async (
    action: 'add' | 'present' | 'preview' | 'delete' | 'edit',
    deck: SlideInfo
  ): Promise<void> => {
    if (action === 'delete') {
      if (window.confirm(`Are you sure you want to delete "${deck.title}"?`)) {
        await deleteSlideDeck(deck.id)
        toast(`Deleted slide deck "${deck.title}"`, 'success')
      }
      return
    }

    let parsedSlides: { id: string; text: string }[] = []
    if (deck.content) {
      try {
        const data = JSON.parse(deck.content)
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          parsedSlides = data.slides || []
        } else if (Array.isArray(data)) {
          parsedSlides = data
        }
      } catch (e) {
        console.error('Failed to parse deck content:', e)
      }
    }

    if (parsedSlides.length === 0) {
      parsedSlides = [{ id: `${deck.id}-1`, text: deck.title }]
    }

    if (action === 'preview') {
      onPreviewSlideDeck?.(deck)
    } else if (action === 'edit') {
      onEditSlideDeck?.(deck)
    } else if (action === 'add') {
      onAddSlideDeckToFlow?.(deck)
    } else if (action === 'present') {
      if (onPreviewSlideDeck) {
        onPreviewSlideDeck(deck)
      } else {
        setSlides(parsedSlides)
        setActiveSlideId(parsedSlides[0].id)
      }
      setLiveSlides(parsedSlides)
      setLiveSlideId(parsedSlides[0].id)
      useOutputStore.getState().setLiveOutputText(parsedSlides[0].text)

      const activeServiceId = useServiceFlowStore.getState().activeId
      if (activeServiceId) {
        useServiceFlowStore.getState().setLiveId(activeServiceId)
      }
      useMediaStore.getState().goLiveBackgroundMedia()
      toast(`Presenting ${deck.title} live`, 'success')
    }
  }

  const mediaItems = {
    loops: [
      { id: 'loop1', name: 'Ambient Purple Motion', thumbnail: '🟣' },
      { id: 'loop2', name: 'Ethereal Cloud Slow', thumbnail: '☁️' },
      { id: 'loop3', name: 'Golden Particle Spark', thumbnail: '✨' },
      { id: 'loop4', name: 'Midnight Deep Blue Wave', thumbnail: '🌊' }
    ],
    themes: [
      { id: 'theme1', name: 'Modern Minimal Sans', thumbnail: '🔤' },
      { id: 'theme2', name: 'Bold Worship Drop', thumbnail: '📰' },
      { id: 'theme3', name: 'Classic Serif Bordered', thumbnail: '📖' }
    ],
    scriptures: [
      { id: 'scrip1', name: 'Genesis 1:1 (KJV)', thumbnail: '📜' },
      { id: 'scrip2', name: 'John 3:16 (ESV)', thumbnail: '📜' },
      { id: 'scrip3', name: 'Psalm 23:1 (NIV)', thumbnail: '📜' }
    ]
  }

  return (
    <div className="flex flex-col h-full bg-background-elevated select-none">
      {/* Categories header */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <div className="flex gap-sm">
          {(['loops', 'themes', 'scriptures', 'slides'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`text-xs font-semibold capitalize transition-all duration-fast cursor-pointer border-0 bg-transparent ${
                activeCategory === cat
                  ? 'text-action-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-text-muted font-mono">Media Assets Browser</span>
      </div>

      {/* Grid of items */}
      <div className="flex-1 overflow-x-auto p-md flex gap-md items-center min-w-0 scrollbar-thin">
        {activeCategory === 'slides' ? (
          <>
            {/* New Deck Card */}
            <div
              onClick={handleCreateNewDeck}
              className="flex-shrink-0 w-32 h-[100px] bg-background-elevated/40 border border-dashed border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-center items-center gap-xs cursor-pointer transition-all duration-fast hover:shadow-sm"
              title="Create a new slide deck"
            >
              <div className="text-xl flex items-center justify-center h-10 w-10 bg-action-primary/10 text-action-primary rounded-full">
                <Plus size={16} weight="bold" />
              </div>
              <div className="text-[10px] font-bold text-action-primary">New Deck</div>
            </div>

            {/* List of Decks */}
            {slidesList.map((deck) => {
              let count = 0
              const isImported = isImportedDeck(deck)
              if (deck.content) {
                try {
                  const data = JSON.parse(deck.content)
                  if (data && typeof data === 'object' && !Array.isArray(data)) {
                    count = (data.slides || []).length
                  } else if (Array.isArray(data)) {
                    count = data.length
                  }
                } catch {
                  // ignore JSON parse error
                }
              }
              return (
                <div
                  key={deck.id}
                  onClick={() => onPreviewSlideDeck?.(deck)}
                  onDoubleClick={() => onAddSlideDeckToFlow?.(deck)}
                  onContextMenu={(e) => handleContextMenu(e, deck)}
                  className="flex-shrink-0 w-32 h-[100px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-between cursor-pointer transition-all duration-fast hover:shadow-sm group relative"
                  title="Right-click for options. Double-click to add to agenda."
                >
                  <div className="text-lg flex items-center justify-center h-12 bg-background-secondary rounded-sm">
                    🔲
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
                      {deck.title}
                    </div>
                    <div className="text-[8px] text-text-muted text-center font-mono flex items-center justify-center gap-1">
                      <span>
                        {count} {count === 1 ? 'Slide' : 'Slides'}
                      </span>
                      {isImported && (
                        <span className="text-[7px] bg-[#d24726] text-white px-[3px] py-[0.5px] rounded-sm font-sans font-bold leading-none">
                          PPTX
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </>
        ) : (
          mediaItems[activeCategory].map((item) => (
            <div
              key={item.id}
              onClick={() => onSelectMedia(item.name)}
              className="flex-shrink-0 w-32 h-[100px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-between cursor-pointer transition-all duration-fast hover:shadow-sm"
            >
              <div className="text-xl flex items-center justify-center h-12 bg-background-secondary rounded-sm">
                {item.thumbnail}
              </div>
              <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
                {item.name}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Context Menu for Slides */}
      {contextMenu?.visible && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed w-44 rounded-md bg-background-elevated border border-border-subtle shadow-lg z-50 overflow-hidden py-2xs"
        >
          <button
            type="button"
            onClick={() => handleContextAction('preview', contextMenu.deck)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
          >
            <BookOpen size={11} weight="bold" />
            Preview Deck
          </button>
          {!isImportedDeck(contextMenu.deck) && (
            <button
              type="button"
              onClick={() => handleContextAction('edit', contextMenu.deck)}
              className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
            >
              <Pencil size={11} weight="bold" />
              Edit Slide Deck
            </button>
          )}
          <button
            type="button"
            onClick={() => handleContextAction('add', contextMenu.deck)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
          >
            <Plus size={11} weight="bold" />
            Add to Service Flow
          </button>
          <button
            type="button"
            onClick={() => handleContextAction('present', contextMenu.deck)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
          >
            <Play size={11} weight="fill" />
            Present Live
          </button>
          <button
            type="button"
            onClick={() => handleContextAction('delete', contextMenu.deck)}
            className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
          >
            <Trash size={11} weight="bold" />
            Delete Slide Deck
          </button>
        </div>
      )}
    </div>
  )
}
