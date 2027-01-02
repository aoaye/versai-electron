import { preferredSizeToCqw } from '@shared/displayTemplates/geometry'
import React from 'react'
import type {
  BoxStyle,
  RichTextBlock,
  RichTextDocument,
  RichTextSpan,
  TextMark,
  TextStyle
} from '@shared/slideDocuments'
import { documentFromPlainText, markdownToRichText } from '@shared/slideDocuments'

export interface RenderRichTextOptions {
  textStyle?: TextStyle
  boxStyle?: BoxStyle
  /** Scale applied by shrink overflow (1 = authored). */
  fontScale?: number
  /** Slide and canvas text follows the stage width. Editing fields keep CSS points. */
  referenceWidth?: number
  className?: string
  style?: React.CSSProperties
  /** When true, wrap with box chrome (fill/padding/border). */
  withBox?: boolean
}

/** Map TextStyle chrome (outline/shadow/highlight/italic/underline/…) to CSS. */
export function textStyleToCss(base?: TextStyle, fontScale = 1): React.CSSProperties {
  return marksToStyle(undefined, base, fontScale)
}

function marksToStyle(
  marks: TextMark[] | undefined,
  base?: TextStyle,
  fontScale = 1,
  referenceWidth?: number
): React.CSSProperties {
  const fontSize = (size: number): string =>
    referenceWidth
      ? `${preferredSizeToCqw(size * fontScale, referenceWidth)}cqw`
      : `${size * fontScale}pt`
  const style: React.CSSProperties = {}
  if (base?.color) style.color = base.color
  if (base?.fontFamily) style.fontFamily = base.fontFamily
  if (base?.fontSize !== undefined) style.fontSize = fontSize(base.fontSize)
  if (base?.letterSpacing !== undefined) style.letterSpacing = `${base.letterSpacing}px`
  if (base?.lineHeight !== undefined) style.lineHeight = base.lineHeight
  if (base?.bold) style.fontWeight = 700
  if (base?.italic) style.fontStyle = 'italic'
  if (base?.underline) style.textDecoration = 'underline'
  if (base?.strikethrough) {
    style.textDecoration = style.textDecoration
      ? `${style.textDecoration} line-through`
      : 'line-through'
  }
  if (base?.highlight) style.backgroundColor = base.highlight
  if (base?.outline) {
    style.WebkitTextStroke = `${base.outline.width}px ${base.outline.color}`
  }
  if (base?.shadow) {
    style.textShadow = `${base.shadow.offsetX}px ${base.shadow.offsetY}px ${base.shadow.blur}px ${base.shadow.color}`
  }

  for (const mark of marks ?? []) {
    switch (mark.type) {
      case 'bold':
        style.fontWeight = 700
        break
      case 'italic':
        style.fontStyle = 'italic'
        break
      case 'underline':
        style.textDecoration = style.textDecoration?.toString().includes('line-through')
          ? 'underline line-through'
          : 'underline'
        break
      case 'strikethrough':
        style.textDecoration = style.textDecoration?.toString().includes('underline')
          ? 'underline line-through'
          : 'line-through'
        break
      case 'color':
        style.color = mark.value
        break
      case 'highlight':
        style.backgroundColor = mark.value
        break
      case 'fontSize':
        style.fontSize = fontSize(mark.value)
        break
      case 'fontFamily':
        style.fontFamily = mark.value
        break
      case 'letterSpacing':
        style.letterSpacing = `${mark.value}px`
        break
      case 'outline':
        style.WebkitTextStroke = `${mark.width}px ${mark.color}`
        break
      case 'shadow':
        style.textShadow = `${mark.offsetX}px ${mark.offsetY}px ${mark.blur}px ${mark.color}`
        break
      case 'superscript':
        style.verticalAlign = 'super'
        style.fontSize = '0.75em'
        break
      case 'subscript':
        style.verticalAlign = 'sub'
        style.fontSize = '0.75em'
        break
    }
  }
  return style
}

function paddingToCss(padding: BoxStyle['padding']): string | undefined {
  if (padding === undefined) return undefined
  if (typeof padding === 'number') return `${padding}px`
  return `${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px`
}

