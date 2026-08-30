import type {
  BoxStyle,
  NamedStyle,
  NativeDeckDocument,
  NativeElement,
  NativeRichTextElement,
  NativeShapeElement,
  TextStyle
} from './types'

export class StyleResolveError extends Error {
  readonly code: 'cycle' | 'missing' | 'kind_mismatch'
  readonly styleId: string
  readonly cyclePath?: string[]

  constructor(
    code: StyleResolveError['code'],
    styleId: string,
    message: string,
    cyclePath?: string[]
  ) {
    super(message)
    this.name = 'StyleResolveError'
    this.code = code
    this.styleId = styleId
    this.cyclePath = cyclePath
  }
}

function styleIndex(doc: NativeDeckDocument): Map<string, NamedStyle> {
  return new Map((doc.namedStyles ?? []).map((style) => [style.id, style]))
}

function mergePartial<T extends object>(base: T, override: Partial<T> | undefined): T {
  if (!override) return { ...base }
  const next = { ...(base as object) } as T
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) {
      ;(next as Record<string, unknown>)[key] = value
    }
  }
  return next
}

function foldStyleChain(
  doc: NativeDeckDocument,
  styleId: string,
  expectedKind?: NamedStyle['kind']
): NamedStyle {
  const index = styleIndex(doc)
  const chain: NamedStyle[] = []
  const seen: string[] = []
  let currentId: string | undefined = styleId
  while (currentId) {
    if (seen.includes(currentId)) {
      const cyclePath = [...seen, currentId]
      throw new StyleResolveError(
        'cycle',
        styleId,
        `Cyclic named style reference: ${cyclePath.join(' → ')}. Break the basedOnId chain.`,
        cyclePath
      )
    }
    seen.push(currentId)
    const style = index.get(currentId)
    if (!style) {
      throw new StyleResolveError(
        'missing',
        styleId,
        `Named style "${currentId}" was not found in this deck.`
      )
    }
    if (expectedKind && style.kind !== expectedKind) {
      throw new StyleResolveError(
        'kind_mismatch',
        styleId,
        `Named style "${currentId}" is kind "${style.kind}" but "${expectedKind}" was required.`
      )
    }
    chain.push(style)
    currentId = style.basedOnId
  }
  // chain[0] is leaf, chain[n] is root — fold root→leaf
  const rootToLeaf = [...chain].reverse()
  let result = { ...rootToLeaf[0]! }
  for (const style of rootToLeaf.slice(1)) {
    if (result.kind === 'color' && style.kind === 'color') {
      result = { ...style, color: style.color }
    } else if (result.kind === 'text' && style.kind === 'text') {
      result = {
        ...style,
        textStyle: mergePartial(result.textStyle, style.textStyle)
      }
    } else if (result.kind === 'box' && style.kind === 'box') {
      result = {
        ...style,
        boxStyle: mergePartial(result.boxStyle, style.boxStyle)
      }
    } else {
      throw new StyleResolveError(
        'kind_mismatch',
        styleId,
        `Named style chain mixes kinds near "${style.id}".`
      )
    }
  }
  return result
}

/**
 * Resolve a named style through `basedOnId` chains. Throws StyleResolveError on cycles
 * or missing/kind-mismatched parents — actionable message includes the cycle path.
 */
export function resolveNamedStyle(
  doc: NativeDeckDocument,
  styleId: string,
  expectedKind?: NamedStyle['kind']
): NamedStyle {
  return foldStyleChain(doc, styleId, expectedKind)
}

export interface ResolvedElementStyles {
  textStyle?: TextStyle
  boxStyle?: BoxStyle
  color?: string
}

export function resolveElementStyles(
  doc: NativeDeckDocument,
  element: NativeElement
): ResolvedElementStyles {
  if (element.kind === 'richText') {
    return resolveRichTextStyles(doc, element)
  }
  if (element.kind === 'shape') {
    return resolveShapeStyles(doc, element)
  }
  return {}
}

