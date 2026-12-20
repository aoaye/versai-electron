import type { NativeDeckDocument, NativeElement, NativeSlide } from '../types'
import type { DeckCommand } from './types'
import { applyDesignResourceCommand, invertDesignResourceCommand } from './designResources'

export * from './types'
export * from './bulkBuilders'

function clampIndex(index: number, length: number): number {
  return Math.max(0, Math.min(Math.trunc(index), length))
}

function applyPatch<T extends object>(value: T, patch: Partial<T>): T {
  const next = { ...value }
  for (const [key, fieldValue] of Object.entries(patch)) {
    if (fieldValue === undefined) {
      delete (next as Record<string, unknown>)[key]
    } else {
      ;(next as Record<string, unknown>)[key] = fieldValue
    }
  }
  return next
}

function replaceSlide(
  document: NativeDeckDocument,
  slideId: string,
  update: (slide: NativeSlide) => NativeSlide
): NativeDeckDocument {
  const index = document.slides.findIndex((slide) => slide.id === slideId)
  if (index < 0) return document
  const slides = [...document.slides]
  slides[index] = update(slides[index])
  return { ...document, slides }
}

function replaceElement(
  document: NativeDeckDocument,
  slideId: string,
  elementId: string,
  update: (element: NativeElement) => NativeElement
): NativeDeckDocument {
  return replaceSlide(document, slideId, (slide) => {
    const index = slide.elements.findIndex((element) => element.id === elementId)
    if (index < 0) return slide
    const elements = [...slide.elements]
    elements[index] = update(elements[index])
    return { ...slide, elements }
  })
}

export function applyCommand(
  document: NativeDeckDocument,
  command: DeckCommand
): NativeDeckDocument {
  switch (command.type) {
    case 'replaceDeck':
      return command.document
    case 'insertSlide': {
      const slides = [...document.slides]
      slides.splice(clampIndex(command.index, slides.length), 0, command.slide)
      return { ...document, slides }
    }
    case 'removeSlide': {
      if (document.slides.length <= 1) return document
      const index = document.slides.findIndex((slide) => slide.id === command.slideId)
      if (index < 0) return document
      return {
        ...document,
        slides: [...document.slides.slice(0, index), ...document.slides.slice(index + 1)]
      }
    }
    case 'updateSlide':
      return replaceSlide(document, command.slideId, () => command.slide)
    case 'reorderSlide': {
      const fromIndex = document.slides.findIndex((slide) => slide.id === command.slideId)
      if (fromIndex < 0) return document
      const slides = [...document.slides]
      const [slide] = slides.splice(fromIndex, 1)
      slides.splice(clampIndex(command.toIndex, slides.length), 0, slide)
      return { ...document, slides }
    }
    case 'insertElement':
      return replaceSlide(document, command.slideId, (slide) => {
        const elements = [...slide.elements]
        elements.splice(clampIndex(command.index, elements.length), 0, command.element)
        return { ...slide, elements }
      })
    case 'removeElement':
      return replaceSlide(document, command.slideId, (slide) => {
        const index = slide.elements.findIndex((element) => element.id === command.elementId)
        if (index < 0) return slide
        return {
          ...slide,
          elements: [...slide.elements.slice(0, index), ...slide.elements.slice(index + 1)]
        }
      })
    case 'updateElement':
      return replaceElement(document, command.slideId, command.elementId, () => command.element)
    case 'reorderElement':
      return replaceSlide(document, command.slideId, (slide) => {
        const fromIndex = slide.elements.findIndex((element) => element.id === command.elementId)
        if (fromIndex < 0) return slide
        const elements = [...slide.elements]
        const [element] = elements.splice(fromIndex, 1)
        elements.splice(clampIndex(command.toIndex, elements.length), 0, element)
        return { ...slide, elements }
      })
    case 'updateSlideFields':
      return replaceSlide(document, command.slideId, (slide) =>
        applyPatch<NativeSlide>(slide, command.fields)
      )
    case 'applyFieldsToAllSlides':
      return {
        ...document,
        slides: document.slides.map((slide) => applyPatch<NativeSlide>(slide, command.fields))
      }
    case 'pasteElements':
      return replaceSlide(document, command.slideId, (slide) => {
        const elements = [...slide.elements]
        elements.splice(
          clampIndex(command.index ?? elements.length, elements.length),
          0,
          ...command.elements
        )
        return { ...slide, elements }
      })
    case 'pasteSlides': {
      const slides = [...document.slides]
      slides.splice(clampIndex(command.index ?? slides.length, slides.length), 0, ...command.slides)
      return { ...document, slides }
    }
    case 'compound':
      return command.commands.reduce(applyCommand, document)
    default: {
      const designed = applyDesignResourceCommand(document, command)
      if (designed) return designed
      return document
    }
  }
}

