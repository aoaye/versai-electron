import React from 'react'

export interface Slide {
  id: string
  text: string
  layout?: 'text-only' | 'image-only' | 'split-horizontal' | 'split-vertical' | 'lower-third'
  imagePath?: string
  backgroundType?: 'color' | 'image' | 'none'
  backgroundColor?: string
  backgroundImage?: string
  transition?: 'cut' | 'fade'
  duration?: number
}

export interface SlideEditorProps {
  slides: Slide[]
  activeSlideId: string
  liveSlideId: string
  onSelectSlide: (id: string) => void
  onDoubleClickSlide?: (id: string) => void
  serviceTitle: string
  onEditSlideDeck?: () => void
}

export const SlideEditor: React.FC<SlideEditorProps> = ({
  slides,
  activeSlideId,
  liveSlideId,
  onSelectSlide,
  onDoubleClickSlide,
  serviceTitle,
  onEditSlideDeck
}) => {
  return (
    <div className="flex flex-col h-full bg-background select-none">
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Slide Viewer: {serviceTitle}
        </span>
        <div className="flex items-center gap-sm">
          <span className="text-[10px] text-text-muted font-mono">{slides.length} Slides</span>
          {onEditSlideDeck && (
            <button
              onClick={onEditSlideDeck}
              className="text-[9px] font-bold uppercase tracking-wider bg-action-primary hover:bg-action-primary-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
            >
              <span>Edit Deck</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid of slides */}
      <div className="flex-1 p-lg overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-md content-start">
        {slides.map((slide, index) => {
          const isActive = slide.id === activeSlideId
          const isLive = slide.id === liveSlideId
          return (
            <div
              key={slide.id}
              onClick={() => onSelectSlide(slide.id)}
              onDoubleClick={() => onDoubleClickSlide?.(slide.id)}
              className={`aspect-video border rounded-md p-sm flex flex-col justify-between cursor-pointer transition-all duration-fast select-none relative hover:shadow-md ${
                isLive
                  ? isActive
                    ? 'border-action-primary ring-2 ring-action-primary/30 bg-status-live/15'
                    : 'border-status-live ring-2 ring-status-live/30 bg-status-live/5'
                  : isActive
                    ? 'border-action-primary ring-2 ring-action-primary/30 bg-background-secondary'
                    : 'border-border-subtle bg-background-elevated hover:border-border-strong'
              }`}
            >
              {/* Slide text */}
              <div className="text-[9px] font-semibold text-text-primary text-center break-words line-clamp-3">
                {slide.text}
              </div>

              {/* Slide label */}
              <div className="flex justify-between items-center mt-xs">
                <span className="text-[8px] text-text-muted font-mono">Slide {index + 1}</span>
                <div className="flex gap-3xs">
                  {isActive && (
                    <span className="text-[7px] bg-action-primary text-white font-bold rounded-pill px-xs py-[1px]">
                      PREVIEW
                    </span>
                  )}
                  {isLive && (
                    <span className="text-[7px] bg-status-live text-white font-bold rounded-pill px-xs py-[1px]">
                      LIVE
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
