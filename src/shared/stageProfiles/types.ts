import type { BoxStyle, TextStyle } from '../slideDocuments/types'

/** Stage profile document format (VRS-176). */
export const STAGE_PROFILE_FORMAT_VERSION = 1 as const

/**
 * Commercial capability for simultaneous multi-profile Stage (VRS-176 reserves;
 * domain enforcement → VRS-187; multi-window activation → VRS-177).
 */
export const STAGE_MULTI_PROFILE_CAPABILITY = 'outputs.stage.multiProfile' as const

export type StageEdges = {
  top: number
  right: number
  bottom: number
  left: number
}

export const ZERO_STAGE_EDGES: StageEdges = { top: 0, right: 0, bottom: 0, left: 0 }

/**
 * Initial Stage widget kinds. Chord musician widget → VRS-183 (`chords`).
 */
export const STAGE_WIDGET_TYPES = [
  'current_slide',
  'next_slide',
  'next_section',
  'speaker_notes',
  'wall_clock',
  'service_elapsed',
  'countdown',
  'operator_message',
  'scripture_reference',
  'chords'
] as const

export type StageWidgetType = (typeof STAGE_WIDGET_TYPES)[number]

export type StageWidgetOverflow = 'clip' | 'ellipsis' | 'shrink'

export type StageWidgetEmptyPolicy = 'hide' | 'placeholder'

export type StageChordContentMode = 'lyrics' | 'chords' | 'both'

/** Per-widget chord display options (session projection — never rewrites library). */
export interface StageChordWidgetOptions {
  displayKey: string | null
  capo: number
  notationSystem: import('../songModel').NotationSystem
  enharmonicPrefer: '#' | 'b' | null
  contentMode: StageChordContentMode
  /** How many upcoming section occurrences to show after current (0 = current only). */
  lookAheadOccurrences: number
  showInstrumentalRows: boolean
  /** When true, adaptive lyric suggestion may decorate upcoming rows (never Live anchor). */
  showAdaptiveSuggestion: boolean
}

export const DEFAULT_STAGE_CHORD_WIDGET_OPTIONS: StageChordWidgetOptions = {
  displayKey: null,
  capo: 0,
  notationSystem: 'letter',
  enharmonicPrefer: null,
  contentMode: 'both',
  lookAheadOccurrences: 1,
  showInstrumentalRows: true,
  showAdaptiveSuggestion: true
}

export type StageProfileBackground =
  | { mode: 'black' }
  | { mode: 'transparent' }
  | { mode: 'custom'; color: string }

export interface StageWidget {
  id: string
  type: StageWidgetType
  /** Percentage of output width (0–100). */
  x: number
  /** Percentage of output height (0–100). */
  y: number
  /** Percentage of output width (0–100). */
  w: number
  /** Percentage of output height (0–100). */
  h: number
  zIndex: number
  visible: boolean
  textStyle: TextStyle
  boxStyle: BoxStyle
  overflow: StageWidgetOverflow
  /** When selector returns empty. */
  emptyPolicy: StageWidgetEmptyPolicy
  /** Shown when emptyPolicy is placeholder. */
  emptyLabel?: string
  /**
   * When selector returns missing/stale/degraded: hide the widget or show the
   * degraded label / last value per renderer policy.
   */
  degradationPolicy: 'hide' | 'show_degraded'
  /** Present when type === 'chords'. */
  chordOptions?: StageChordWidgetOptions
}

export interface StageProfile {
  id: string
  name: string
  formatVersion: typeof STAGE_PROFILE_FORMAT_VERSION
  isBuiltIn: boolean
  revision: number
  referenceWidth: number
  referenceHeight: number
  safeArea: StageEdges
  background: StageProfileBackground
  widgets: StageWidget[]
}

/** Persisted library on AppSettings (exactly one active profile for Core Free). */
export interface StageProfileLibrary {
  formatVersion: typeof STAGE_PROFILE_FORMAT_VERSION
  profiles: StageProfile[]
  /** Must reference a profile id in `profiles`. */
  activeProfileId: string
}

export type WidgetDataStatus = 'live' | 'empty' | 'missing' | 'stale' | 'degraded'

export type WidgetDataResult<T = string> =
  | { status: 'live'; value: T }
  | { status: 'empty' }
  | { status: 'missing'; reason: string }
  | { status: 'stale'; value: T; reason: string }
  | { status: 'degraded'; value?: T; reason: string }

/** Control-side snapshot embedded in StagePayload for Stage window rendering. */
export type StageWidgetDataMap = Partial<Record<string, WidgetDataResult<unknown>>>
