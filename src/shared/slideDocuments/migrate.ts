import type { ProjectSlide, SlideElement } from '../types'
import { stableUuid } from './stableIds'
import {
  DEFAULT_REFERENCE_HEIGHT,
  DEFAULT_REFERENCE_WIDTH,
  NATIVE_DECK_SCHEMA_VERSION,
  type NativeDeckDocument,
  type NativeElement,
  type NativeRichTextElement,
  type NativeSlide,
  type NativeSlideBackground,
  type RichTextDocument
} from './types'
import { withBuiltInDesignResources } from './builtins'

export interface LegacySlideDeck {
  type?: string
  loop?: boolean
  slides: ProjectSlide[]
}

export interface MigrateNativeDeckOptions {
  loop?: boolean
}

export const LEGACY_PROJECTION_GROUP_PREFIX = '__versai_legacy_projection__'
export const LEGACY_FLAT_GROUP = `${LEGACY_PROJECTION_GROUP_PREFIX}:flat`
export const LEGACY_LAYOUT_TEXT_GROUP = `${LEGACY_PROJECTION_GROUP_PREFIX}:layout-text:`
export const LEGACY_LAYOUT_IMAGE_GROUP = `${LEGACY_PROJECTION_GROUP_PREFIX}:layout-image:`

function richTextDocument(text: string, align?: SlideElement['align']): RichTextDocument {
  return {
    blocks: [
      {
        type: 'paragraph',
        ...(align ? { align } : {}),
        spans: [{ text }]
      }
    ]
  }
}

function textElement(
  slideId: string,
  index: number,
  text: string,
  zIndex: number,
  options?: {
    id?: string
    groupId?: string
    source?: SlideElement
  }
): NativeRichTextElement {
  const source = options?.source
  const textStyle = {
    ...(source?.color ? { color: source.color } : {}),
    ...(source?.fontSize !== undefined ? { fontSize: source.fontSize } : {}),
    ...(source?.fontFamily ? { fontFamily: source.fontFamily } : {})
  }
  return {
    kind: 'richText',
    id: options?.id || stableUuid(`native-deck:v1:element:${slideId}:${index}:richText`),
    transform: source
      ? {
          x: source.x,
          y: source.y,
          w: source.w,
          h: source.h,
          ...(source.rotation !== undefined && source.rotation !== 0
            ? { rotation: source.rotation }
            : {})
        }
      : { x: 0, y: 0, w: 100, h: 100 },
    zIndex,
    ...(options?.groupId ? { groupId: options.groupId } : {}),
    ...(Object.keys(textStyle).length > 0 ? { textStyle } : {}),
    content: richTextDocument(text, source?.align)
  }
}

function migrateElement(slideId: string, element: SlideElement, index: number): NativeElement {
  const legacyId =
    typeof (element as SlideElement & { id?: unknown }).id === 'string'
      ? (element as SlideElement & { id: string }).id
      : undefined
  if (element.type === 'image') {
    return {
      kind: 'image',
      id: legacyId || stableUuid(`native-deck:v1:element:${slideId}:${index}:image`),
      transform: {
        x: element.x,
        y: element.y,
        w: element.w,
        h: element.h,
        ...(element.rotation !== undefined && element.rotation !== 0
          ? { rotation: element.rotation }
          : {})
      },
      zIndex: index,
      asset: { kind: 'path', path: element.imagePath || '' },
      ...(element.objectFit ? { objectFit: element.objectFit } : {}),
      ...(element.crop ? { crop: element.crop } : {}),
      ...(element.focalPoint ? { focalPoint: element.focalPoint } : {})
    }
  }
  if (element.type === 'shape') {
    return {
      kind: 'shape',
      id: legacyId || stableUuid(`native-deck:v1:element:${slideId}:${index}:shape`),
      transform: {
        x: element.x,
        y: element.y,
        w: element.w,
        h: element.h,
        ...(element.rotation !== undefined && element.rotation !== 0
          ? { rotation: element.rotation }
          : {})
      },
      zIndex: index,
      shapeType: element.shapeType || 'rect',
      ...(element.boxStyle ? { boxStyle: element.boxStyle } : {})
    }
  }
  if (element.type === 'video') {
    return {
      kind: 'video',
      id: legacyId || stableUuid(`native-deck:v1:element:${slideId}:${index}:video`),
      transform: {
        x: element.x,
        y: element.y,
        w: element.w,
        h: element.h,
        ...(element.rotation !== undefined && element.rotation !== 0
          ? { rotation: element.rotation }
          : {})
      },
      zIndex: index,
      asset: { kind: 'path', path: element.videoPath || '' },
      ...(element.muted !== undefined ? { muted: element.muted } : {}),
      ...(element.loop !== undefined ? { loop: element.loop } : {}),
      ...(element.posterPath ? { poster: { kind: 'path' as const, path: element.posterPath } } : {})
    }
  }
  return textElement(slideId, index, element.text || '', index, {
    ...(legacyId ? { id: legacyId } : {}),
    source: element
  })
}