function resolveRichTextStyles(
  doc: NativeDeckDocument,
  element: NativeRichTextElement
): ResolvedElementStyles {
  let textStyle: TextStyle = {}
  let boxStyle: BoxStyle = {}
  let color: string | undefined

  if (element.textStyleId) {
    const named = resolveNamedStyle(doc, element.textStyleId, 'text')
    if (named.kind === 'text') {
      // Named style only (local textStyle is ignored while attached).
      textStyle = { ...named.textStyle }
    }
  } else {
    textStyle = { ...(element.textStyle ?? {}) }
  }

  // Named colour wins over local / named-text colour; property overrides apply after.
  if (element.colorStyleId) {
    const named = resolveNamedStyle(doc, element.colorStyleId, 'color')
    if (named.kind === 'color') {
      color = named.color
      textStyle = { ...textStyle, color }
    }
  }

  if (element.textStyleOverrides) {
    textStyle = mergePartial(textStyle, element.textStyleOverrides)
  }

  if (element.boxStyleId) {
    const named = resolveNamedStyle(doc, element.boxStyleId, 'box')
    if (named.kind === 'box') {
      boxStyle = mergePartial(named.boxStyle, element.boxStyleOverrides)
    }
  } else {
    boxStyle = { ...(element.boxStyle ?? {}) }
    if (element.boxStyleOverrides) {
      boxStyle = mergePartial(boxStyle, element.boxStyleOverrides)
    }
  }

  return {
    ...(Object.keys(textStyle).length ? { textStyle } : {}),
    ...(Object.keys(boxStyle).length ? { boxStyle } : {}),
    ...(color !== undefined ? { color } : {})
  }
}

function resolveShapeStyles(
  doc: NativeDeckDocument,
  element: NativeShapeElement
): ResolvedElementStyles {
  let boxStyle: BoxStyle = {}
  if (element.boxStyleId) {
    const named = resolveNamedStyle(doc, element.boxStyleId, 'box')
    if (named.kind === 'box') {
      boxStyle = mergePartial(named.boxStyle, element.boxStyleOverrides)
    }
  } else {
    boxStyle = { ...(element.boxStyle ?? {}) }
    if (element.boxStyleOverrides) {
      boxStyle = mergePartial(boxStyle, element.boxStyleOverrides)
    }
  }
  return Object.keys(boxStyle).length ? { boxStyle } : {}
}

/** Bake resolved styles into local properties and clear style refs/overrides. */
export function detachElementStyles(
  doc: NativeDeckDocument,
  element: NativeElement
): NativeElement {
  if (element.kind === 'richText') {
    const resolved = resolveRichTextStyles(doc, element)
    const rest = { ...element }
    delete (rest as { textStyleId?: string }).textStyleId
    delete (rest as { boxStyleId?: string }).boxStyleId
    delete (rest as { colorStyleId?: string }).colorStyleId
    delete (rest as { textStyleOverrides?: unknown }).textStyleOverrides
    delete (rest as { boxStyleOverrides?: unknown }).boxStyleOverrides
    return {
      ...rest,
      ...(resolved.textStyle ? { textStyle: resolved.textStyle } : {}),
      ...(resolved.boxStyle ? { boxStyle: resolved.boxStyle } : {})
    }
  }
  if (element.kind === 'shape') {
    const resolved = resolveShapeStyles(doc, element)
    const rest = { ...element }
    delete (rest as { boxStyleId?: string }).boxStyleId
    delete (rest as { boxStyleOverrides?: unknown }).boxStyleOverrides
    return {
      ...rest,
      ...(resolved.boxStyle ? { boxStyle: resolved.boxStyle } : {})
    }
  }
  return element
}

/**
 * Detach only the named-style channel that references `styleId`, baking that
 * channel into local properties while preserving other style refs.
 */
export function detachElementStyleChannel(
  doc: NativeDeckDocument,
  element: NativeElement,
  styleId: string
): NativeElement {
  if (element.kind === 'richText') {
    if (
      element.textStyleId !== styleId &&
      element.boxStyleId !== styleId &&
      element.colorStyleId !== styleId
    ) {
      return element
    }
    const resolved = resolveRichTextStyles(doc, element)
    const next = { ...element } as NativeRichTextElement & Record<string, unknown>
    if (element.textStyleId === styleId) {
      // Bake typography without forcing named colour into local if colorStyleId remains.
      const textStyle = { ...(resolved.textStyle ?? {}) }
      if (
        element.colorStyleId &&
        element.colorStyleId !== styleId &&
        textStyle.color !== undefined
      ) {
        delete textStyle.color
      }
      if (Object.keys(textStyle).length > 0) next.textStyle = textStyle
      else delete next.textStyle
      delete next.textStyleId
      delete next.textStyleOverrides
    }
    if (element.boxStyleId === styleId) {
      if (resolved.boxStyle && Object.keys(resolved.boxStyle).length > 0) {
        next.boxStyle = resolved.boxStyle
      } else {
        delete next.boxStyle
      }
      delete next.boxStyleId
      delete next.boxStyleOverrides
    }
    if (element.colorStyleId === styleId) {
      const color = resolved.color ?? resolved.textStyle?.color
      if (color) {
        next.textStyle = { ...((next.textStyle as TextStyle | undefined) ?? {}), color }
      }
      delete next.colorStyleId
    }
    return next as NativeRichTextElement
  }
  if (element.kind === 'shape' && element.boxStyleId === styleId) {
    return detachElementStyles(doc, element)
  }
  return element
}

