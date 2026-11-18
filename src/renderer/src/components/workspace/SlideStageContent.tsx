import React from 'react'
import type { CSSProperties } from 'react'
import {
  DisplayTemplate,
  DisplayTemplateRegion,
  ProjectSlide,
  SlideElement,
  TranslationDisplayMode
} from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { measureAuthoredOverflowFromGeometry } from '@shared/slideDocuments'
import type { TextStyle } from '@shared/slideDocuments'
import {
  PRESENTATION_FULLSCREEN,
  alignToJustify,
  alignToTextAlign,
  preferredSizeToCqw,
  regionContentBox
} from '../../../../shared/displayTemplates'
import { renderSlideTextContent, textStyleToCss } from '../../utils/renderRichTextDocument'
import { renderProjectedMedia } from '../../utils/renderNativeElements'
import { resolveScriptureBlocks } from '../../utils/scriptureSlideDisplay'
import { getPresentationFontClass } from '../../utils/outputBranding'
import { ScriptureSlideBody } from './ScriptureSlideBody'

export interface SlideStageContentProps {
  slide?: ProjectSlide | null
  text?: string
  isScripture?: boolean
  translationDisplay?: TranslationDisplayMode
  /** Resolved display template from the payload builder (VRS-118). */
  template?: DisplayTemplate
  fontClass: string
  /** Operator panes (Preview/Live mirrors) vs fullscreen audience */
  compact?: boolean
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

type RoleContent = Partial<
  Record<'body' | 'reference' | 'title' | 'section' | 'speaker' | 'caption' | 'custom', string>
>

function fontClassForStyle(fontFamily: string | undefined, fallbackClass: string): string {
  if (!fontFamily) return fallbackClass
  const known = getPresentationFontClass(fontFamily)
  // getPresentationFontClass returns font-sans for unknown ids; treat raw CSS families separately
  if (
    fontFamily === 'sans' ||
    fontFamily === 'serif' ||
    fontFamily === 'mono' ||
    fontFamily === 'outfit' ||
    fontFamily === 'playfair'
  ) {
    return known
  }
  return fallbackClass
}

/** Resolve semantic region text without `\n\n` delimiter parsing (VRS-118). */
function resolveRoleContent(
  slide: ProjectSlide | null | undefined,
  text: string,
  isScripture: boolean | undefined,
  translationDisplay: TranslationDisplayMode
): RoleContent {
  const content: RoleContent = {}
  if (slide?.roleContent) {
    for (const [role, value] of Object.entries(slide.roleContent)) {
      if (typeof value === 'string' && value) {
        content[role as keyof RoleContent] = value
      }
    }
  }
  if (isScripture && slide?.scripture) {
    const resolved = resolveScriptureBlocks(slide.scripture, translationDisplay)
    content.reference =
      content.reference ??
      (resolved.combinedReference
        ? resolved.combinedReference
        : `${resolved.primary.reference} (${resolved.primary.label})`)
    content.body = content.body ?? resolved.primary.text
    return content
  }
  // Fallback for scripture slides that only have legacy `reference\n\nbody` text
  // (pre-structured payloads / fixtures). Prefer structured `slide.scripture`.
  if (isScripture && text) {
    const sep = '\n\n'
    const idx = text.indexOf(sep)
    if (idx >= 0) {
      if (!content.reference) content.reference = text.slice(0, idx).trim()
      if (!content.body) content.body = text.slice(idx + sep.length)
      return content
    }
  }
  if (text && !content.body) content.body = text
  return content
}

function regionBoxStyle(
  region: DisplayTemplateRegion,
  safeArea?: DisplayTemplate['safeArea']
): CSSProperties {
  const box = regionContentBox(region)
  const safeLeft = safeArea?.left ?? 0
  const safeTop = safeArea?.top ?? 0
  const safeRight = 100 - (safeArea?.right ?? 0)
  const safeBottom = 100 - (safeArea?.bottom ?? 0)
  const clampedLeft = Math.max(safeLeft, box.left)
  const clampedTop = Math.max(safeTop, box.top)
  const clampedRight = Math.min(safeRight, box.left + box.width)
  const clampedBottom = Math.min(safeBottom, box.top + box.height)
  const style: CSSProperties = {
    position: 'absolute',
    left: `${clampedLeft}%`,
    top: `${clampedTop}%`,
    width: `${Math.max(0, clampedRight - clampedLeft)}%`,
    height: `${Math.max(0, clampedBottom - clampedTop)}%`,
    zIndex: region.zIndex,
    display: 'flex',
    flexDirection: 'column',
    alignItems: alignToJustify(region.horizontalAlign),
    justifyContent: alignToJustify(region.verticalAlign),
    textAlign: alignToTextAlign(region.horizontalAlign),
    overflow: 'hidden',
    boxSizing: 'border-box'
  }
  const bs = region.boxStyle
  if (bs.backgroundColor) style.backgroundColor = bs.backgroundColor
  if (bs.borderColor) style.borderColor = bs.borderColor
  if (bs.borderWidth !== undefined) style.borderWidth = bs.borderWidth
  if (bs.borderWidth) style.borderStyle = 'solid'
  if (bs.borderRadius !== undefined) style.borderRadius = bs.borderRadius
  if (bs.opacity !== undefined) style.opacity = bs.opacity
  return style
}

function regionTextStyleCss(region: DisplayTemplateRegion, fallbackColor: string): CSSProperties {
  const chrome = textStyleToCss(region.textStyle)
  // Region boxStyle owns the region fill; highlight is applied on text content instead.
  const rest = { ...chrome }
  delete rest.backgroundColor
  return {
    ...rest,
    color: region.textStyle.color ?? fallbackColor,
    // Font size is set separately via preferredSize → cqw; do not let TextStyle.fontSize override.
    fontSize: undefined
  }
}

function regionFontSize(
  region: DisplayTemplateRegion,
  template: DisplayTemplate,
  _compact: boolean,
  resolvedFontScale?: number
): string {
  void _compact
  // Consume precomputed auto-fit scale only (VRS-120). Never measure here.
  const scale =
    region.sizeMode === 'auto-fit' && typeof resolvedFontScale === 'number' && resolvedFontScale > 0
      ? resolvedFontScale
      : 1
  const pt = region.preferredSizePt * scale
  return `${preferredSizeToCqw(pt, template.referenceWidth)}cqw`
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
  template: templateProp,
  fontClass,
  compact = false,
  playback
}: SlideStageContentProps): React.ReactNode {
  const text = textOverride ?? slide?.text ?? ''
  const richText = slide?.richText
  const template = templateProp ?? PRESENTATION_FULLSCREEN
  const textColor = slide?.textColor || slide?.textStyle?.color || '#ffffff'
  const authoredTextAlign = slide?.textAlign
  const roleContent = resolveRoleContent(slide, text, isScripture, translationDisplay)
  const isAuthoredLowerThird = slide?.layout === 'lower-third'

  const generatedRichTextFontScale = (): number => {
    // Generated auto-fit metadata: scale span fontSize marks proportionally.
    // Region preferred size is already scaled via regionFontSize; spans without
    // marks inherit that size (base textStyle.fontSize stays undefined).
    if (typeof slide?.resolvedFontScale === 'number' && slide.resolvedFontScale > 0) {
      return slide.resolvedFontScale
    }
    return 1
  }

  const renderRegionText = (
    value: string,
    className: string,
    rt = richText,
    baseTextStyle?: TextStyle,
    regionHighlight?: string
  ): React.ReactNode => (
    <div
      className={className}
      style={{
        color: baseTextStyle?.color ?? 'inherit',
        ...(regionHighlight ? { backgroundColor: regionHighlight } : {}),
        ...(authoredTextAlign ? { textAlign: authoredTextAlign } : {})
      }}
    >
      {renderSlideTextContent(value, rt, {
        // Template region chrome (outline/shadow/italic/underline) lives on the region wrapper.
        // Highlight is applied here so it does not replace boxStyle.backgroundColor.
        textStyle: baseTextStyle,
        boxStyle: slide?.boxStyle,
        withBox: Boolean(slide?.boxStyle),
        fontScale:
          rt && slide?.boxStyle?.overflow === 'shrink'
            ? measureAuthoredOverflowFromGeometry(
                rt,
                baseTextStyle ?? slide?.textStyle,
                slide?.boxStyle,
                template.referenceWidth / 2,
                template.referenceHeight / 2
              ).scale
            : generatedRichTextFontScale()
      })}
    </div>
  )

  // Element-based slides keep authored coordinates; template may still supply background only (caller).
  if (slide?.elements && slide.elements.length > 0) {
    return renderElements(slide.elements, fontClass, compact, playback, template)
  }

  // Authored layout modes (imported decks) without free elements — keep legacy branch until VRS-123.
  // lower-third is routed through the template compositor (with imagePath background below).
  if (
    !isScripture &&
    slide?.layout &&
    slide.layout !== 'text-only' &&
    slide.layout !== 'lower-third'
  ) {
    return renderLegacyLayout(
      slide,
      text,
      richText,
      fontClass,
      compact,
      textColor,
      authoredTextAlign,
      (value, className, rt) => renderRegionText(value, className, rt, slide?.textStyle)
    )
  }

  const visibleRegions = [...template.regions]
    .filter((r) => r.visible)
    .sort((a, b) => a.zIndex - b.zIndex)

  const lowerThirdImage =
    isAuthoredLowerThird && slide?.imagePath ? (
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})`, zIndex: 0 }}
        data-lower-third-image
      />
    ) : null

  if (isScripture && slide?.scripture) {
    const resolved = resolveScriptureBlocks(slide.scripture, translationDisplay)
    const hasReferenceRegion = visibleRegions.some((r) => r.role === 'reference')
    return (
      <div
        className="absolute inset-0 z-10 w-full h-full overflow-hidden"
        style={{ containerType: 'size' }}
        data-display-template={template.id}
      >
        {lowerThirdImage}
        {visibleRegions.map((region) => {
          if (region.role === 'reference') {
            const refText = roleContent.reference
            if (!refText) return null
            return (
              <div
                key={region.id}
                data-region-role="reference"
                className={fontClassForStyle(region.textStyle.fontFamily, fontClass)}
                style={{
                  ...regionBoxStyle(region, template.safeArea),
                  ...regionTextStyleCss(region, '#38bdf8'),
                  fontSize: regionFontSize(region, template, compact, slide?.resolvedFontScale),
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase'
                }}
              >
                {refText}
              </div>
            )
          }
          if (region.role === 'body') {
            return (
              <div
                key={region.id}
                data-region-role="body"
                className={fontClassForStyle(region.textStyle.fontFamily, fontClass)}
                style={{
                  ...regionBoxStyle(region, template.safeArea),
                  ...regionTextStyleCss(region, '#ffffff'),
                  fontSize: regionFontSize(region, template, compact, slide?.resolvedFontScale)
                }}
              >
                <ScriptureSlideBody
                  primary={resolved.primary}
                  secondary={resolved.secondary}
                  combinedReference={hasReferenceRegion ? undefined : resolved.combinedReference}
                  arrangement={resolved.arrangement}
                  compact={compact}
                  showReference={!hasReferenceRegion}
                  textStyle={region.textStyle}
                />
              </div>
            )
          }
          const value = roleContent[region.role]
          if (!value) return null
          return (
            <div
              key={region.id}
              data-region-role={region.role}
              className={fontClassForStyle(region.textStyle.fontFamily, fontClass)}
              style={{
                ...regionBoxStyle(region, template.safeArea),
                ...regionTextStyleCss(region, '#ffffff'),
                fontSize: regionFontSize(region, template, compact, slide?.resolvedFontScale)
              }}
            >
              {renderRegionText(
                value,
                'w-full max-w-full break-words whitespace-pre-line',
                undefined,
                undefined,
                region.textStyle.highlight
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div
      className="absolute inset-0 z-10 w-full h-full overflow-hidden"
      style={{ containerType: 'size' }}
      data-display-template={template.id}
    >
      {lowerThirdImage}
      {visibleRegions.map((region) => {
        const value = roleContent[region.role]
        if (!value && region.role !== 'body') return null
        const displayValue = value ?? (region.role === 'body' ? text : '')
        if (!displayValue) return null
        return (
          <div
            key={region.id}
            data-region-role={region.role}
            className={fontClassForStyle(region.textStyle.fontFamily, fontClass)}
            style={{
              ...regionBoxStyle(region, template.safeArea),
              ...regionTextStyleCss(region, textColor),
              fontSize: regionFontSize(region, template, compact, slide?.resolvedFontScale)
            }}
          >
            {renderRegionText(
              displayValue,
              'w-full max-w-full break-words whitespace-pre-line',
              region.role === 'body' ? richText : undefined,
              undefined,
              region.textStyle.highlight
            )}
          </div>
        )
      })}
    </div>
  )
}

function renderLegacyLayout(
  slide: ProjectSlide,
  text: string,
  richText: ProjectSlide['richText'],
  fontClass: string,
  compact: boolean,
  textColor: string,
  authoredTextAlign: ProjectSlide['textAlign'],
  renderText: (value: string, className: string, rt?: ProjectSlide['richText']) => React.ReactNode
): React.ReactNode {
  const textSize = compact ? 'text-[10px]' : 'text-[5vw]'
  const textSizeSm = compact ? 'text-[9px]' : 'text-[4vw]'
  const pad = compact ? 'p-xs' : 'p-[5vw]'
  const padSm = compact ? 'p-xs' : 'p-[4vw]'
  void textColor
  void authoredTextAlign

  switch (slide.layout) {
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
            `flex-1 font-semibold leading-tight text-left break-words select-text ${textSizeSm} ${fontClass}`,
            richText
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
            `flex-1 font-semibold leading-tight text-center break-words select-text pt-xs ${textSizeSm} ${fontClass}`,
            richText
          )}
          {slide.imagePath ? (
            <div
              className="w-full h-[55%] bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
            />
          ) : null}
        </div>
      )

    default:
      return (
        <div className={`flex-1 flex items-center justify-center z-10 w-full h-full ${pad}`}>
          {renderText(
            text,
            `font-bold text-center leading-tight break-words max-w-[95%] select-text ${textSize} ${fontClass}`,
            richText
          )}
        </div>
      )
  }
}

function renderElements(
  elements: SlideElement[],
  fontClass: string,
  _compact: boolean,
  playback: SlideStageContentProps['playback'],
  template: DisplayTemplate
): React.JSX.Element {
  void _compact
  return (
    <div
      className="absolute inset-0 z-10 w-full h-full overflow-hidden"
      style={{ containerType: 'size' }}
      data-display-template={template.id}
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
          const fontSize = `${(ptSize / template.referenceWidth) * 100}cqw`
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
                        Math.max(40, ((el.w ?? 100) / 100) * template.referenceWidth),
                        Math.max(24, ((el.h ?? 100) / 100) * template.referenceHeight)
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
