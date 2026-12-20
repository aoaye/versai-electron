import type {
  BoxStyle,
  DeckTheme,
  NamedStyle,
  NativeElement,
  NativeSlide,
  NativeSlideLayout,
  TextStyle
} from '../types'

export type SlideFieldPatch = Partial<Omit<NativeSlide, 'id' | 'elements'>>
export type ElementFieldPatch = Partial<Omit<NativeElement, 'id' | 'kind'>>

export type DeckCommand =
  | { type: 'replaceDeck'; document: import('../types').NativeDeckDocument }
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
  | { type: 'upsertNamedStyle'; style: NamedStyle }
  | {
      type: 'deleteNamedStyle'
      styleId: string
      replacementStyleId?: string
      detach?: boolean
    }
  | { type: 'reorderNamedStyles'; styleIds: string[] }
  | { type: 'upsertTheme'; theme: DeckTheme }
  | { type: 'deleteTheme'; themeId: string; replacementThemeId?: string }
  | { type: 'reorderThemes'; themeIds: string[] }
  | { type: 'upsertLayout'; layout: NativeSlideLayout }
  | { type: 'deleteLayout'; layoutId: string }
  | { type: 'reorderLayouts'; layoutIds: string[] }
  | {
      type: 'attachElementStyle'
      slideId: string
      elementId: string
      textStyleId?: string | null
      boxStyleId?: string | null
      colorStyleId?: string | null
    }
  | { type: 'detachElementStyles'; slideId: string; elementId: string }
  | {
      type: 'setElementStyleOverrides'
      slideId: string
      elementId: string
      textStyleOverrides?: TextStyle | null
      boxStyleOverrides?: BoxStyle | null
    }
  | {
      type: 'applyLayout'
      slideId: string
      layoutId: string
      mode: 'replace' | 'mapPlaceholders' | 'duplicateSlide'
      placeholderMap?: Record<string, string>
      confirmDestructive?: boolean
      seed?: string
    }
  | {
      type: 'replaceDesignResources'
      themes?: DeckTheme[]
      namedStyles?: NamedStyle[]
      layouts?: NativeSlideLayout[]
    }

export interface DeckTransaction {
  id: string
  commands: DeckCommand[]
}