function renderSpan(
  span: RichTextSpan,
  key: string,
  textStyle?: TextStyle,
  fontScale = 1,
  referenceWidth?: number
): React.ReactNode {
  return (
    <span key={key} style={marksToStyle(span.marks, textStyle, fontScale, referenceWidth)}>
      {span.text}
    </span>
  )
}

function numberedOrdinal(blocks: RichTextBlock[], index: number): number {
  let n = 0
  for (let i = 0; i <= index; i++) {
    if (blocks[i]!.type === 'numbered') n += 1
    else n = 0
  }
  return Math.max(1, n)
}

function renderBlock(
  block: RichTextBlock,
  key: string,
  textStyle?: TextStyle,
  fontScale = 1,
  paragraphSpacing?: number,
  ordinal?: number,
  referenceWidth?: number
): React.ReactNode {
  const align = block.align ?? 'left'
  const listMarker =
    block.type === 'bullet' ? '•' : block.type === 'numbered' ? `${ordinal ?? 1}.` : undefined
  const isEmpty = block.spans.every((span) => span.text.length === 0)
  return (
    <div
      key={key}
      data-rich-block={block.type}
      data-list-marker={listMarker}
      style={{
        textAlign: align,
        marginBottom: paragraphSpacing !== undefined ? `${paragraphSpacing}px` : undefined,
        paddingLeft: block.indent ? `${block.indent * 16}px` : undefined,
        minHeight: '1.2em',
        whiteSpace: 'pre-wrap'
      }}
    >
      {isEmpty ? (
        <br />
      ) : (
        block.spans.map((span, index) =>
          renderSpan(span, `${key}-${index}`, textStyle, fontScale, referenceWidth)
        )
      )}
    </div>
  )
}

/**
 * Inert presentation renderer for structured rich text.
 * Links are never interactive — labels only (imported markdown strips hrefs).
 */
export function renderRichTextDocument(
  document: RichTextDocument,
  options: RenderRichTextOptions = {}
): React.ReactNode {
  const fontScale = options.fontScale ?? 1
  const body = (
    <div
      className={options.withBox ? undefined : options.className}
      style={options.withBox ? undefined : options.style}
    >
      {document.blocks.map((block, index) =>
        renderBlock(
          block,
          `b${index}`,
          options.textStyle,
          fontScale,
          options.textStyle?.paragraphSpacing,
          block.type === 'numbered' ? numberedOrdinal(document.blocks, index) : undefined,
          options.referenceWidth
        )
      )}
    </div>
  )

  if (!options.withBox) return body

  const box = options.boxStyle
  return (
    <div
      className={options.className}
      style={{
        backgroundColor: box?.backgroundColor,
        borderColor: box?.borderColor,
        borderWidth: box?.borderWidth,
        borderStyle: box?.borderWidth ? 'solid' : undefined,
        borderRadius: box?.borderRadius,
        opacity: box?.opacity,
        padding: paddingToCss(box?.padding),
        display: 'flex',
        flexDirection: 'column',
        justifyContent:
          box?.verticalAlign === 'top'
            ? 'flex-start'
            : box?.verticalAlign === 'bottom'
              ? 'flex-end'
              : 'center',
        alignItems:
          box?.horizontalAlign === 'left'
            ? 'flex-start'
            : box?.horizontalAlign === 'right'
              ? 'flex-end'
              : 'center',
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        ...options.style
      }}
    >
      {body}
    </div>
  )
}

/** Prefer structured rich text; fall back to markdown→marks then plain. Never emits interactive links. */
export function renderSlideTextContent(
  text: string,
  richText?: RichTextDocument | null,
  options: RenderRichTextOptions = {}
): React.ReactNode {
  if (richText && richText.blocks.length > 0) {
    return renderRichTextDocument(richText, options)
  }
  if (/(\*\*|__|~~|\[[^\]]+\]\([^)]+\))/.test(text)) {
    return renderRichTextDocument(markdownToRichText(text), options)
  }
  return renderRichTextDocument(documentFromPlainText(text), options)
}
