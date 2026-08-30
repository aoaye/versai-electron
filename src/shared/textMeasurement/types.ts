import type {
  AvailableBox,
  DisplayTemplateFitPriority,
  DisplayTemplateRegion,
  DisplayTemplateSizeMode
} from '../displayTemplates/types'
import type { DocumentPosition } from '../slideDocuments/richText/positions'
import type { RichTextDocument } from '../slideDocuments/types'

export interface TextMeasureBoxPx {
  width: number
  height: number
}

export interface TextMeasureResult {
  fits: boolean
  /** Scale factor applied to preferred / span sizes for this measurement (1 = preferred). */
  resolvedScale: number
  /** Structured position where overflow begins (for VRS-121); absent when fits. */
  overflowPosition?: DocumentPosition
  measuredHeightPx?: number
}

/**
 * Process-neutral port for measuring structured rich text against a pixel box.
 * Renderer provides a DOM adapter; unit tests inject a fake.
 */
export interface TextMeasurer {
  measureTextBlock(
    content: RichTextDocument,
    region: DisplayTemplateRegion,
    boxPx: TextMeasureBoxPx,
    scale: number
  ): Promise<TextMeasureResult> | TextMeasureResult
}

export interface FitOrDetectOverflowInput {
  /** One document, or multiple pages/contents in the same source group (most constrained scale wins). */
  content: RichTextDocument | RichTextDocument[]
  region: DisplayTemplateRegion
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  /** Optional id so callers can stamp one shared scale across a page group (VRS-121). */
  sourceGroupId?: string
}

export interface FitOrDetectOverflowResult {
  fits: boolean
  resolvedScale: number
  overflowPosition?: DocumentPosition
  measuredHeightPx?: number
  /** Echo of region mode — evidence only; never mutates template preferred/min sizes. */
  sizeMode: DisplayTemplateSizeMode
  fitPriority: DisplayTemplateFitPriority
  sourceGroupId?: string
}

export type { DocumentPosition }
