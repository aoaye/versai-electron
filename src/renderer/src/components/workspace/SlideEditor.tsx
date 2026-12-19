import React from 'react'
import { toLocalFileUrl } from '../../../../shared/utils'
import { classifyMediaPath } from '../../../../shared/mediaPath'
import { ProjectSlide } from '../../../../shared/types'
import { getPresentationFontClass } from '../../utils/outputBranding'
import { Button } from '../ui'
import { useOutputStore, useSettingsStore } from '../../stores'
import { SlidePageCarousel } from './SlidePageCarousel'
import { SlideStageContent } from './SlideStageContent'

export interface SlideEditorProps {
  slides: ProjectSlide[]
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
  const presentationMode = useSettingsStore((s) => s.presentationMode)
  const isFrozen = useOutputStore((s) => s.isFrozen)

  return (
    <div className="flex flex-col h-full bg-background select-none">
      <div className="px-md py-xs border-b border-border-subtle bg-background-elevated flex flex-wrap gap-2 items-center justify-between">
        <span
          title={serviceTitle}
          className="min-w-0 truncate text-sm font-semibold text-text-primary"
        >
          {serviceTitle}
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-sm">
          <SlidePageCarousel
            slides={slides}
            activeSlideId={activeSlideId}
            onSelectPage={onSelectSlide}
          />
          <span className="text-[11px] text-text-muted font-mono">
            {slides.length} {slides.length === 1 ? 'slide' : 'slides'}
          </span>
          {isImported ? (
            <div className="flex flex-wrap items-center gap-xs">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled
                className="h-auto min-h-0 [&_svg]:size-[unset] text-[11px] font-bold bg-background-elevated border border-border-subtle text-text-muted px-sm py-[2px] rounded-md flex items-center select-none cursor-not-allowed opacity-60"
                title={
                  isPdf
                    ? 'PDF presentations cannot be edited'
                    : 'Imported presentations are read-only'
                }
              >
                <span>Edit Locked</span>
              </Button>
              {!isPdf && onConvertToNative && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onConvertToNative}
                  className="h-auto min-h-0 [&_svg]:size-[unset] text-[11px] font-bold bg-action-primary hover:bg-action-primary-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center select-none active:scale-95 transition-all duration-fast"
                >
                  <span>Convert to Native</span>
                </Button>
              )}
            </div>
          ) : (
            onEditSlideDeck && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onEditSlideDeck}
                className="h-auto min-h-0 [&_svg]:size-[unset] text-[11px] font-bold bg-action-primary hover:bg-action-primary-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
              >
                <span>Edit Deck</span>
              </Button>
            )
          )}
        </div>
      </div>

      {/* Grid of slides — auto-rows-max so many slides scroll instead of stacking */}
      <div className="flex-1 min-h-0 p-lg overflow-y-auto grid grid-cols-[repeat(auto-fill,minmax(min(100%,185px),1fr))] gap-md content-start auto-rows-max">
        {slides.map((slide, index) => {
          const isActive = slide.id === activeSlideId
          const isLive = slide.id === liveSlideId

          const getThumbnailStyle = (): React.CSSProperties => {
            if (slide.backgroundType === 'color') {
              return { backgroundColor: slide.backgroundColor || '#000000' }
            }
            if (
              (slide.backgroundType === 'image' || slide.backgroundType === 'video') &&
              slide.backgroundImage
            ) {
              const bgPath = slide.backgroundImage.replace(/\\/g, '/')
              const isVideo = classifyMediaPath(bgPath) === 'video'
              if (isVideo) {
                return { backgroundColor: '#0f172a' }
              }
              return {
                backgroundImage: `url(${toLocalFileUrl(bgPath)})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }
            }
            return { backgroundColor: '#000000' }
          }

          return (
            // eslint-disable-next-line no-restricted-syntax -- vrs-103: slide tiles preserve the stage aspect ratio and embedded SVG sizes.
            <button
              type="button"
              aria-pressed={isActive}
              key={slide.id}
              onClick={() => {
                onSelectSlide(slide.id)
                const isDirectLive =
                  useSettingsStore.getState().presentationMode === 'direct-live' ||
                  presentationMode === 'direct-live'
                const frozen = useOutputStore.getState().isFrozen || isFrozen
                if (isDirectLive && !frozen && onDoubleClickSlide) {
                  onDoubleClickSlide(slide.id)
                }
              }}
              onDoubleClick={() => onDoubleClickSlide?.(slide.id)}
              className="min-w-0 text-left rounded-lg focus-visible:outline-action-primary"
            >
              <div
                style={getThumbnailStyle()}
                className={`relative overflow-hidden aspect-video rounded-lg ring-offset-2 ring-offset-background ${isActive ? 'ring-2 ring-action-primary' : isLive ? 'ring-2 ring-status-live' : 'ring-1 ring-border hover:ring-action-primary'}`}
              >
                <SlideStageContent
                  slide={slide}
                  fontClass={getPresentationFontClass('sans')}
                  compact
                />
              </div>

              <div className="mt-2 flex flex-wrap gap-1 items-center text-xs font-medium text-text-secondary">
                <span className="mr-auto">Slide {index + 1}</span>
                {isActive && <span className="text-text-link">Preview</span>}
                {isLive && (
                  <span className="rounded bg-red-700 text-white text-[10px] font-bold px-1.5">
                    LIVE
                  </span>
                )}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