export function invertCommand(command: DeckCommand, before: NativeDeckDocument): DeckCommand {
  switch (command.type) {
    case 'replaceDeck':
      return { type: 'replaceDeck', document: before }
    case 'insertSlide':
      return { type: 'removeSlide', slideId: command.slide.id }
    case 'removeSlide': {
      const index = before.slides.findIndex((slide) => slide.id === command.slideId)
      return index < 0
        ? { type: 'compound', commands: [] }
        : { type: 'insertSlide', slide: before.slides[index], index }
    }
    case 'updateSlide': {
      const slide = before.slides.find((candidate) => candidate.id === command.slideId)
      return slide
        ? { type: 'updateSlide', slideId: command.slideId, slide }
        : { type: 'compound', commands: [] }
    }
    case 'reorderSlide': {
      const index = before.slides.findIndex((slide) => slide.id === command.slideId)
      return index < 0
        ? { type: 'compound', commands: [] }
        : { type: 'reorderSlide', slideId: command.slideId, toIndex: index }
    }
    case 'insertElement':
      return {
        type: 'removeElement',
        slideId: command.slideId,
        elementId: command.element.id
      }
    case 'removeElement': {
      const slide = before.slides.find((candidate) => candidate.id === command.slideId)
      const index = slide?.elements.findIndex((element) => element.id === command.elementId) ?? -1
      return index < 0 || !slide
        ? { type: 'compound', commands: [] }
        : { type: 'insertElement', slideId: command.slideId, element: slide.elements[index], index }
    }
    case 'updateElement': {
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
    case 'reorderElement': {
      const slide = before.slides.find((candidate) => candidate.id === command.slideId)
      const index = slide?.elements.findIndex((element) => element.id === command.elementId) ?? -1
      return index < 0
        ? { type: 'compound', commands: [] }
        : {
            type: 'reorderElement',
            slideId: command.slideId,
            elementId: command.elementId,
            toIndex: index
          }
    }
    case 'updateSlideFields': {
      const slide = before.slides.find((candidate) => candidate.id === command.slideId)
      return slide
        ? { type: 'updateSlide', slideId: command.slideId, slide }
        : { type: 'compound', commands: [] }
    }
    case 'applyFieldsToAllSlides':
      return {
        type: 'compound',
        commands: before.slides.map((slide) => ({
          type: 'updateSlide' as const,
          slideId: slide.id,
          slide
        }))
      }
    case 'pasteElements':
      return {
        type: 'compound',
        commands: [...command.elements].reverse().map((element) => ({
          type: 'removeElement' as const,
          slideId: command.slideId,
          elementId: element.id
        }))
      }
    case 'pasteSlides':
      return {
        type: 'compound',
        commands: [...command.slides].reverse().map((slide) => ({
          type: 'removeSlide' as const,
          slideId: slide.id
        }))
      }
    case 'compound': {
      let current = before
      const inverses: DeckCommand[] = []
      for (const nested of command.commands) {
        inverses.unshift(invertCommand(nested, current))
        current = applyCommand(current, nested)
      }
      return { type: 'compound', commands: inverses }
    }
    default: {
      const designed = invertDesignResourceCommand(command, before)
      return designed ?? { type: 'compound', commands: [] }
    }
  }
}
