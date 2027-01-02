import { isAutomationEnabled } from '../../../../shared/liveSuggestions/automation'
import { useLyricTrackingSession } from '../../hooks/useLyricTrackingSession'
import {
  getLyricSlideHighlight,
  lyricGridHighlights,
  type LyricGridBinding,
  type LyricSlideHighlight,
  type LyricHighlights
} from '../../live/lyricSlideHighlight'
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
  lyricBinding?: LyricGridBinding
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
  lyricBinding,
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
  const grid = { slides, activeSlideId, liveSlideId, onSelectSlide, onDoubleClickSlide }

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
                  <span>Create Editable Copy</span>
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
        <FollowingGrid {...grid} binding={lyricBinding} />
      </div>
    </div>
  )
}

type GridProps = Pick<
  SlideEditorProps,
  'slides' | 'activeSlideId' | 'liveSlideId' | 'onSelectSlide' | 'onDoubleClickSlide'
>

function FollowingGrid({
  binding,
  ...grid
}: GridProps & { binding?: LyricGridBinding }): React.ReactElement {
  const enabled = useSettingsStore(
    (s) => s.lyricTrackingEnabled && isAutomationEnabled(s.automationLevel, 'suggestions')
  )
  const session = useLyricTrackingSession(!!binding && enabled)
  const highlights = binding ? lyricGridHighlights(session, binding, grid.slides, enabled) : {}
  return <SlideGrid {...grid} {...highlights} />
}

const SlideGrid = React.memo(function SlideGrid({
  slides,
  activeSlideId,
  liveSlideId,
  onSelectSlide,
  onDoubleClickSlide,
  ...highlights
}: GridProps & LyricHighlights): React.ReactElement {
  return (
    <>
      {slides.map((slide, index) => (
        <SlideCard
          key={slide.id}
          slide={slide}
          index={index}
          isActive={slide.id === activeSlideId}
          isLive={slide.id === liveSlideId}
          onSelectSlide={onSelectSlide}
          onDoubleClickSlide={onDoubleClickSlide}
          highlight={getLyricSlideHighlight(highlights, slide.id)}
        />
      ))}
    </>
  )
})

type CardProps = Pick<GridProps, 'onSelectSlide' | 'onDoubleClickSlide'> & {
  slide: ProjectSlide
  index: number
  isActive: boolean
  isLive: boolean
  highlight: LyricSlideHighlight
}
const SlideCard = React.memo(function SlideCard({
  slide,
  index,
  isActive,
  isLive,
  onSelectSlide,
  onDoubleClickSlide,
  highlight
}: CardProps): React.ReactElement {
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
      data-lyric-highlight={highlight === 'none' ? undefined : highlight}
      onClick={() => {
        const direct = useSettingsStore.getState().presentationMode === 'direct-live'
        const wasFrozen = useOutputStore.getState().isFrozen
        onSelectSlide(slide.id)
        const isDirectLive =
          direct || useSettingsStore.getState().presentationMode === 'direct-live'
        const frozen = wasFrozen || useOutputStore.getState().isFrozen
        if (isDirectLive && !frozen && onDoubleClickSlide) {
          onDoubleClickSlide(slide.id)
        }
      }}
      onDoubleClick={() => onDoubleClickSlide?.(slide.id)}
      className="@container min-w-0 text-left rounded-lg focus-visible:outline-action-primary"
    >
      <div
        style={getThumbnailStyle()}
        className={`relative overflow-hidden aspect-video rounded-lg ring-offset-2 ring-offset-background ${isActive ? 'ring-2 ring-action-primary' : isLive ? 'ring-2 ring-status-live' : 'ring-1 ring-border hover:ring-action-primary'}`}
      >
        <SlideStageContent slide={slide} fontClass={getPresentationFontClass('sans')} compact />
        {highlight !== 'none' && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-lg border-[3px] ${highlight === 'tracked' ? 'border-teal-400 bg-teal-400/10' : 'border-amber-400 border-dashed bg-amber-400/10'}`}
          />
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-1 items-center text-[11px] font-medium text-text-secondary">
        <span>
          <span className="sr-only @[220px]:not-sr-only">Slide </span>
          {index + 1}
        </span>
        <span className="mr-auto inline-flex">
          {highlight !== 'none' && (
            <span
              className={`rounded px-1 text-[11px] font-semibold text-slate-950 ${highlight === 'tracked' ? 'bg-teal-300' : 'bg-amber-300'}`}
            >
              {highlight === 'tracked' ? 'Tracked' : 'Suggested'}
            </span>
          )}
        </span>
        {isActive && <span className="text-text-link">Preview</span>}
        {isLive && (
          <span className="rounded bg-red-700 text-white text-[10px] font-bold px-1.5">LIVE</span>
        )}
      </div>
    </button>
  )
})
