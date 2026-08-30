import React from 'react'
import { ProjectSlide, SlideElement, TranslationDisplayMode } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { measureAuthoredOverflowFromGeometry } from '@shared/slideDocuments'
import { renderSlideTextContent } from '../../utils/renderRichTextDocument'
import { renderProjectedMedia } from '../../utils/renderNativeElements'
import { resolveScriptureBlocks } from '../../utils/scriptureSlideDisplay'
import { ScriptureSlideBody } from './ScriptureSlideBody'

export interface SlideStageContentProps {
  slide?: ProjectSlide | null
  text?: string
  isScripture?: boolean
  translationDisplay?: TranslationDisplayMode
  scriptureLayout?: string
  fontClass: string
  /** Operator panes (Preview/Live mirrors) vs fullscreen audience */
  compact?: boolean
  /** Optional profile layout override (e.g. audience lower-third) */
  profileLayout?: string
  /**
   * When set, video elements use the presentation playback controller (live/output).
   * Editor never passes this — video stays muted/static placeholders.
   */
  playback?: {
    isPlaying: boolean
    currentTime: number
    isMuted: boolean
    isLooping: boolean
  }
}

/**
 * Single slide compositor used by Preview, Live, audience, stage, stream, and media overlay.
 * Keep visual rules here so Go Live cannot diverge from Preview.
 */
export function SlideStageContent({
  slide,
  text: textOverride,
  isScripture,
  translationDisplay = 'primary',
  scriptureLayout,
  fontClass,
  compact = false,
  profileLayout,
  playback
}: SlideStageContentProps): React.ReactNode {
  const text = textOverride ?? slide?.text ?? ''
  const richText = slide?.richText
  const layout = isScripture
    ? scriptureLayout || 'text-only'
    : profileLayout === 'lower-third'
      ? 'lower-third'
      : slide?.layout || 'text-only'
  const textColor = slide?.textColor || slide?.textStyle?.color || '#ffffff'
  const textSize = compact ? 'text-[10px]' : 'text-[5vw]'
  const textSizeSm = compact ? 'text-[9px]' : 'text-[4vw]'
  const pad = compact ? 'p-xs' : 'p-[5vw]'
  const padSm = compact ? 'p-xs' : 'p-[4vw]'
  const authoredTextAlign = slide?.textAlign

  const renderText = (value: string, className: string, rt = richText): React.ReactNode => (
    <div
      className={className}
      style={{
        color: textColor,
        ...(authoredTextAlign ? { textAlign: authoredTextAlign } : {})
      }}
    >
      {renderSlideTextContent(value, rt, {
        textStyle: slide?.textStyle,
        boxStyle: slide?.boxStyle,
        withBox: Boolean(slide?.boxStyle),
        fontScale:
          rt && slide?.boxStyle?.overflow === 'shrink'
            ? measureAuthoredOverflowFromGeometry(rt, slide?.textStyle, slide?.boxStyle, 960, 540)
                .scale
            : 1
      })}
    </div>
  )

  if (isScripture && slide?.scripture) {
    const resolved = resolveScriptureBlocks(slide.scripture, translationDisplay)
    const body = (
      <ScriptureSlideBody
        primary={resolved.primary}
        secondary={resolved.secondary}
        combinedReference={resolved.combinedReference}
        arrangement={resolved.arrangement}
        compact={compact}
        lowerThird={layout === 'lower-third'}
      />
    )
    if (layout === 'lower-third') {
      return (
        <div
          className={`absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center justify-end bg-gradient-to-t from-black/90 via-black/60 to-transparent text-center ${fontClass} ${compact ? 'p-xs pt-sm' : 'p-[4vw] pt-[8vw]'}`}
        >
          {body}
        </div>
      )
    }
    return (
      <div
        className={`flex-1 flex flex-col items-center justify-center z-10 w-full h-full ${pad} ${fontClass}`}
      >
        {body}
      </div>
    )
  }

  if (isScripture && layout === 'lower-third') {
    const parts = text.split('\n\n')
    const ref = parts[0] || ''
    const body = parts.slice(1).join('\n\n') || ''
    return (
      <div
        className={`absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center justify-end bg-gradient-to-t from-black/90 via-black/60 to-transparent text-center ${fontClass} ${compact ? 'p-xs pt-sm' : 'p-[4vw] pt-[8vw]'}`}
      >
        <span
          className={`tracking-wider uppercase text-action-primary font-bold leading-none ${compact ? 'text-[6px]' : 'text-[2vw]'}`}
        >
          {ref}
        </span>
        <span
          className={`text-white font-semibold leading-normal mt-[1px] max-w-[90%] whitespace-pre-line break-words ${compact ? 'text-[9px]' : 'text-[4vw]'}`}
        >
          {body}
        </span>
      </div>
    )
  }

  if (isScripture) {
    return (
      <div
        className={`flex-1 flex flex-col items-center justify-center z-10 w-full h-full ${pad} ${fontClass}`}
      >
        <h1
          className={`font-bold text-white text-center leading-tight whitespace-pre-line break-words max-w-[95%] ${textSize}`}
        >
          {text}
        </h1>
      </div>
    )
  }

  if (!slide) {
    if (!text) return null
    return (
      <div className={`flex-1 flex items-center justify-center z-10 w-full h-full ${pad}`}>
        {renderText(
          text,
          `font-bold text-center leading-tight break-words max-w-[95%] ${textSize} ${fontClass}`
        )}
      </div>
    )
  }

  if (slide.elements && slide.elements.length > 0) {
    return renderElements(slide.elements, fontClass, compact, playback)
  }

  switch (layout) {
    case 'image-only':
      return slide.imagePath ? (
        <div
          className="absolute inset-0 z-10 bg-contain bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
        />
      ) : null

    case 'split-horizontal':
      return (
        <div className={`absolute inset-0 z-10 flex flex-row items-center ${padSm}`}>
          {renderText(
            text,
            `flex-1 font-semibold leading-tight text-left break-words select-text ${textSizeSm} ${fontClass}`
          )}
          {slide.imagePath ? (
            <div
              className="w-[45%] h-full bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
            />
          ) : null}
        </div>
      )

    case 'split-vertical':
      return (
        <div className={`absolute inset-0 z-10 flex flex-col items-center ${padSm}`}>
          {renderText(
            text,
            `flex-1 font-semibold leading-tight text-center break-words select-text pt-xs ${textSizeSm} ${fontClass}`
          )}
          {slide.imagePath ? (
            <div
              className="w-full h-[55%] bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
            />
          ) : null}
        </div>
      )

    case 'lower-third':
      return (
        <div className="absolute inset-0 z-10 flex flex-col justify-end">
          {slide.imagePath ? (
            <div
              className="absolute inset-0 bg-cover bg-center -z-10"
              style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
            />
          ) : null}
          <div
            className={`w-full bg-gradient-to-t from-black/90 via-black/70 to-transparent ${compact ? 'p-xs pt-sm' : 'p-[4vw] pt-[8vw]'}`}
          >
            {renderText(
              text,
              `font-bold leading-tight break-words max-w-[95%] mx-auto text-center select-text ${textSizeSm} ${fontClass}`
            )}
          </div>
        </div>
      )

    case 'text-only':
    default:
      return (
        <div className={`flex-1 flex items-center justify-center z-10 w-full h-full ${pad}`}>
          {renderText(
            text,
            `font-bold text-center leading-tight break-words max-w-[95%] select-text ${textSize} ${fontClass}`
          )}
        </div>
      )
  }
}

