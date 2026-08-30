import type { NativeElement, NativeSlide } from '../types'

export type SlideFieldPatch = Partial<Omit<NativeSlide, 'id' | 'elements'>>
export type ElementFieldPatch = Partial<Omit<NativeElement, 'id' | 'kind'>>

export type DeckCommand =
  | { type: 'insertSlide'; slide: NativeSlide; index: number }
  | { type: 'removeSlide'; slideId: string }
  | { type: 'updateSlide'; slideId: string; slide: NativeSlide }
  | { type: 'reorderSlide'; slideId: string; toIndex: number }
  | { type: 'insertElement'; slideId: string; element: NativeElement; index: number }
  | { type: 'removeElement'; slideId: string; elementId: string }
  | { type: 'updateElement'; slideId: string; elementId: string; element: NativeElement }
  | { type: 'reorderElement'; slideId: string; elementId: string; toIndex: number }
  | { type: 'updateSlideFields'; slideId: string; fields: SlideFieldPatch }
  | { type: 'applyFieldsToAllSlides'; fields: SlideFieldPatch }
  | { type: 'pasteElements'; slideId: string; elements: NativeElement[]; index?: number }
  | { type: 'pasteSlides'; slides: NativeSlide[]; index?: number }
  | { type: 'compound'; commands: DeckCommand[] }

export interface DeckTransaction {
  id: string
  commands: DeckCommand[]
}
