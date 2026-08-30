import { stableUuid } from '../stableIds'
import type { DeckCommand } from '../commands'
import type { NativeElement, NativeSlide } from '../types'

export const DECK_CLIPBOARD_MIME_TYPE = 'application/x-versai-deck+json'
export const DECK_CLIPBOARD_VERSION = 1 as const

export type DeckClipboardPayload =
  | { version: typeof DECK_CLIPBOARD_VERSION; kind: 'elements'; elements: NativeElement[] }
  | { version: typeof DECK_CLIPBOARD_VERSION; kind: 'slides'; slides: NativeSlide[] }

export type ClipboardResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'malformed' | 'missing_asset'; message: string }

export interface ClipboardReadOptions {
  assetExists?: (path: string) => boolean
}

export interface PasteOptions {
  seed?: string
  index?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assetPathsFromElement(element: NativeElement): string[] {
  return element.kind === 'image' || element.kind === 'video' ? [element.asset.path] : []
}

function assetPathsFromSlide(slide: NativeSlide): string[] {
  const background =
    slide.background?.kind === 'image' || slide.background?.kind === 'video'
      ? [slide.background.asset.path]
      : []
  return [...background, ...slide.elements.flatMap(assetPathsFromElement)]
}

function validTransform(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (
    !['x', 'y', 'w', 'h'].every(
      (field) => typeof value[field] === 'number' && Number.isFinite(value[field])
    )
  ) {
    return false
  }
  return (
    value.rotation === undefined ||
    (typeof value.rotation === 'number' && Number.isFinite(value.rotation))
  )
}

function validElement(value: unknown): value is NativeElement {
  if (!isRecord(value)) return false
  if (
    typeof value.id !== 'string' ||
    typeof value.kind !== 'string' ||
    typeof value.zIndex !== 'number' ||
    !validTransform(value.transform)
  ) {
    return false
  }
  switch (value.kind) {
    case 'richText':
      return isRecord(value.content) && Array.isArray(value.content.blocks)
    case 'image':
    case 'video':
      return (
        isRecord(value.asset) && value.asset.kind === 'path' && typeof value.asset.path === 'string'
      )
    case 'shape':
      return (
        value.shapeType === 'rect' || value.shapeType === 'ellipse' || value.shapeType === 'line'
      )
    default:
      return false
  }
}

function validSlide(value: unknown): value is NativeSlide {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    Array.isArray(value.elements) &&
    value.elements.every(validElement)
  )
}

export function serializeDeckClipboard(payload: DeckClipboardPayload): string {
  return JSON.stringify(payload)
}

export function parseDeckClipboard(
  text: string,
  options: ClipboardReadOptions = {}
): ClipboardResult<DeckClipboardPayload> {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, code: 'malformed', message: 'Clipboard data is not valid JSON.' }
  }
  if (!isRecord(value) || value.version !== DECK_CLIPBOARD_VERSION) {
    return { ok: false, code: 'malformed', message: 'Unsupported clipboard payload.' }
  }
  let payload: DeckClipboardPayload
  if (
    value.kind === 'elements' &&
    Array.isArray(value.elements) &&
    value.elements.every(validElement)
  ) {
    payload = { version: DECK_CLIPBOARD_VERSION, kind: 'elements', elements: value.elements }
  } else if (
    value.kind === 'slides' &&
    Array.isArray(value.slides) &&
    value.slides.every(validSlide)
  ) {
    payload = { version: DECK_CLIPBOARD_VERSION, kind: 'slides', slides: value.slides }
  } else {
    return { ok: false, code: 'malformed', message: 'Clipboard payload is malformed.' }
  }

  const paths =
    payload.kind === 'elements'
      ? payload.elements.flatMap(assetPathsFromElement)
      : payload.slides.flatMap(assetPathsFromSlide)
  const missing = paths.find((path) => path.length === 0 || options.assetExists?.(path) === false)
  if (missing !== undefined) {
    return {
      ok: false,
      code: 'missing_asset',
      message: missing
        ? `Clipboard asset is unavailable: ${missing}`
        : 'Clipboard asset is missing.'
    }
  }
  return { ok: true, value: payload }
}

function pasteSeed(seed?: string): string {
  if (seed) return seed
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}:${Math.random()}`
}

function mintElement(element: NativeElement, seed: string, index: number): NativeElement {
  return {
    ...element,
    id: stableUuid(`deck-paste:${seed}:element:${index}:${element.id}`),
    transform: { ...element.transform }
  }
}

export function createPasteCommand(
  payload: DeckClipboardPayload,
  targetSlideId: string,
  options: PasteOptions = {}
): DeckCommand {
  const seed = pasteSeed(options.seed)
  if (payload.kind === 'elements') {
    return {
      type: 'pasteElements',
      slideId: targetSlideId,
      elements: payload.elements.map((element, index) => mintElement(element, seed, index)),
      ...(options.index === undefined ? {} : { index: options.index })
    }
  }
  return {
    type: 'pasteSlides',
    slides: payload.slides.map((slide, slideIndex) => ({
      ...slide,
      id: stableUuid(`deck-paste:${seed}:slide:${slideIndex}:${slide.id}`),
      elements: slide.elements.map((element, elementIndex) =>
        mintElement(element, `${seed}:slide:${slideIndex}`, elementIndex)
      )
    })),
    ...(options.index === undefined ? {} : { index: options.index })
  }
}

export function plainTextClipboardPayload(
  text: string,
  idSeed = pasteSeed()
): DeckClipboardPayload {
  return {
    version: DECK_CLIPBOARD_VERSION,
    kind: 'elements',
    elements: [
      {
        id: stableUuid(`deck-clipboard:text:${idSeed}`),
        kind: 'richText',
        transform: { x: 10, y: 10, w: 80, h: 30 },
        zIndex: 0,
        content: { blocks: [{ type: 'paragraph', spans: [{ text }] }] }
      }
    ]
  }
}

export function imageClipboardPayload(path: string, idSeed = pasteSeed()): DeckClipboardPayload {
  return {
    version: DECK_CLIPBOARD_VERSION,
    kind: 'elements',
    elements: [
      {
        id: stableUuid(`deck-clipboard:image:${idSeed}`),
        kind: 'image',
        transform: { x: 10, y: 10, w: 80, h: 80 },
        zIndex: 0,
        asset: { kind: 'path', path },
        objectFit: 'contain'
      }
    ]
  }
}

export function shapeClipboardPayload(
  shapeType: 'rect' | 'ellipse' | 'line',
  idSeed = pasteSeed()
): DeckClipboardPayload {
  return {
    version: DECK_CLIPBOARD_VERSION,
    kind: 'elements',
    elements: [
      {
        id: stableUuid(`deck-clipboard:shape:${idSeed}`),
        kind: 'shape',
        shapeType,
        transform: { x: 20, y: 20, w: 30, h: 30 },
        zIndex: 0,
        boxStyle: { backgroundColor: '#ffffff' }
      }
    ]
  }
}

export function videoClipboardPayload(path: string, idSeed = pasteSeed()): DeckClipboardPayload {
  return {
    version: DECK_CLIPBOARD_VERSION,
    kind: 'elements',
    elements: [
      {
        id: stableUuid(`deck-clipboard:video:${idSeed}`),
        kind: 'video',
        transform: { x: 10, y: 10, w: 60, h: 40 },
        zIndex: 0,
        asset: { kind: 'path', path },
        muted: true,
        loop: false
      }
    ]
  }
}