function migrateBackground(slide: ProjectSlide): NativeSlideBackground | undefined {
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

function migrateSlide(slide: ProjectSlide, slideIndex: number): NativeSlide {
  const slideId =
    typeof slide.id === 'string' && slide.id.length > 0
      ? slide.id
      : stableUuid(`native-deck:v1:slide:${slideIndex}`)
  const legacyElements = Array.isArray(slide.elements) ? slide.elements : []
  let elements: NativeElement[]

  if (legacyElements.length > 0) {
    elements = [
      textElement(slideId, -1, slide.text || '', -1, {
        groupId: LEGACY_FLAT_GROUP,
        source: {
          type: 'text',
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          color: slide.textColor
        }
      }),
      ...legacyElements.map((element, index) => migrateElement(slideId, element, index))
    ]
  } else {
    const layout = slide.layout || 'text-only'
    const layoutToken = slide.layout || 'unset'
    elements = [
      textElement(slideId, 0, slide.text || '', 0, {
        groupId: `${LEGACY_LAYOUT_TEXT_GROUP}${layoutToken}`,
        source: {
          type: 'text',
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          color: slide.textColor,
          ...(slide.textAlign ? { align: slide.textAlign } : {})
        }
      })
    ]
    if (slide.imagePath !== undefined) {
      elements.push({
        kind: 'image',
        id: stableUuid(`native-deck:v1:element:${slideId}:1:image`),
        transform: { x: 0, y: 0, w: 100, h: 100 },
        zIndex: 1,
        groupId: `${LEGACY_LAYOUT_IMAGE_GROUP}${layoutToken}`,
        asset: { kind: 'path', path: slide.imagePath },
        objectFit: layout === 'lower-third' ? 'cover' : 'contain'
      })
    }
  }

  const background = migrateBackground(slide)
  return {
    id: slideId,
    ...(slide.notes !== undefined ? { notes: slide.notes } : {}),
    ...(slide.transition !== undefined ? { transition: slide.transition } : {}),
    ...(slide.transitionDuration !== undefined
      ? { transitionDuration: slide.transitionDuration }
      : {}),
    ...(slide.duration !== undefined ? { duration: slide.duration } : {}),
    ...(background ? { background } : {}),
    elements
  }
}

export function migrateNativeDeckDocument(
  legacy: ProjectSlide[] | LegacySlideDeck,
  options?: MigrateNativeDeckOptions
): NativeDeckDocument {
  void options
  const slides = Array.isArray(legacy) ? legacy : legacy.slides
  return withBuiltInDesignResources({
    schemaVersion: NATIVE_DECK_SCHEMA_VERSION,
    referenceWidth: DEFAULT_REFERENCE_WIDTH,
    referenceHeight: DEFAULT_REFERENCE_HEIGHT,
    slides: slides.map(migrateSlide),
    resources: []
  })
}

/** Upgrade a persisted native document to the latest schema (v1 → v2). */
export function migrateDeckDocumentToLatest(input: unknown): NativeDeckDocument {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Cannot migrate non-object native deck document.')
  }
  const value = input as Record<string, unknown>
  const version = value.schemaVersion
  if (version === NATIVE_DECK_SCHEMA_VERSION) {
    return withBuiltInDesignResources(value as unknown as NativeDeckDocument)
  }
  if (version === 1) {
    const { schemaVersion, themes, namedStyles, layouts, ...rest } = value
    void schemaVersion
    return withBuiltInDesignResources({
      ...(rest as unknown as NativeDeckDocument),
      schemaVersion: NATIVE_DECK_SCHEMA_VERSION,
      themes: Array.isArray(themes) ? (themes as NativeDeckDocument['themes']) : undefined,
      namedStyles: Array.isArray(namedStyles)
        ? (namedStyles as NativeDeckDocument['namedStyles'])
        : undefined,
      layouts: Array.isArray(layouts) ? (layouts as NativeDeckDocument['layouts']) : undefined
    })
  }
  throw new Error(`Cannot migrate native deck schema version ${String(version)}.`)
}
