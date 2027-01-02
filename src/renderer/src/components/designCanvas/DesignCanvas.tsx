import { TransformInspector } from './TransformInspector'
import { useMemo } from 'react'
import { type SafeAreaInsets, type SnapGuide } from '@shared/designCanvas'
import {
  isOperatorGroupId,
  resolveElementStyles,
  type NativeDeckDocument,
  type NativeElement,
  type NativeSlide,
  type Transform
} from '@shared/slideDocuments'
import { toLocalFileUrl } from '../../../../shared/utils'
import { measureAuthoredOverflowFromGeometry } from '@shared/slideDocuments'
import { renderRichTextDocument } from '../../utils/renderRichTextDocument'
import {
  renderNativeImage,
  renderNativeShape,
  renderNativeVideoPlaceholder
} from '../../utils/renderNativeElements'
import { InteractiveBoxCanvas, type InteractiveBoxItem } from './InteractiveBoxCanvas'

import { useCanvasElementSelection } from './useCanvasElementSelection'

export interface DesignCanvasProps {
  onEditText?: (element: NativeElement) => void
  inlineId?: string | null
  inlineEditor?: React.ReactNode
  slide: NativeSlide
  /** When provided, named style refs are resolved for on-canvas rendering while editing. */
  document?: NativeDeckDocument
  referenceWidth: number
  referenceHeight: number
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  guides?: readonly SnapGuide[]
  safeArea?: SafeAreaInsets | null
  className?: string
  /** Exposed for tests / parent Escape handling. */
  selectionRef?: React.MutableRefObject<ReturnType<typeof useCanvasElementSelection> | null>
  gestureCancelRef?: React.MutableRefObject<(() => void) | null>
  onSelectionChange?: (selectedIds: string[], primaryId: string | null) => void
  /** Select element ids from layers panel (includes locked). */
  externalSelectionIds?: readonly string[] | null
  onRelinkAsset?: (elementId: string) => void
  assetExists?: (path: string) => boolean
}

type ElementBoxItem = InteractiveBoxItem & { element: NativeElement }

function elementLabel(element: NativeElement): string {
  if (element.name?.trim()) return element.name.trim()
  if (element.kind === 'richText') {
    const text = element.content.blocks
      .map((block) => block.spans.map((span) => span.text).join(''))
      .join(' ')
      .trim()
    return text.slice(0, 40) || 'Text'
  }
  if (element.kind === 'image') return 'Image'
  if (element.kind === 'video') return 'Video'
  return `Shape (${element.shapeType})`
}

function renderElementContent(
  element: NativeElement,
  referenceWidth: number,
  referenceHeight: number,
  options: {
    onRelinkAsset?: (elementId: string) => void
    assetExists?: (path: string) => boolean
    document?: NativeDeckDocument
  }
): React.ReactNode {
  if (element.kind === 'image') {
    return renderNativeImage(element, {
      assetExists: options.assetExists,
      showMissingChrome: true,
      onRelink: options.onRelinkAsset
    })
  }
  if (element.kind === 'video') {
    return renderNativeVideoPlaceholder(element, {
      assetExists: options.assetExists,
      showMissingChrome: true,
      onRelink: options.onRelinkAsset
    })
  }
  const resolved = options.document ? resolveElementStyles(options.document, element) : {}
  if (element.kind === 'shape') {
    const boxStyle = resolved.boxStyle ?? element.boxStyle
    return renderNativeShape({ ...element, boxStyle })
  }
  if (element.kind !== 'richText') return null
  const textStyle = resolved.textStyle ?? element.textStyle
  const boxStyle = resolved.boxStyle ?? element.boxStyle
  const overflow = measureAuthoredOverflowFromGeometry(
    element.content,
    textStyle,
    boxStyle,
    Math.max(40, (element.transform.w / 100) * referenceWidth),
    Math.max(24, (element.transform.h / 100) * referenceHeight)
  )
  const text = element.content.blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
  const effectiveFontSize = textStyle?.fontSize ?? 48
  const fontSizeCss = `${(effectiveFontSize / referenceWidth) * 100}cqw`
  return (
    <div className="relative h-full w-full overflow-hidden font-semibold leading-[1.2]">
      {renderRichTextDocument(element.content, {
        textStyle: textStyle ?? { color: '#ffffff' },
        boxStyle,
        withBox: true,
        referenceWidth,
        fontScale: overflow.scale,
        className: 'h-full w-full text-center',
        style: {
          fontSize: fontSizeCss,
          color: textStyle?.color || '#ffffff'
        }
      })}
      {!text.trim() ? (
        <span
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/50"
          style={{ fontSize: fontSizeCss }}
        >
          Text
        </span>
      ) : null}
    </div>
  )
}

