export {
  DEFAULT_STAGE_CHORD_WIDGET_OPTIONS,
  STAGE_MULTI_PROFILE_CAPABILITY,
  STAGE_PROFILE_FORMAT_VERSION,
  STAGE_WIDGET_TYPES,
  ZERO_STAGE_EDGES
} from './types'
export type {
  StageChordContentMode,
  StageChordWidgetOptions,
  StageEdges,
  StageProfile,
  StageProfileBackground,
  StageProfileLibrary,
  StageWidget,
  StageWidgetDataMap,
  StageWidgetEmptyPolicy,
  StageWidgetOverflow,
  StageWidgetType,
  WidgetDataResult,
  WidgetDataStatus
} from './types'

export {
  STAGE_CHORD_WIDGET_DEFERRED_TO,
  STAGE_WIDGET_REGISTRY,
  isStageWidgetType,
  stageWidgetLabel
} from './registry'

export { buildMusicianChordViewModel, normalizeChordWidgetOptions } from './chordWidget'
export type {
  MusicianChordRow,
  MusicianChordRowKind,
  MusicianChordToken,
  MusicianChordViewModel
} from './chordWidget'

export { isMultiProfileActivationAllowed } from './capability'

export { validateStageProfile, validateStageProfileLibrary, validateStageWidget } from './validate'
export type { StageProfileValidationIssue } from './validate'

export {
  BUILTIN_STAGE_PROFILE_IDS,
  cloneBuiltinStageProfile,
  createLegacyStageConfidenceProfile,
  createProductionPreset,
  createSpeakerPreset,
  createWorshipLeaderPreset,
  listBuiltinStageProfiles
} from './presets'

export {
  defaultStageProfileLibrary,
  getActiveStageProfile,
  getStageProfileById,
  normaliseStageProfileLibrary
} from './normalize'

export { migrateStageProfiles } from './migrate'

export {
  duplicateStageProfile,
  exportStageProfileJson,
  exportStageProfileLibraryJson,
  importStageProfileJson,
  importStageProfileLibraryJson,
  removeCustomStageProfile,
  resetBuiltInStageProfile,
  setActiveStageProfile,
  upsertStageProfile
} from './library'

export { applyStageProfileCommand, invertStageProfileCommand } from './commands'
export type { StageProfileCommand, StageProfileMetaPatch, StageWidgetPatch } from './commands'

export {
  createStageProfileHistory,
  pushStageProfileCommand,
  redoStageProfileHistory,
  undoStageProfileHistory,
  STAGE_PROFILE_HISTORY_MAX_ENTRIES
} from './history'
export type { StageProfileHistoryEntry, StageProfileHistoryState } from './history'

export {
  buildStageWidgetDataMap,
  selectCountdown,
  selectCurrentSlide,
  selectNextSection,
  selectNextSlide,
  selectOperatorMessage,
  selectScriptureReference,
  selectServiceElapsed,
  selectSpeakerNotes,
  selectWallClock,
  selectWidgetData
} from './selectors'
export type { StageSelectorContext } from './selectors'
