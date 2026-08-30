import { assertLayoutPlanApplicable, planLayoutApplication } from '../layoutPlan'
import {
  detachElementStyles,
  detachElementStyleChannel,
  listElementsUsingStyle,
  listStylesBasedOnStyle,
  listThemesUsingStyle,
  replaceOrDetachStyleReferences
} from '../styleResolve'
import type { NativeDeckDocument, NativeElement, NativeRichTextElement, TextStyle } from '../types'
import type { DeckCommand } from './types'

function upsertById<T extends { id: string }>(items: T[] | undefined, item: T): T[] {
  const list = [...(items ?? [])]
  const index = list.findIndex((candidate) => candidate.id === item.id)
  if (index < 0) list.push(item)
  else list[index] = item
  return list
}

function reorderByIds<T extends { id: string }>(items: T[] | undefined, ids: string[]): T[] {
  const list = [...(items ?? [])]
  const byId = new Map(list.map((item) => [item.id, item]))
  const ordered: T[] = []
  for (const id of ids) {
    const item = byId.get(id)
    if (item) {
      ordered.push(item)
      byId.delete(id)
    }
  }
  for (const item of list) {
    if (byId.has(item.id)) ordered.push(item)
  }
  return ordered
}

function mapElement(
  document: NativeDeckDocument,
  slideId: string,
  elementId: string,
  update: (element: NativeElement) => NativeElement
): NativeDeckDocument {
  return {
    ...document,
    slides: document.slides.map((slide) => {
      if (slide.id !== slideId) return slide
      return {
        ...slide,
        elements: slide.elements.map((element) =>
          element.id === elementId ? update(element) : element
        )
      }
    })
  }
}

