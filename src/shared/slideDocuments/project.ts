import type { ProjectSlide, SlideElement } from '../types'
import { LEGACY_FLAT_GROUP, LEGACY_LAYOUT_IMAGE_GROUP, LEGACY_LAYOUT_TEXT_GROUP } from './migrate'
import type {
  NativeDeckDocument,
  NativeElement,
  NativeRichTextElement,
  NativeSlide,
  RichTextDocument,
  TextStyle
} from './types'
import { bakeDocumentStyles } from './styleResolve'

function richTextToString(element: NativeRichTextElement): string {
  return element.content.blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
}

/** True when content has marks, lists, or multi-span structure beyond legacy flat text. */
function isStructuredRichText(content: RichTextDocument): boolean {
  if (content.blocks.length !== 1) return true
  const block = content.blocks[0]!
  if (block.type !== 'paragraph') return true
  if ((block.indent ?? 0) > 0) return true
  if (block.spans.length !== 1) return true
  const marks = block.spans[0]?.marks
  return Boolean(marks && marks.length > 0)
}

function hasExtendedTextStyle(style: TextStyle | undefined): boolean {
  if (!style) return false
  return (
    style.bold !== undefined ||
    style.italic !== undefined ||
    style.underline !== undefined ||
    style.strikethrough !== undefined ||
    style.letterSpacing !== undefined ||
    style.lineHeight !== undefined ||
    style.paragraphSpacing !== undefined ||
    style.highlight !== undefined ||
    style.outline !== undefined ||
    style.shadow !== undefined
  )
}

function projectElement(element: NativeElement): SlideElement | null {
  if (element.hidden) return null
  const transform = {
    ...element.transform,
    ...(element.transform.rotation !== undefined && element.transform.rotation !== 0
      ? { rotation: element.transform.rotation }
      : {})
  }
  const common = {
    ...transform,
    ...(element.name !== undefined ? { name: element.name } : {})
  }
  if (element.kind === 'richText') {
    const block = element.content.blocks[0]
    const structured = isStructuredRichText(element.content)
    return {
      type: 'text',
      ...common,
      text: richTextToString(element),
      ...(structured ? { richText: element.content } : {}),
      ...(hasExtendedTextStyle(element.textStyle) || (structured && element.textStyle)
        ? { textStyle: element.textStyle }
        : {}),
      ...(element.boxStyle ? { boxStyle: element.boxStyle } : {}),
      ...(element.textStyle?.color ? { color: element.textStyle.color } : {}),
      ...(element.textStyle?.fontSize !== undefined
        ? { fontSize: element.textStyle.fontSize }
        : {}),
      ...(element.textStyle?.fontFamily ? { fontFamily: element.textStyle.fontFamily } : {}),
      ...(block?.align ? { align: block.align } : {})
    }
  }
  if (element.kind === 'image') {
    return {
      type: 'image',
      ...common,
      imagePath: element.asset.path,
      ...(element.objectFit ? { objectFit: element.objectFit } : {}),
      ...(element.crop ? { crop: element.crop } : {}),
      ...(element.focalPoint ? { focalPoint: element.focalPoint } : {})
    }
  }
  if (element.kind === 'shape') {
    return {
      type: 'shape',
      ...common,
      shapeType: element.shapeType,
      ...(element.boxStyle ? { boxStyle: element.boxStyle } : {})
    }
  }
  if (element.kind === 'video') {
    return {
      type: 'video',
      ...common,
      videoPath: element.asset.path,
      ...(element.muted !== undefined ? { muted: element.muted } : {}),
      ...(element.loop !== undefined ? { loop: element.loop } : {}),
      ...(element.poster ? { posterPath: element.poster.path } : {})
    }
  }
  return null
}

