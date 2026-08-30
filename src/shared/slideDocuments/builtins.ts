import type { DeckTheme, NamedStyle, NativeDeckDocument, NativeSlideLayout } from './types'

/** Stable Core Free built-in colour styles (replaces SlideDeckEditor hardcoded presets). */
export const BUILTIN_BACKGROUND_COLOR_STYLES: NamedStyle[] = [
  {
    id: 'builtin-color-bg-black',
    name: 'Black',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#000000'
  },
  {
    id: 'builtin-color-bg-charcoal',
    name: 'Charcoal',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#1e293b'
  },
  {
    id: 'builtin-color-bg-deep-navy',
    name: 'Deep Navy',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#1e3a8a'
  },
  {
    id: 'builtin-color-bg-dark-maroon',
    name: 'Dark Maroon',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#7c2d12'
  },
  {
    id: 'builtin-color-bg-forest-green',
    name: 'Forest Green',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#14532d'
  }
]

export const BUILTIN_TEXT_COLOR_STYLES: NamedStyle[] = [
  {
    id: 'builtin-color-text-white',
    name: 'White',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#ffffff'
  },
  {
    id: 'builtin-color-text-black',
    name: 'Black',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#000000'
  },
  {
    id: 'builtin-color-text-soft-gray',
    name: 'Soft Gray',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#e2e8f0'
  },
  {
    id: 'builtin-color-text-gold',
    name: 'Gold',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#fbbf24'
  },
  {
    id: 'builtin-color-text-sky',
    name: 'Sky',
    revision: 1,
    isBuiltIn: true,
    kind: 'color',
    color: '#7dd3fc'
  }
]

export const BUILTIN_TEXT_STYLES: NamedStyle[] = [
  {
    id: 'builtin-text-body',
    name: 'Body',
    revision: 1,
    isBuiltIn: true,
    kind: 'text',
    textStyle: { color: '#ffffff', fontSize: 36, fontFamily: 'Inter' }
  },
  {
    id: 'builtin-text-title',
    name: 'Title',
    revision: 1,
    isBuiltIn: true,
    kind: 'text',
    textStyle: { color: '#ffffff', fontSize: 56, fontFamily: 'Inter', bold: true }
  }
]

export const BUILTIN_BOX_STYLES: NamedStyle[] = [
  {
    id: 'builtin-box-clear',
    name: 'Clear',
    revision: 1,
    isBuiltIn: true,
    kind: 'box',
    boxStyle: { backgroundColor: 'transparent', opacity: 1 }
  },
  {
    id: 'builtin-box-dim',
    name: 'Dim Panel',
    revision: 1,
    isBuiltIn: true,
    kind: 'box',
    boxStyle: { backgroundColor: '#000000', opacity: 0.45, padding: 8, borderRadius: 4 }
  }
]

export const BUILTIN_CORE_THEME: DeckTheme = {
  id: 'builtin-theme-core',
  name: 'Core',
  revision: 1,
  isBuiltIn: true,
  styleIds: [
    ...BUILTIN_BACKGROUND_COLOR_STYLES.map((s) => s.id),
    ...BUILTIN_TEXT_COLOR_STYLES.map((s) => s.id),
    ...BUILTIN_TEXT_STYLES.map((s) => s.id),
    ...BUILTIN_BOX_STYLES.map((s) => s.id)
  ],
  defaultBackgroundColorStyleId: 'builtin-color-bg-black',
  defaultTextColorStyleId: 'builtin-color-text-white'
}

/** Simple title + body layout (Core Free). */
export const BUILTIN_TITLE_BODY_LAYOUT: NativeSlideLayout = {
  id: 'builtin-layout-title-body',
  name: 'Title + Body',
  revision: 1,
  isBuiltIn: true,
  background: { kind: 'color', color: '#000000' },
  elements: [
    {
      kind: 'richText',
      id: 'builtin-layout-title-body:title',
      transform: { x: 8, y: 12, w: 84, h: 18 },
      zIndex: 1,
      textStyleId: 'builtin-text-title',
      content: {
        blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Title' }] }]
      }
    },
    {
      kind: 'richText',
      id: 'builtin-layout-title-body:body',
      transform: { x: 8, y: 36, w: 84, h: 48 },
      zIndex: 2,
      textStyleId: 'builtin-text-body',
      content: {
        blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Body' }] }]
      }
    }
  ],
  placeholders: [
    {
      id: 'ph-title',
      role: 'title',
      elementId: 'builtin-layout-title-body:title',
      label: 'Title',
      required: true
    },
    {
      id: 'ph-body',
      role: 'body',
      elementId: 'builtin-layout-title-body:body',
      label: 'Body',
      required: false
    }
  ]
}

export function createBuiltInNamedStyles(): NamedStyle[] {
  return [
    ...BUILTIN_BACKGROUND_COLOR_STYLES,
    ...BUILTIN_TEXT_COLOR_STYLES,
    ...BUILTIN_TEXT_STYLES,
    ...BUILTIN_BOX_STYLES
  ]
}

export function createBuiltInThemes(): DeckTheme[] {
  return [{ ...BUILTIN_CORE_THEME }]
}

export function createBuiltInLayouts(): NativeSlideLayout[] {
  return [
    {
      ...BUILTIN_TITLE_BODY_LAYOUT,
      elements: BUILTIN_TITLE_BODY_LAYOUT.elements.map((element) => ({ ...element }))
    }
  ]
}

export function withBuiltInDesignResources<T extends NativeDeckDocument>(doc: T): T {
  const namedStyles = doc.namedStyles?.length ? doc.namedStyles : createBuiltInNamedStyles()
  const themes = doc.themes?.length ? doc.themes : createBuiltInThemes()
  const layouts = doc.layouts?.length ? doc.layouts : createBuiltInLayouts()
  return { ...doc, namedStyles, themes, layouts }
}
