import type { BoxStyle, TextStyle } from '../slideDocuments/types'

export const DISPLAY_TEMPLATE_FORMAT_VERSION = 1 as const

export type TemplateEdges = {
  top: number
  right: number
  bottom: number
  left: number
}

export type DisplayTemplateRegionRole =
  | 'body'
  | 'reference'
  | 'title'
  | 'section'
  | 'speaker'
  | 'caption'
  | 'custom'

export type DisplayTemplateFitPriority = 'preserve-font' | 'balanced' | 'minimize-pages'

export type DisplayTemplateSizeMode = 'fixed' | 'auto-fit'

export type DisplayTemplateAspectPolicy = 'scale' | 'letterbox' | 'crop' | 'variant-required'

export type DisplayTemplateBackground =
  | { mode: 'theme' }
  | { mode: 'black' }
  | { mode: 'green' }
  | { mode: 'transparent' }
  | { mode: 'none' }
  | { mode: 'custom'; color: string }

/** Declared and persisted here; honouring split budgets is VRS-124. */
export interface DisplayTemplateSplitRules {
  maxCharacters?: number
  maxWords?: number
  maxLines?: number
  linesPerSlide?: number
}

export interface DisplayTemplateRegion {
  id: string
  role: DisplayTemplateRegionRole
  /** Percentage of output width (0–100). */
  x: number
  /** Percentage of output height (0–100). */
  y: number
  /** Percentage of output width (0–100). */
  w: number
  /** Percentage of output height (0–100). */
  h: number
  /** Inner padding as percent of the region box. */
  padding: TemplateEdges
  horizontalAlign: 'start' | 'center' | 'end'
  verticalAlign: 'start' | 'center' | 'end'
  visible: boolean
  zIndex: number
  textStyle: TextStyle
  boxStyle: BoxStyle
  sizeMode: DisplayTemplateSizeMode
  preferredSizePt: number
  minSizePt: number
  fitPriority: DisplayTemplateFitPriority
}

export interface DisplayTemplate {
  id: string
  name: string
  formatVersion: number
  isBuiltIn: boolean
  revision: number
  referenceWidth: number
  referenceHeight: number
  aspectPolicy: DisplayTemplateAspectPolicy
  safeArea: TemplateEdges
  regions: DisplayTemplateRegion[]
  background: DisplayTemplateBackground
  splitRules: DisplayTemplateSplitRules
}

/** Mirrors ProjectItem['type'] without importing types.ts (avoids cycles). */
export type DisplayContentType = 'song' | 'scripture' | 'presentation' | 'media' | 'other'
export type DisplayOutputId = 'audience' | 'stage' | 'stream'

/**
 * Per-content-type defaults apply to every output until an output override is set.
 * VRS-119 edits this matrix; VRS-123 makes non-scripture rows live end-to-end.
 */
export interface DisplayTemplateAssignments {
  defaults: Partial<Record<DisplayContentType, string>>
  byOutput?: Partial<Record<DisplayOutputId, Partial<Record<DisplayContentType, string>>>>
}

export const ZERO_EDGES: TemplateEdges = { top: 0, right: 0, bottom: 0, left: 0 }
