import { stableUuid } from './stableIds'
import type {
  DeckTheme,
  NamedStyle,
  NativeDeckDocument,
  NativeElement,
  NativeSlideLayout,
  TextStyle
} from './types'

export interface DesignResourceBundle {
  themes?: DeckTheme[]
  namedStyles?: NamedStyle[]
  layouts?: NativeSlideLayout[]
}

export interface ImportRemapReport {
  idMap: Record<string, string>
  remappedStyleIds: string[]
  remappedThemeIds: string[]
  remappedLayoutIds: string[]
  missingFonts: string[]
  missingAssets: string[]
}

export interface ImportDesignResourcesResult {
  document: NativeDeckDocument
  report: ImportRemapReport
}

function collectFontsFromTextStyle(style: TextStyle | undefined, out: Set<string>): void {
  if (style?.fontFamily) out.add(style.fontFamily)
}

function collectFontsFromElement(element: NativeElement, out: Set<string>): void {
  if (element.kind !== 'richText') return
  collectFontsFromTextStyle(element.textStyle, out)
  collectFontsFromTextStyle(element.textStyleOverrides, out)
  for (const block of element.content.blocks) {
    for (const span of block.spans) {
      for (const mark of span.marks ?? []) {
        if (mark.type === 'fontFamily') out.add(mark.value)
      }
    }
  }
}

function collectAssetsFromElement(element: NativeElement, out: Set<string>): void {
  if (element.kind === 'image' || element.kind === 'video') {
    out.add(element.asset.path)
    if (element.kind === 'video' && element.poster) out.add(element.poster.path)
  }
}

function collectFromLayout(
  layout: NativeSlideLayout,
  fonts: Set<string>,
  assets: Set<string>
): void {
  if (layout.background?.kind === 'image' || layout.background?.kind === 'video') {
    assets.add(layout.background.asset.path)
  }
  for (const element of layout.elements) {
    collectFontsFromElement(element, fonts)
    collectAssetsFromElement(element, assets)
  }
}

function remapElementStyleIds(
  element: NativeElement,
  idMap: Record<string, string>
): NativeElement {
  if (element.kind === 'richText') {
    return {
      ...element,
      ...(element.textStyleId && idMap[element.textStyleId]
        ? { textStyleId: idMap[element.textStyleId] }
        : {}),
      ...(element.boxStyleId && idMap[element.boxStyleId]
        ? { boxStyleId: idMap[element.boxStyleId] }
        : {}),
      ...(element.colorStyleId && idMap[element.colorStyleId]
        ? { colorStyleId: idMap[element.colorStyleId] }
        : {})
    }
  }
  if (element.kind === 'shape') {
    return {
      ...element,
      ...(element.boxStyleId && idMap[element.boxStyleId]
        ? { boxStyleId: idMap[element.boxStyleId] }
        : {})
    }
  }
  return element
}

/**
 * Import themes/styles/layouts into a deck, remapping colliding ids and reporting
 * missing fonts/assets when existence probes are provided.
 */
export function importDesignResources(
  document: NativeDeckDocument,
  bundle: DesignResourceBundle,
  options?: {
    seed?: string
    fontExists?: (family: string) => boolean
    assetExists?: (path: string) => boolean
  }
): ImportDesignResourcesResult {
  const seed = options?.seed ?? `import:${Date.now()}`
  const existingStyleIds = new Set((document.namedStyles ?? []).map((style) => style.id))
  const existingThemeIds = new Set((document.themes ?? []).map((theme) => theme.id))
  const existingLayoutIds = new Set((document.layouts ?? []).map((layout) => layout.id))

  const idMap: Record<string, string> = {}
  const remappedStyleIds: string[] = []
  const remappedThemeIds: string[] = []
  const remappedLayoutIds: string[] = []
  const fonts = new Set<string>()
  const assets = new Set<string>()

  const incomingStyles = bundle.namedStyles ?? []
  const incomingThemes = bundle.themes ?? []
  const incomingLayouts = bundle.layouts ?? []

  const mappedStyles: NamedStyle[] = incomingStyles.map((style, index) => {
    if (style.kind === 'text') collectFontsFromTextStyle(style.textStyle, fonts)
    let id = style.id
    if (existingStyleIds.has(id)) {
      id = stableUuid(`${seed}:style:${style.id}:${index}`)
      remappedStyleIds.push(style.id)
    }
    idMap[style.id] = id
    existingStyleIds.add(id)
    return { ...style, id, isBuiltIn: false }
  })

  const stylesFinal = mappedStyles.map((style) => ({
    ...style,
    ...(style.basedOnId !== undefined
      ? { basedOnId: idMap[style.basedOnId] ?? style.basedOnId }
      : {})
  }))

  const themesFinal: DeckTheme[] = incomingThemes.map((theme, index) => {
    let id = theme.id
    if (existingThemeIds.has(id)) {
      id = stableUuid(`${seed}:theme:${theme.id}:${index}`)
      remappedThemeIds.push(theme.id)
    }
    idMap[theme.id] = id
    existingThemeIds.add(id)
    return {
      ...theme,
      id,
      isBuiltIn: false,
      styleIds: theme.styleIds.map((styleId) => idMap[styleId] ?? styleId),
      ...(theme.defaultBackgroundColorStyleId
        ? {
            defaultBackgroundColorStyleId:
              idMap[theme.defaultBackgroundColorStyleId] ?? theme.defaultBackgroundColorStyleId
          }
        : {}),
      ...(theme.defaultTextColorStyleId
        ? {
            defaultTextColorStyleId:
              idMap[theme.defaultTextColorStyleId] ?? theme.defaultTextColorStyleId
          }
        : {})
    }
  })

  const layoutsFinal: NativeSlideLayout[] = incomingLayouts.map((layout, index) => {
    collectFromLayout(layout, fonts, assets)
    let id = layout.id
    if (existingLayoutIds.has(id)) {
      id = stableUuid(`${seed}:layout:${layout.id}:${index}`)
      remappedLayoutIds.push(layout.id)
    }
    idMap[layout.id] = id
    existingLayoutIds.add(id)
    return {
      ...layout,
      id,
      isBuiltIn: false,
      elements: layout.elements.map((element) => remapElementStyleIds(element, idMap))
    }
  })

  const missingFonts = [...fonts].filter((family) =>
    options?.fontExists ? !options.fontExists(family) : false
  )
  const missingAssets = [...assets].filter((path) =>
    options?.assetExists ? !options.assetExists(path) : false
  )

  return {
    document: {
      ...document,
      namedStyles: [...(document.namedStyles ?? []), ...stylesFinal],
      themes: [...(document.themes ?? []), ...themesFinal],
      layouts: [...(document.layouts ?? []), ...layoutsFinal]
    },
    report: {
      idMap,
      remappedStyleIds,
      remappedThemeIds,
      remappedLayoutIds,
      missingFonts,
      missingAssets
    }
  }
}

export function exportDesignResources(document: NativeDeckDocument): DesignResourceBundle {
  return {
    themes: (document.themes ?? []).map((theme) => ({ ...theme })),
    namedStyles: (document.namedStyles ?? []).map((style) => ({ ...style })),
    layouts: (document.layouts ?? []).map((layout) => ({
      ...layout,
      elements: layout.elements.map((element) => ({ ...element })),
      placeholders: layout.placeholders.map((placeholder) => ({ ...placeholder }))
    }))
  }
}
