import type { ProjectSlide } from '../types'
import {
  LEGACY_LAYOUT_IMAGE_GROUP,
  LEGACY_LAYOUT_TEXT_GROUP,
  migrateNativeDeckDocument
} from './migrate'
import { projectNativeDeckForPresentation } from './project'
import { stableUuid } from './stableIds'
import type {
  NativeDeckDocument,
  NativeElement,
  NativeRichTextElement,
  NativeSlide,
  NativeSlideBackground
} from './types'

function richTextToString(element: NativeRichTextElement): string {
  return element.content.blocks
    .map((block) => block.spans.map((span) => span.text).join(''))
    .join('\n')
}

function setRichTextString(element: NativeRichTextElement, text: string): NativeRichTextElement {
  const firstBlock = element.content.blocks[0]
  if (!firstBlock) {
    return {
      ...element,
      content: {
        blocks: [{ type: 'paragraph', spans: [{ text }] }]
      }
    }
  }
  if (richTextToString(element) === text) return element
  return {
    ...element,
    content: {
      blocks: [
        {
          ...firstBlock,
          spans: [
            { text, ...(firstBlock.spans[0]?.marks ? { marks: firstBlock.spans[0].marks } : {}) }
          ]
        },
        ...element.content.blocks.slice(1)
      ]
    }
  }
}

function backgroundFromProject(slide: ProjectSlide): NativeSlideBackground | undefined {
  switch (slide.backgroundType) {
    case 'color':
      return { kind: 'color', color: slide.backgroundColor || '' }
    case 'image':
      return { kind: 'image', asset: { kind: 'path', path: slide.backgroundImage || '' } }
    case 'video':
      return { kind: 'video', asset: { kind: 'path', path: slide.backgroundImage || '' } }
    case 'none':
      return { kind: 'none' }
    default:
      return undefined
  }
}

function projectableElements(elements: NativeElement[]): NativeElement[] {
  return elements.filter((element) => element.kind === 'richText' || element.kind === 'image')
}

function applyProjectSlideToNativeSlide(prior: NativeSlide, slide: ProjectSlide): NativeSlide {
  const background = backgroundFromProject(slide)
  let elements = [...prior.elements]
  const projectables = projectableElements(elements)
  const primaryText =
    projectables.find((element): element is NativeRichTextElement => element.kind === 'richText') ??
    null

  if (primaryText) {
    elements = elements.map((element) => {
      if (element.id !== primaryText.id) return element
      const updated = setRichTextString(primaryText, slide.text || '')
      return {
        ...updated,
        ...(updated.groupId?.startsWith(LEGACY_LAYOUT_TEXT_GROUP)
          ? { groupId: `${LEGACY_LAYOUT_TEXT_GROUP}${slide.layout || 'unset'}` }
          : {}),
        ...(slide.textColor !== undefined
          ? { textStyle: { ...updated.textStyle, color: slide.textColor } }
          : {})
      }
    })
  }

  const projectedLegacy = Array.isArray(slide.elements) ? slide.elements : []
  if (projectedLegacy.length > 0) {
    const targets = projectables.filter((element) => element.id !== primaryText?.id)
    let legacyIndex = 0
    for (const legacy of projectedLegacy) {
      const target = targets[legacyIndex]
      legacyIndex += 1
      if (!target) continue
      elements = elements.map((element) => {
        if (element.id !== target.id) return element
        if (element.kind === 'richText' && legacy.type === 'text') {
          return setRichTextString(element, legacy.text || '')
        }
        if (element.kind === 'image' && legacy.type === 'image') {
          return {
            ...element,
            transform: {
              x: legacy.x,
              y: legacy.y,
              w: legacy.w,
              h: legacy.h,
              ...(legacy.rotation !== undefined && legacy.rotation !== 0
                ? { rotation: legacy.rotation }
                : {})
            },
            asset: { kind: 'path', path: legacy.imagePath || '' }
          }
        }
        return element
      })
    }
  } else if ('imagePath' in slide) {
    const layoutImage = elements.find(
      (element) =>
        element.kind === 'image' && element.groupId?.startsWith(LEGACY_LAYOUT_IMAGE_GROUP)
    )
    if (slide.imagePath === undefined) {
      elements = elements.filter((element) => element.id !== layoutImage?.id)
    } else if (layoutImage?.kind === 'image') {
      elements = elements.map((element) =>
        element.id === layoutImage.id
          ? {
              ...layoutImage,
              groupId: `${LEGACY_LAYOUT_IMAGE_GROUP}${slide.layout || 'unset'}`,
              asset: { kind: 'path', path: slide.imagePath || '' },
              objectFit: slide.layout === 'lower-third' ? 'cover' : 'contain'
            }
          : element
      )
    } else {
      elements.push({
        kind: 'image',
        id: stableUuid(`native-deck:v1:element:${slide.id}:layout-image`),
        transform: { x: 0, y: 0, w: 100, h: 100 },
        zIndex: Math.max(-1, ...elements.map((element) => element.zIndex)) + 1,
        groupId: `${LEGACY_LAYOUT_IMAGE_GROUP}${slide.layout || 'unset'}`,
        asset: { kind: 'path', path: slide.imagePath },
        objectFit: slide.layout === 'lower-third' ? 'cover' : 'contain'
      })
    }
  }

  return {
    ...prior,
    ...(slide.notes !== undefined ? { notes: slide.notes } : { notes: prior.notes }),
    ...(slide.transition !== undefined
      ? { transition: slide.transition }
      : { transition: prior.transition }),
    ...(slide.transitionDuration !== undefined
      ? { transitionDuration: slide.transitionDuration }
      : { transitionDuration: prior.transitionDuration }),
    ...(slide.duration !== undefined ? { duration: slide.duration } : { duration: prior.duration }),
    ...(background ? { background } : { background: prior.background }),
    elements
  }
}

function slidesProjectionEqual(a: ProjectSlide[], b: ProjectSlide[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Defaults SlideDeckEditor applies when hydrating projected slides into local state. */
export function withEditorSlideDefaults(slides: ProjectSlide[]): ProjectSlide[] {
  return slides.map((slide) => ({
    layout: 'text-only' as const,
    textColor: '#ffffff',
    backgroundType: 'color' as const,
    backgroundColor: '#000000',
    transition: 'fade' as const,
    duration: 0,
    ...slide
  }))
}

/**
 * Rebuild a native document from the editor's ProjectSlide projection while
 * retaining native-only fields from the previously loaded document.
 * Unchanged projections return the base document reference as a true no-op.
 */
export function syncEditorSlidesIntoDocument(
  slides: ProjectSlide[],
  base?: NativeDeckDocument
): NativeDeckDocument {
  if (!base) return migrateNativeDeckDocument(slides)

  const baseline = withEditorSlideDefaults(projectNativeDeckForPresentation(base))
  if (slidesProjectionEqual(baseline, slides)) {
    return base
  }

  const priorById = new Map(base.slides.map((slide) => [slide.id, slide]))
  const migratedNew = migrateNativeDeckDocument(slides)
  const migratedById = new Map(migratedNew.slides.map((slide) => [slide.id, slide]))

  return {
    schemaVersion: base.schemaVersion,
    referenceWidth: base.referenceWidth,
    referenceHeight: base.referenceHeight,
    resources: base.resources,
    slides: slides.map((slide) => {
      const prior = priorById.get(slide.id)
      if (prior) return applyProjectSlideToNativeSlide(prior, slide)
      return migratedById.get(slide.id) ?? migrateNativeDeckDocument([slide]).slides[0]
    })
  }
}