/** Project-time bake: return element with concrete styles and no dangling refs. */
export function bakeElementStyles(doc: NativeDeckDocument, element: NativeElement): NativeElement {
  return detachElementStyles(doc, element)
}

export function bakeSlideStyles(
  doc: NativeDeckDocument,
  slideId: string
): NativeDeckDocument['slides'][number] | undefined {
  const slide = doc.slides.find((candidate) => candidate.id === slideId)
  if (!slide) return undefined
  let background = slide.background
  if (slide.backgroundColorStyleId) {
    const named = resolveNamedStyle(doc, slide.backgroundColorStyleId, 'color')
    if (named.kind === 'color') {
      background = { kind: 'color', color: named.color }
    }
  }
  const rest = { ...slide }
  delete (rest as { backgroundColorStyleId?: string }).backgroundColorStyleId
  return {
    ...rest,
    ...(background ? { background } : {}),
    elements: slide.elements.map((element) => bakeElementStyles(doc, element))
  }
}

export function bakeDocumentStyles(doc: NativeDeckDocument): NativeDeckDocument {
  return {
    ...doc,
    slides: doc.slides.map((slide) => {
      const baked = bakeSlideStyles(doc, slide.id)
      return baked ?? slide
    })
  }
}

export function listElementsUsingStyle(
  doc: NativeDeckDocument,
  styleId: string
): Array<{ slideId: string; elementId: string }> {
  const hits: Array<{ slideId: string; elementId: string }> = []
  for (const slide of doc.slides) {
    if (slide.backgroundColorStyleId === styleId) {
      hits.push({ slideId: slide.id, elementId: `__slide_bg__:${slide.id}` })
    }
    for (const element of slide.elements) {
      if (element.kind === 'richText') {
        if (
          element.textStyleId === styleId ||
          element.boxStyleId === styleId ||
          element.colorStyleId === styleId
        ) {
          hits.push({ slideId: slide.id, elementId: element.id })
        }
      } else if (element.kind === 'shape' && element.boxStyleId === styleId) {
        hits.push({ slideId: slide.id, elementId: element.id })
      }
    }
  }
  return hits
}

export function listStylesBasedOnStyle(doc: NativeDeckDocument, styleId: string): NamedStyle[] {
  return (doc.namedStyles ?? []).filter(
    (style) => style.id !== styleId && style.basedOnId === styleId
  )
}

/** Themes that reference a named style via styleIds or default colour fields. */
export function listThemesUsingStyle(
  doc: NativeDeckDocument,
  styleId: string
): Array<{ themeId: string }> {
  return (doc.themes ?? [])
    .filter(
      (theme) =>
        theme.styleIds.includes(styleId) ||
        theme.defaultBackgroundColorStyleId === styleId ||
        theme.defaultTextColorStyleId === styleId
    )
    .map((theme) => ({ themeId: theme.id }))
}

function rewriteThemeStyleId(
  styleId: string,
  options: { replacementStyleId?: string; detach?: boolean },
  current: string | undefined
): string | undefined {
  if (current !== styleId) return current
  if (options.detach) return undefined
  return options.replacementStyleId
}

