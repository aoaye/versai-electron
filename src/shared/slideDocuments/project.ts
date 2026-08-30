import type { ProjectSlide, SlideElement } from '../types'
import { LEGACY_FLAT_GROUP, LEGACY_LAYOUT_IMAGE_GROUP, LEGACY_LAYOUT_TEXT_GROUP } from './migrate'
import type { NativeDeckDocument, NativeElement, NativeRichTextElement, NativeSlide } from './types'

function richTextToString(element: NativeRichTextElement): string {
  return element.content.blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
}

function projectElement(element: NativeElement): SlideElement | null {
  const transform = {
    ...element.transform,
    ...(element.transform.rotation !== undefined && element.transform.rotation !== 0
      ? { rotation: element.transform.rotation }
      : {})
  }
  if (element.kind === 'richText') {
    const block = element.content.blocks[0]
    return {
      type: 'text',
      ...transform,
      text: richTextToString(element),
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
      ...transform,
      imagePath: element.asset.path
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

  return {
    id: slide.id,
    text,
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
  return doc.slides.map(projectSlide)
}