export function DesignCanvas({
  onEditText,
  inlineId,
  inlineEditor,
  slide,
  document,
  referenceWidth,
  referenceHeight,
  onCommitTransforms,
  guides = [],
  safeArea = { top: 5, right: 5, bottom: 5, left: 5 },
  className,
  selectionRef,
  gestureCancelRef,
  onSelectionChange,
  externalSelectionIds,
  onRelinkAsset,
  assetExists
}: DesignCanvasProps): React.JSX.Element {
  const items: ElementBoxItem[] = useMemo(
    () =>
      slide.elements.map((element) => ({
        id: element.id,
        transform: element.transform,
        zIndex: element.zIndex,
        locked: element.locked,
        ...(isOperatorGroupId(element.groupId) ? { groupId: element.groupId } : {}),
        element
      })),
    [slide.elements]
  )

  const background = slide.background
  const stageStyle: React.CSSProperties = {
    containerType: 'size',
    backgroundColor:
      background?.kind === 'color'
        ? background.color
        : background?.kind === 'none'
          ? 'transparent'
          : '#000',
    backgroundImage:
      background?.kind === 'image' ? `url(${toLocalFileUrl(background.asset.path)})` : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center'
  }

  return (
    <InteractiveBoxCanvas
      fillAvailableHeight
      items={items}
      referenceWidth={referenceWidth}
      referenceHeight={referenceHeight}
      onCommitTransforms={onCommitTransforms}
      guides={guides}
      safeArea={safeArea}
      className={className}
      hostClassName="relative min-w-0 w-full h-full overflow-hidden rounded border border-border bg-background-secondary touch-none select-none outline-none"
      stageStyle={stageStyle}
      selectionRef={selectionRef}
      gestureCancelRef={gestureCancelRef}
      onSelectionChange={onSelectionChange}
      externalSelectionIds={externalSelectionIds}
      allowRotation
      focusHostOnPointerDown
      canvasTestId="design-canvas"
      stageTestId="design-canvas-stage"
      zoomTestId="canvas-zoom"
      canvasAriaLabel="Slide design canvas"
      getItemProps={({ element }, { selected }) => ({
        onDoubleClick: () => onEditText?.(element),
        'data-testid': `canvas-element-${element.id}`,
        'data-element-id': element.id,
        'data-locked': element.locked ? 'true' : 'false',
        'data-hidden': element.hidden ? 'true' : 'false',
        'aria-label': elementLabel(element),
        'aria-selected': selected,
        style: {
          opacity: element.hidden ? 0.35 : undefined,
          pointerEvents: element.locked ? 'none' : undefined
        }
      })}
      renderInspector={
        onEditText
          ? undefined
          : ({ primaryId, primaryTransform, commitTransform }) =>
              primaryId ? (
                <TransformInspector
                  transform={primaryTransform}
                  onChange={commitTransform}
                  disabled={Boolean(slide.elements.find((el) => el.id === primaryId)?.locked)}
                />
              ) : null
      }
      renderItem={({ element }) => {
        if (inlineId === element.id && element.kind === 'richText') {
          const resolved = document ? resolveElementStyles(document, element) : {}
          const textStyle = resolved.textStyle ?? element.textStyle
          const boxStyle = resolved.boxStyle ?? element.boxStyle
          const effectiveFontSize = textStyle?.fontSize ?? 48
          const padding =
            boxStyle?.padding === undefined
              ? undefined
              : typeof boxStyle.padding === 'number'
                ? `${boxStyle.padding}px`
                : `${boxStyle.padding.top}px ${boxStyle.padding.right}px ${boxStyle.padding.bottom}px ${boxStyle.padding.left}px`
          return (
            <div
              data-canvas-interactive="true"
              className="relative h-full w-full overflow-auto select-text font-semibold leading-[1.2] text-center"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent:
                  boxStyle?.verticalAlign === 'top'
                    ? 'flex-start'
                    : boxStyle?.verticalAlign === 'bottom'
                      ? 'flex-end'
                      : 'center',
                alignItems:
                  boxStyle?.horizontalAlign === 'left'
                    ? 'flex-start'
                    : boxStyle?.horizontalAlign === 'right'
                      ? 'flex-end'
                      : 'center',
                backgroundColor: boxStyle?.backgroundColor,
                borderColor: boxStyle?.borderColor,
                borderWidth: boxStyle?.borderWidth,
                borderStyle: boxStyle?.borderWidth ? 'solid' : undefined,
                borderRadius: boxStyle?.borderRadius,
                padding,
                fontSize: `${(effectiveFontSize / referenceWidth) * 100}cqw`,
                color: textStyle?.color || '#ffffff'
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {inlineEditor}
            </div>
          )
        }
        if (inlineId === element.id) {
          return (
            <div
              data-canvas-interactive="true"
              className="h-full overflow-auto select-text"
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {inlineEditor}
            </div>
          )
        }
        return renderElementContent(element, referenceWidth, referenceHeight, {
          onRelinkAsset,
          assetExists,
          document
        })
      }}
    />
  )
}