export function replaceOrDetachStyleReferences(
  doc: NativeDeckDocument,
  styleId: string,
  options: { replacementStyleId?: string; detach?: boolean }
): NativeDeckDocument {
  if (!options.replacementStyleId && !options.detach) {
    throw new Error('Deleting an in-use style requires replacementStyleId or detach: true.')
  }
  const slides = doc.slides.map((slide) => {
    let backgroundColorStyleId = slide.backgroundColorStyleId
    let background = slide.background
    if (slide.backgroundColorStyleId === styleId) {
      if (options.detach) {
        const named = resolveNamedStyle(doc, styleId, 'color')
        if (named.kind === 'color') background = { kind: 'color', color: named.color }
        backgroundColorStyleId = undefined
      } else {
        backgroundColorStyleId = options.replacementStyleId
      }
    }
    const elements = slide.elements.map((element) => {
      if (element.kind === 'richText') {
        if (
          element.textStyleId === styleId ||
          element.boxStyleId === styleId ||
          element.colorStyleId === styleId
        ) {
          if (options.detach) return detachElementStyleChannel(doc, element, styleId)
          return {
            ...element,
            ...(element.textStyleId === styleId ? { textStyleId: options.replacementStyleId } : {}),
            ...(element.boxStyleId === styleId ? { boxStyleId: options.replacementStyleId } : {}),
            ...(element.colorStyleId === styleId
              ? { colorStyleId: options.replacementStyleId }
              : {})
          }
        }
      }
      if (element.kind === 'shape' && element.boxStyleId === styleId) {
        if (options.detach) return detachElementStyleChannel(doc, element, styleId)
        return { ...element, boxStyleId: options.replacementStyleId }
      }
      return element
    })
    return {
      ...slide,
      ...(background ? { background } : {}),
      ...(backgroundColorStyleId !== undefined
        ? { backgroundColorStyleId }
        : slide.backgroundColorStyleId !== undefined
          ? { backgroundColorStyleId: undefined }
          : {}),
      elements
    }
  })
  // Strip undefined backgroundColorStyleId cleanly
  const cleaned = slides.map((slide) => {
    if (slide.backgroundColorStyleId !== undefined) return slide
    const cleaned = { ...slide }
    delete (cleaned as { backgroundColorStyleId?: string }).backgroundColorStyleId
    return cleaned
  })
  const namedStyles = (doc.namedStyles ?? [])
    .map((style) => {
      if (style.id === styleId || style.basedOnId !== styleId) return style
      if (options.detach) {
        // Bake parent chain into this style, then clear inheritance.
        const resolved = resolveNamedStyle(doc, style.id)
        const rest = { ...style } as NamedStyle & { basedOnId?: string }
        delete rest.basedOnId
        if (resolved.kind === 'color' && rest.kind === 'color') {
          return { ...rest, color: resolved.color }
        }
        if (resolved.kind === 'text' && rest.kind === 'text') {
          return { ...rest, textStyle: resolved.textStyle }
        }
        if (resolved.kind === 'box' && rest.kind === 'box') {
          return { ...rest, boxStyle: resolved.boxStyle }
        }
        return rest
      }
      return { ...style, basedOnId: options.replacementStyleId }
    })
    .filter((style) => style.id !== styleId)

  const themes = (doc.themes ?? []).map((theme) => {
    const usesStyle =
      theme.styleIds.includes(styleId) ||
      theme.defaultBackgroundColorStyleId === styleId ||
      theme.defaultTextColorStyleId === styleId
    if (!usesStyle) return theme

    let styleIds = theme.styleIds
    if (styleIds.includes(styleId)) {
      if (options.detach) {
        styleIds = styleIds.filter((id) => id !== styleId)
      } else if (options.replacementStyleId) {
        styleIds = [
          ...new Set(styleIds.map((id) => (id === styleId ? options.replacementStyleId! : id)))
        ]
      }
    }

    const defaultBackgroundColorStyleId = rewriteThemeStyleId(
      styleId,
      options,
      theme.defaultBackgroundColorStyleId
    )
    const defaultTextColorStyleId = rewriteThemeStyleId(
      styleId,
      options,
      theme.defaultTextColorStyleId
    )

    const next = { ...theme, styleIds }
    if (defaultBackgroundColorStyleId !== undefined) {
      next.defaultBackgroundColorStyleId = defaultBackgroundColorStyleId
    } else {
      delete (next as { defaultBackgroundColorStyleId?: string }).defaultBackgroundColorStyleId
    }
    if (defaultTextColorStyleId !== undefined) {
      next.defaultTextColorStyleId = defaultTextColorStyleId
    } else {
      delete (next as { defaultTextColorStyleId?: string }).defaultTextColorStyleId
    }
    return next
  })

  return {
    ...doc,
    slides: cleaned,
    namedStyles,
    themes
  }
}