function projectBackground(
  slide: NativeSlide
): Pick<ProjectSlide, 'backgroundType' | 'backgroundColor' | 'backgroundImage'> {
  switch (slide.background?.kind) {
    case 'color':
      return { backgroundType: 'color', backgroundColor: slide.background.color }
    case 'image':
      return { backgroundType: 'image', backgroundImage: slide.background.asset.path }
    case 'video':
      return { backgroundType: 'video', backgroundImage: slide.background.asset.path }
    case 'none':
      return { backgroundType: 'none' }
    default:
      return {}
  }
}

function projectSlide(slide: NativeSlide): ProjectSlide {
  const orderedElements = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex)
  const flatMarker = orderedElements.find(
    (element): element is NativeRichTextElement =>
      element.kind === 'richText' && element.groupId === LEGACY_FLAT_GROUP
  )
  const layoutTextMarker = orderedElements.find(
    (element): element is NativeRichTextElement =>
      element.kind === 'richText' && element.groupId?.startsWith(LEGACY_LAYOUT_TEXT_GROUP) === true
  )
  const layoutImageMarker = orderedElements.find(
    (element) => element.kind === 'image' && element.groupId?.startsWith(LEGACY_LAYOUT_IMAGE_GROUP)
  )
  const projectionMarkers = new Set(
    [flatMarker, layoutTextMarker, layoutImageMarker].filter(
      (element): element is NativeElement => element !== undefined
    )
  )
  const projectedElements = orderedElements
    .filter((element) => !projectionMarkers.has(element))
    .map(projectElement)
    .filter((element): element is SlideElement => element !== null)
  const primaryText =
    flatMarker || layoutTextMarker || orderedElements.find((element) => element.kind === 'richText')
  const text = primaryText?.kind === 'richText' ? richTextToString(primaryText) : ''
  const layoutToken = layoutTextMarker?.groupId?.slice(LEGACY_LAYOUT_TEXT_GROUP.length)
  const textColor =
    flatMarker?.textStyle?.color ||
    layoutTextMarker?.textStyle?.color ||
    (primaryText?.kind === 'richText' ? primaryText.textStyle?.color : undefined)

  const structuredPrimary =
    primaryText?.kind === 'richText' ? isStructuredRichText(primaryText.content) : false
  // Layout/flat markers are omitted from elements[]; carry their align on the slide projection.
  const markerPrimary = flatMarker || layoutTextMarker
  const primaryAlign =
    markerPrimary?.kind === 'richText' ? markerPrimary.content.blocks[0]?.align : undefined

  return {
    id: slide.id,
    text,
    ...(structuredPrimary && primaryText?.kind === 'richText'
      ? { richText: primaryText.content }
      : {}),
    ...(primaryText?.kind === 'richText' && hasExtendedTextStyle(primaryText.textStyle)
      ? { textStyle: primaryText.textStyle }
      : {}),
    ...(primaryText?.kind === 'richText' && primaryText.boxStyle
      ? { boxStyle: primaryText.boxStyle }
      : {}),
    ...(primaryAlign ? { textAlign: primaryAlign } : {}),
    ...(layoutToken && layoutToken !== 'unset'
      ? { layout: layoutToken as ProjectSlide['layout'] }
      : {}),
    ...(textColor !== undefined ? { textColor } : {}),
    ...(layoutImageMarker?.kind === 'image' ? { imagePath: layoutImageMarker.asset.path } : {}),
    ...projectBackground(slide),
    ...(slide.transition !== undefined ? { transition: slide.transition } : {}),
    ...(slide.transitionDuration !== undefined
      ? { transitionDuration: slide.transitionDuration }
      : {}),
    ...(slide.duration !== undefined ? { duration: slide.duration } : {}),
    ...(slide.notes !== undefined ? { notes: slide.notes } : {}),
    ...(projectedElements.length > 0 ? { elements: projectedElements } : {})
  }
}

export function projectNativeDeckForPresentation(doc: NativeDeckDocument): ProjectSlide[] {
  const baked = bakeDocumentStyles(doc)
  return baked.slides.map(projectSlide)
}