export function applyDesignResourceCommand(
  document: NativeDeckDocument,
  command: DeckCommand
): NativeDeckDocument | null {
  switch (command.type) {
    case 'upsertNamedStyle':
      return { ...document, namedStyles: upsertById(document.namedStyles, command.style) }
    case 'deleteNamedStyle': {
      const elementInUse = listElementsUsingStyle(document, command.styleId)
      const inheritanceInUse = listStylesBasedOnStyle(document, command.styleId)
      const themeInUse = listThemesUsingStyle(document, command.styleId)
      const inUse = elementInUse.length > 0 || inheritanceInUse.length > 0 || themeInUse.length > 0
      if (inUse && !command.replacementStyleId && !command.detach) {
        throw new Error(
          `Named style "${command.styleId}" is in use. Provide replacementStyleId or detach: true.`
        )
      }
      if (!inUse) {
        return {
          ...document,
          namedStyles: (document.namedStyles ?? []).filter((style) => style.id !== command.styleId)
        }
      }
      return replaceOrDetachStyleReferences(document, command.styleId, {
        replacementStyleId: command.replacementStyleId,
        detach: command.detach
      })
    }
    case 'reorderNamedStyles':
      return { ...document, namedStyles: reorderByIds(document.namedStyles, command.styleIds) }
    case 'upsertTheme':
      return { ...document, themes: upsertById(document.themes, command.theme) }
    case 'deleteTheme': {
      const themes = document.themes ?? []
      const slides = document.slides.map((slide) => {
        if (slide.themeId !== command.themeId) return slide
        if (command.replacementThemeId) return { ...slide, themeId: command.replacementThemeId }
        const rest = { ...slide }
        delete (rest as { themeId?: string }).themeId
        return rest
      })
      return {
        ...document,
        slides,
        themes: themes.filter((theme) => theme.id !== command.themeId)
      }
    }
    case 'reorderThemes':
      return { ...document, themes: reorderByIds(document.themes, command.themeIds) }
    case 'upsertLayout':
      return { ...document, layouts: upsertById(document.layouts, command.layout) }
    case 'deleteLayout':
      return {
        ...document,
        layouts: (document.layouts ?? []).filter((layout) => layout.id !== command.layoutId),
        slides: document.slides.map((slide) => {
          if (slide.layoutId !== command.layoutId) return slide
          const rest = { ...slide }
          delete (rest as { layoutId?: string }).layoutId
          return rest
        })
      }
    case 'reorderLayouts':
      return { ...document, layouts: reorderByIds(document.layouts, command.layoutIds) }
    case 'attachElementStyle':
      return mapElement(document, command.slideId, command.elementId, (element) => {
        if (element.kind === 'richText') {
          let draft = { ...element } as NativeRichTextElement & Record<string, unknown>
          // "Local only" must bake the channel being cleared so appearance is preserved.
          if (command.textStyleId === null && draft.textStyleId) {
            draft = detachElementStyleChannel(
              document,
              draft as NativeRichTextElement,
              draft.textStyleId as string
            ) as NativeRichTextElement & Record<string, unknown>
          } else if (command.textStyleId !== undefined && command.textStyleId !== null) {
            draft.textStyleId = command.textStyleId
            delete draft.textStyle
          }
          if (command.boxStyleId === null && draft.boxStyleId) {
            draft = detachElementStyleChannel(
              document,
              draft as NativeRichTextElement,
              draft.boxStyleId as string
            ) as NativeRichTextElement & Record<string, unknown>
          } else if (command.boxStyleId !== undefined && command.boxStyleId !== null) {
            draft.boxStyleId = command.boxStyleId
            delete draft.boxStyle
          }
          if (command.colorStyleId === null && draft.colorStyleId) {
            draft = detachElementStyleChannel(
              document,
              draft as NativeRichTextElement,
              draft.colorStyleId as string
            ) as NativeRichTextElement & Record<string, unknown>
          } else if (command.colorStyleId !== undefined && command.colorStyleId !== null) {
            draft.colorStyleId = command.colorStyleId
            // Clear conflicting local / override colour so named colour is visible.
            if (draft.textStyle && 'color' in (draft.textStyle as TextStyle)) {
              const nextText = { ...(draft.textStyle as TextStyle) }
              delete nextText.color
              if (Object.keys(nextText).length > 0) draft.textStyle = nextText
              else delete draft.textStyle
            }
            if (draft.textStyleOverrides && 'color' in (draft.textStyleOverrides as TextStyle)) {
              const nextOverrides = { ...(draft.textStyleOverrides as TextStyle) }
              delete nextOverrides.color
              if (Object.keys(nextOverrides).length > 0) {
                draft.textStyleOverrides = nextOverrides
              } else {
                delete draft.textStyleOverrides
              }
            }
          }
          return draft as NativeElement
        }
        if (element.kind === 'shape' && command.boxStyleId !== undefined) {
          if (command.boxStyleId === null && element.boxStyleId) {
            return detachElementStyleChannel(document, element, element.boxStyleId)
          }
          const draft = { ...element } as typeof element & Record<string, unknown>
          if (command.boxStyleId === null) delete draft.boxStyleId
          else {
            draft.boxStyleId = command.boxStyleId
            delete draft.boxStyle
          }
          return draft as NativeElement
        }
        return element
      })
    case 'detachElementStyles':
      return mapElement(document, command.slideId, command.elementId, (element) =>
        detachElementStyles(document, element)
      )
    case 'setElementStyleOverrides':
      return mapElement(document, command.slideId, command.elementId, (element) => {
        if (element.kind !== 'richText' && element.kind !== 'shape') return element
        const draft = { ...element } as NativeElement & Record<string, unknown>
        if (element.kind === 'richText') {
          if (command.textStyleOverrides === null) delete draft.textStyleOverrides
          else if (command.textStyleOverrides !== undefined) {
            draft.textStyleOverrides = command.textStyleOverrides
          }
        }
        if (command.boxStyleOverrides === null) delete draft.boxStyleOverrides
        else if (command.boxStyleOverrides !== undefined) {
          draft.boxStyleOverrides = command.boxStyleOverrides
        }
        return draft as NativeElement
      })
    case 'applyLayout': {
      const slide = document.slides.find((candidate) => candidate.id === command.slideId)
      const layout = (document.layouts ?? []).find((candidate) => candidate.id === command.layoutId)
      if (!slide || !layout) return document
      const plan = planLayoutApplication(slide, layout, {
        mode: command.mode,
        placeholderMap: command.placeholderMap,
        confirmDestructive: command.confirmDestructive,
        seed: command.seed
      })
      assertLayoutPlanApplicable(plan, command.confirmDestructive)
      if (command.mode === 'duplicateSlide') {
        const index = document.slides.findIndex((candidate) => candidate.id === command.slideId)
        const slides = [...document.slides]
        slides.splice(index + 1, 0, plan.previewSlide)
        return { ...document, slides }
      }
      return {
        ...document,
        slides: document.slides.map((candidate) =>
          candidate.id === command.slideId ? plan.previewSlide : candidate
        )
      }
    }
    case 'replaceDesignResources':
      return {
        ...document,
        ...(command.themes !== undefined ? { themes: command.themes } : {}),
        ...(command.namedStyles !== undefined ? { namedStyles: command.namedStyles } : {}),
        ...(command.layouts !== undefined ? { layouts: command.layouts } : {})
      }
    default:
      return null
  }
}

