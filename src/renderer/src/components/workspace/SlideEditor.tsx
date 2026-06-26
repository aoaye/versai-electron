import React from 'react'
import { toLocalFileUrl } from '../../../../shared/utils'
import { SlideElement } from '../../../../shared/types'

export interface Slide {
  id: string
  text: string
  layout?: 'text-only' | 'image-only' | 'split-horizontal' | 'split-vertical' | 'lower-third'
  imagePath?: string
  backgroundType?: 'color' | 'image' | 'video' | 'none'
  backgroundColor?: string
  backgroundImage?: string
  transition?: 'cut' | 'fade'
  transitionDuration?: number
  duration?: number
  notes?: string
  elements?: SlideElement[]
}

export interface SlideEditorProps {
  slides: Slide[]
  activeSlideId: string
  liveSlideId: string
  onSelectSlide: (id: string) => void
  onDoubleClickSlide?: (id: string) => void
  serviceTitle: string
  onEditSlideDeck?: () => void
  isImported?: boolean
  isPdf?: boolean
  onConvertToNative?: () => void
}

export const SlideEditor: React.FC<SlideEditorProps> = ({
  slides,
  activeSlideId,
  liveSlideId,
  onSelectSlide,
  onDoubleClickSlide,
  serviceTitle,
  onEditSlideDeck,
  isImported,
  isPdf,
  onConvertToNative
}) => {
  return (
    <div className="flex flex-col h-full bg-background select-none">
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Slide Viewer: {serviceTitle}
        </span>
        <div className="flex items-center gap-sm">
          <span className="text-[10px] text-text-muted font-mono">{slides.length} Slides</span>
          {isImported ? (
            <div className="flex items-center gap-xs">
              <button
                disabled
                className="text-[9px] font-bold uppercase tracking-wider bg-background-elevated border border-border-subtle text-text-muted px-sm py-[2px] rounded-md flex items-center select-none cursor-not-allowed opacity-60"
                title={
                  isPdf
                    ? 'PDF presentations cannot be edited'
                    : 'Imported presentations are read-only'
                }
              >
                <span>Edit Locked</span>
              </button>
              {!isPdf && onConvertToNative && (
                <button
                  onClick={onConvertToNative}
                  className="text-[9px] font-bold uppercase tracking-wider bg-action-primary hover:bg-action-primary-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center select-none active:scale-95 transition-all duration-fast"
                >
                  <span>Convert to Native</span>
                </button>
              )}
            </div>
          ) : (
            onEditSlideDeck && (
              <button
                onClick={onEditSlideDeck}
                className="text-[9px] font-bold uppercase tracking-wider bg-action-primary hover:bg-action-primary-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
              >
                <span>Edit Deck</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Grid of slides */}
      <div className="flex-1 p-lg overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-md content-start">
        {slides.map((slide, index) => {
          const isActive = slide.id === activeSlideId
          const isLive = slide.id === liveSlideId

          const hasCustomBg = slide.backgroundType && slide.backgroundType !== 'none'

          const getThumbnailStyle = (): React.CSSProperties => {
            if (slide.backgroundType === 'color') {
              return { backgroundColor: slide.backgroundColor || '#000000' }
            }
            if (
              (slide.backgroundType === 'image' || slide.backgroundType === 'video') &&
              slide.backgroundImage
            ) {
              const bgPath = slide.backgroundImage.replace(/\\/g, '/')
              const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(bgPath)
              if (isVideo) {
                return { backgroundColor: '#0f172a' }
              }
              return {
                backgroundImage: `url(${toLocalFileUrl(bgPath)})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }
            }
            return {}
          }

          return (
            <div
              key={slide.id}
              onClick={() => onSelectSlide(slide.id)}
              onDoubleClick={() => onDoubleClickSlide?.(slide.id)}
              style={getThumbnailStyle()}
              className={`aspect-video border rounded-md p-sm flex flex-col justify-between cursor-pointer transition-all duration-fast select-none relative hover:shadow-md overflow-hidden ${
                isLive
                  ? isActive
                    ? 'border-action-primary ring-2 ring-action-primary/30 bg-status-live/15'
                    : 'border-status-live ring-2 ring-status-live/30 bg-status-live/5'
                  : isActive
                    ? 'border-action-primary ring-2 ring-action-primary/30 bg-background-secondary'
                    : 'border-border-subtle bg-background-elevated hover:border-border-strong'
              }`}
            >
              {/* If video background, render subtle background video element */}
              {(slide.backgroundType === 'image' || slide.backgroundType === 'video') &&
                slide.backgroundImage &&
                /\.(mp4|webm|mov|ogg)$/i.test(slide.backgroundImage) && (
                  <video
                    src={toLocalFileUrl(slide.backgroundImage)}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="absolute inset-0 z-0 w-full h-full object-cover pointer-events-none opacity-60"
                  />
                )}

              {/* Slide text */}
              <div
                className={`relative z-10 text-[9px] font-semibold text-center break-words line-clamp-3 ${
                  hasCustomBg
                    ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]'
                    : 'text-text-primary'
                }`}
              >
                {slide.text}
              </div>

              {/* Slide label */}
              <div className="relative z-10 flex justify-between items-center mt-xs">
                <span
                  className={`text-[8px] font-mono ${
                    hasCustomBg
                      ? 'text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                      : 'text-text-muted'
                  }`}
                >
                  Slide {index + 1}
                </span>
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