function renderElements(
  elements: SlideElement[],
  fontClass: string,
  compact: boolean,
  playback?: SlideStageContentProps['playback']
): React.ReactNode {
  return (
    <div
      className="absolute inset-0 z-10 w-full h-full overflow-hidden"
      style={{ containerType: 'size' }}
    >
      {elements.map((el, i) => {
        const style: React.CSSProperties = {
          position: 'absolute',
          left: `${el.x}%`,
          top: `${el.y}%`,
          width: `${el.w}%`,
          height: `${el.h}%`,
          ...(el.rotation !== undefined && el.rotation !== 0
            ? { transform: `rotate(${el.rotation}deg)`, transformOrigin: 'center center' }
            : {})
        }
        if (el.type === 'image') {
          return (
            <div key={i} style={style}>
              {renderProjectedMedia({
                type: 'image',
                imagePath: el.imagePath,
                objectFit: el.objectFit,
                crop: el.crop,
                focalPoint: el.focalPoint,
                showMissingChrome: false
              })}
            </div>
          )
        }
        if (el.type === 'shape' && el.shapeType) {
          return (
            <div key={i} style={style}>
              {renderProjectedMedia({
                type: 'shape',
                shapeType: el.shapeType,
                boxStyle: el.boxStyle
              })}
            </div>
          )
        }
        if (el.type === 'video') {
          return (
            <div key={i} style={style}>
              {renderProjectedMedia({
                type: 'video',
                videoPath: el.videoPath,
                posterPath: el.posterPath,
                muted: el.muted,
                live: playback,
                showMissingChrome: false
              })}
            </div>
          )
        }
        if (el.type === 'text' && (el.text || el.richText)) {
          const ptSize = el.fontSize || el.textStyle?.fontSize || 18
          const fontSize = compact ? Math.max(6, ptSize * 0.2) : `${(ptSize / 960) * 100}cqw`
          const usesSlideFont = Boolean(el.fontFamily?.trim() || el.textStyle?.fontFamily?.trim())
          return (
            <div
              key={i}
              style={{
                ...style,
                color: el.color || el.textStyle?.color || '#ffffff',
                fontSize: typeof fontSize === 'number' ? `${fontSize}px` : fontSize,
                ...(usesSlideFont ? { fontFamily: el.fontFamily || el.textStyle?.fontFamily } : {}),
                textAlign: el.align || 'left',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                overflow: 'hidden',
                lineHeight: el.textStyle?.lineHeight ?? 1.2
                /* box chrome via renderSlideTextContent withBox */
              }}
              className={`leading-normal select-text font-semibold ${usesSlideFont ? '' : fontClass}`}
            >
              {renderSlideTextContent(el.text || '', el.richText, {
                textStyle: el.textStyle,
                boxStyle: el.boxStyle,
                withBox: true,
                fontScale:
                  el.richText && el.boxStyle?.overflow === 'shrink'
                    ? measureAuthoredOverflowFromGeometry(
                        el.richText,
                        el.textStyle,
                        el.boxStyle,
                        Math.max(40, ((el.w ?? 100) / 100) * 1920),
                        Math.max(24, ((el.h ?? 100) / 100) * 1080)
                      ).scale
                    : 1
              })}
            </div>
          )
        }
        return null
      })}
    </div>
  )
}
