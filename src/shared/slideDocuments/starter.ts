import { stableUuid } from './stableIds'
import {
  DEFAULT_REFERENCE_HEIGHT,
  DEFAULT_REFERENCE_WIDTH,
  NATIVE_DECK_SCHEMA_VERSION,
  type NativeDeckDocument,
  type NativeSlide
} from './types'
import { withBuiltInDesignResources } from './builtins'
import { serializeNativeDeckEnvelope } from './serialize'

export interface CreateStarterNativeDeckOptions {
  /** Deck title used in the first slide’s starter copy. */
  title?: string
  /** Number of starter slides (default 3). */
  slideCount?: number
  /** Seed for stable ids (tests). */
  seed?: string
}

const DEFAULT_SLIDE_COPY = [
  'Slide 1 text content',
  'Key teachings and details',
  'Benediction & Closing notes'
] as const

/**
 * Build a first-class native deck (VRS-152+) with free richText elements sized for canvas editing.
 * Prefer this over legacy `{ id, text }[]` JSON when creating decks from Media Browser.
 */
export function createStarterNativeDeckDocument(
  options: CreateStarterNativeDeckOptions = {}
): NativeDeckDocument {
  const title = options.title?.trim() || 'Untitled Deck'
  const slideCount = Math.max(1, options.slideCount ?? 3)
  const seed = options.seed ?? `${Date.now()}:${Math.random()}`

  const slides: NativeSlide[] = []
  for (let index = 0; index < slideCount; index += 1) {
    const slideId = stableUuid(`native-deck:starter:${seed}:slide:${index}`)
    const body =
      index === 0
        ? `${title}\n\n${DEFAULT_SLIDE_COPY[0]}`
        : (DEFAULT_SLIDE_COPY[index] ?? `Slide ${index + 1}`)
    slides.push({
      id: slideId,
      background: { kind: 'color', color: '#000000' },
      transition: 'fade',
      elements: [
        {
          kind: 'richText',
          id: stableUuid(`native-deck:starter:${seed}:slide:${index}:text`),
          // Inset box so move/resize/rotate are obvious on the design canvas.
          transform: { x: 8, y: 18, w: 84, h: 56 },
          zIndex: 0,
          textStyle: { color: '#ffffff', fontSize: 36 },
          content: {
            blocks: [
              {
                type: 'paragraph',
                align: 'center',
                spans: [{ text: body }]
              }
            ]
          }
        }
      ]
    })
  }

  return withBuiltInDesignResources({
    schemaVersion: NATIVE_DECK_SCHEMA_VERSION,
    referenceWidth: DEFAULT_REFERENCE_WIDTH,
    referenceHeight: DEFAULT_REFERENCE_HEIGHT,
    slides
  })
}

/** Serialize a starter native deck as a persisted envelope (`type: 'native'`). */
export function createStarterNativeDeckContent(
  options: CreateStarterNativeDeckOptions & { loop?: boolean } = {}
): string {
  const { loop = true, ...docOptions } = options
  return serializeNativeDeckEnvelope(createStarterNativeDeckDocument(docOptions), loop)
}