export function invertDesignResourceCommand(
  command: DeckCommand,
  before: NativeDeckDocument
): DeckCommand | null {
  switch (command.type) {
    case 'upsertNamedStyle': {
      const previous = (before.namedStyles ?? []).find((style) => style.id === command.style.id)
      return previous
        ? { type: 'upsertNamedStyle', style: previous }
        : { type: 'deleteNamedStyle', styleId: command.style.id, detach: true }
    }
    case 'deleteNamedStyle':
    case 'deleteTheme':
    case 'deleteLayout':
      return {
        type: 'compound',
        commands: [
          {
            type: 'replaceDesignResources',
            themes: before.themes,
            namedStyles: before.namedStyles,
            layouts: before.layouts
          },
          ...before.slides.map((slide) => ({
            type: 'updateSlide' as const,
            slideId: slide.id,
            slide
          }))
        ]
      }
    case 'replaceDesignResources':
      return {
        type: 'replaceDesignResources',
        themes: before.themes,
        namedStyles: before.namedStyles,
        layouts: before.layouts
      }
    case 'reorderNamedStyles':
      return {
        type: 'reorderNamedStyles',
        styleIds: (before.namedStyles ?? []).map((style) => style.id)
      }
    case 'upsertTheme': {
      const previous = (before.themes ?? []).find((theme) => theme.id === command.theme.id)
      return previous
        ? { type: 'upsertTheme', theme: previous }
        : { type: 'deleteTheme', themeId: command.theme.id }
    }
    case 'reorderThemes':
      return { type: 'reorderThemes', themeIds: (before.themes ?? []).map((theme) => theme.id) }
    case 'upsertLayout': {
      const previous = (before.layouts ?? []).find((layout) => layout.id === command.layout.id)
      return previous
        ? { type: 'upsertLayout', layout: previous }
        : { type: 'deleteLayout', layoutId: command.layout.id }
    }
    case 'reorderLayouts':
      return {
        type: 'reorderLayouts',
        layoutIds: (before.layouts ?? []).map((layout) => layout.id)
      }
    case 'attachElementStyle':
    case 'detachElementStyles':
    case 'setElementStyleOverrides': {
      const element = before.slides
        .find((slide) => slide.id === command.slideId)
        ?.elements.find((candidate) => candidate.id === command.elementId)
      return element
        ? {
            type: 'updateElement',
            slideId: command.slideId,
            elementId: command.elementId,
            element
          }
        : { type: 'compound', commands: [] }
    }
    case 'applyLayout': {
      if (command.mode === 'duplicateSlide') {
        const slide = before.slides.find((candidate) => candidate.id === command.slideId)
        const layout = (before.layouts ?? []).find((candidate) => candidate.id === command.layoutId)
        if (!slide || !layout) return { type: 'compound', commands: [] }
        const plan = planLayoutApplication(slide, layout, {
          mode: 'duplicateSlide',
          placeholderMap: command.placeholderMap,
          confirmDestructive: command.confirmDestructive,
          seed: command.seed
        })
        return { type: 'removeSlide', slideId: plan.previewSlide.id }
      }
      const slide = before.slides.find((candidate) => candidate.id === command.slideId)
      return slide
        ? { type: 'updateSlide', slideId: command.slideId, slide }
        : { type: 'compound', commands: [] }
    }
    default:
      return null
  }
}
