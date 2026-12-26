import type { LiveTranscriptionBackendId } from './transcription'
export interface WindowState {
  x?: number
  y?: number
  width?: number
  height?: number
  isMaximized?: boolean
}

export interface IpcResponse<T = unknown> {
  success: boolean
  data?: T
  error?: {
    message: string
    code?: string
    /** Present when code is CAPABILITY_DENIED (VRS-187). */
    capability?: import('./capabilities/enforce').CapabilityExplanation
  }
}

export interface DisplayInfo {
  id: number
  label: string
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
  isPrimary: boolean
}

// --- Project ---

export interface RevisionInfo {
  id: string
  name: string
  planId: string
  parentId: string | null
  createdAt: number
  assets: string[]
}

export interface PlanRevision extends Pick<ProjectData, 'items' | 'slidesData'> {
  info: RevisionInfo
  missing: string[]
}

export interface ProjectMetadata {
  portableOrigin?: { planId: string; revisionId: string }
  serviceDate?: string
  checkpointId?: string
  id: string
  name: string
  path: string
  lastModified: number
}

export interface VerseSegment {
  bookNumber: number
  bookName: string
  chapter: number
  /** Inclusive. Omit both for a whole-chapter selection (e.g. Psalm 23). */
  start?: number
  end?: number
}

export interface ScriptureSelection {
  translationId: string
  secondaryTranslationId?: string | null
  segments: VerseSegment[]
}

export type CanonicalRef = { canonicalVerseId: string } | { startId: string; endId: string }

export interface VerseAnchor {
  bookNumber: number
  chapter: number
  verse: number
}

export interface ProjectItem {
  timing?: {
    owner?: string
    start?: string
    minutes?: number
    loopGroup?: 'pre' | 'post'
  }
  portableSource?: { sourceId?: string; revisionId?: string; issues: string }
  id: string
  title: string
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other'
  isActive?: boolean
  notes?: string
  filePath?: string
  mediaType?: 'image' | 'video' | 'audio' | 'background'
  loop?: boolean
  preload?: 'auto' | 'metadata' | 'none'
  scriptureSelection?: ScriptureSelection
  /** Library song id when this agenda item was prepared from the catalog (VRS-172). */
  librarySongId?: string | null
  /** Optional service-specific words. The source song and version stay linked. */
  serviceLyrics?: string
  /** Pinned song version; required when songVersionPolicy is pinned. */
  songVersionId?: string | null
  /** Default at agenda prepare is pinned (VRS-172). */
  songVersionPolicy?: 'pinned' | 'follow_latest'
  /** Library slide deck id when this agenda item was prepared from the slide library. */
  librarySlideId?: string | null
  /** Library media item id when this agenda item was prepared from the media library. */
  libraryMediaId?: string | null
}

// --- Slides ---

export interface SlideElement {
  type: 'text' | 'image' | 'shape' | 'video'
  x: number // percentage
  y: number // percentage
  w: number // percentage
  h: number // percentage
  /** Degrees clockwise; omitted means 0 (VRS-155). */
  rotation?: number
  text?: string
  color?: string
  fontSize?: number // in pt
  fontFamily?: string
  align?: 'left' | 'center' | 'right' | 'justify'
  imagePath?: string
  /** Structured rich text when projected from a native richText element (VRS-156). */
  richText?: import('./slideDocuments/types').RichTextDocument
  textStyle?: import('./slideDocuments/types').TextStyle
  boxStyle?: import('./slideDocuments/types').BoxStyle
  /** Shape projection (VRS-157). */
  shapeType?: 'rect' | 'ellipse' | 'line'
  objectFit?: 'contain' | 'cover' | 'fill'
  crop?: import('./slideDocuments/types').ImageCrop
  focalPoint?: import('./slideDocuments/types').FocalPoint
  /** Video projection (VRS-157). */
  videoPath?: string
  muted?: boolean
  loop?: boolean
  posterPath?: string
  name?: string
}

export type ScriptureArrangement = 'stacked' | 'side-by-side' | 'reference-view'

export interface ScriptureSlideBlock {
  label: string
  reference: string
  text: string
}

export interface ScriptureSlideContent {
  suggestionId?: string
  arrangement: ScriptureArrangement
  primary: ScriptureSlideBlock
  secondary?: ScriptureSlideBlock
  /** Set when secondary alignment is not one-to-one (operator diagnostics). */
  secondaryStatus?: import('./scriptureAlignment').SecondaryVerseStatus
  /** Origin of the scripture presentation for post-service provenance & Memory (AI-09). */
  triggerSource?: import('./serviceEvents').ScriptureTriggerSource
}

export type ProjectSlideContentKind = 'scripture' | 'default'

export interface ProjectSlide {
  alternateLyrics?: {
    translation?: string
    transliteration?: string
    color?: string
    scale?: number
  }
  projectedLyrics?: { primary: string; secondary: string; color: string; scale: number }
  id: string
  text: string
  contentKind?: ProjectSlideContentKind
  scripture?: ScriptureSlideContent
  /** Solid color for slide text (native decks). Defaults to white in renderers. */
  textColor?: string
  /** Structured primary rich text when available (VRS-156) — preferred over markdown flattening. */
  richText?: import('./slideDocuments/types').RichTextDocument
  textStyle?: import('./slideDocuments/types').TextStyle
  boxStyle?: import('./slideDocuments/types').BoxStyle
  /** Primary text alignment for layout projection (VRS-156); free elements use SlideElement.align. */
  textAlign?: 'left' | 'center' | 'right' | 'justify'
  layout?: 'text-only' | 'image-only' | 'split-horizontal' | 'split-vertical' | 'lower-third'
  imagePath?: string
  /**
   * Structured per-role text for display templates (title/section/caption/…).
   * Never derived by splitting body on `\n\n` (VRS-118).
   */
  roleContent?: Partial<
    Record<import('./displayTemplates/types').DisplayTemplateRegionRole, string>
  >
  backgroundType?: 'color' | 'image' | 'video' | 'none'
  backgroundColor?: string
  backgroundImage?: string
  transition?: 'cut' | 'fade'
  transitionDuration?: number
  duration?: number
  notes?: string
  elements?: SlideElement[]
  /**
   * Precomputed auto-fit scale for template regions (VRS-120).
   * Compositor applies when region sizeMode === 'auto-fit'; never measured on the live path.
   */
  resolvedFontScale?: number
  /** True when content does not fit even at the auto-fit floor (evidence for VRS-121). */
  fitOverflows?: boolean
  /** Structured position where overflow begins — for VRS-121 pagination. */
  fitOverflowPosition?: import('./slideDocuments/richText/positions').DocumentPosition
  /** Source group sharing one resolvedFontScale across pages (VRS-120 / VRS-121). */
  fitSourceGroupId?: string
  /**
   * Generated-page metadata (VRS-121). Present on slides produced by
   * `paginateGeneratedContent`; absent on authored native decks.
   */
  pageIndex?: number
  pageCount?: number
  /** Logical cue id before pagination; VRS-122 groups on this. */
  sourceSlideId?: string
  templateRevision?: number
  variantKey?: string
  contentHash?: string
  authoritativeOutputId?: import('./displayTemplates/types').DisplayOutputId
  /**
   * Assignment-matrix row used when this slide was generated (VRS-123).
   * Lets payloads/preview resolve song/other/media without a live agenda item
   * (library transient go-live / preview).
   */
  generatedContentType?: import('./displayTemplates/types').DisplayContentType
}

export interface ProjectData {
  metadata: ProjectMetadata
  items: ProjectItem[]
  slidesData: Record<string, ProjectSlide[]>
}

/** Autosave history slots (newest → oldest). VRS-062 / consumed by VRS-063. */
export type AutosaveSlotName = 'current' | 'previous' | 'backup1' | 'backup2'

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error'

/** Minimal session state persisted with autosave for crash recovery (VRS-063 / VRS-201). */
export interface AutosaveSession {
  activeId: string
  liveId: string
  activeSlideId: string
  liveSlideId: string
  selectedTab?: string
  panelStates?: PanelStates
  /** Versioned Dockview layout for crash recovery (VRS-193). */
  workspaceLayout?: import('./workspaceLayoutSnapshot').WorkspaceLayoutSnapshot
  previewSource?: import('./presentationSource').PresentationPreviewSource
  activeDocumentSessionId?: string | null
}

export interface AutosaveSnapshot {
  version: 1
  savedAt: number
  project: ProjectMetadata | null
  items: ProjectItem[]
  slidesByItemId: Record<string, ProjectSlide[]>
  session: AutosaveSession
  documentRecovery?: import('./documentSessionRecovery').DocumentSessionRecoverySnapshot
}

export interface AutosaveWriteResult {
  dir: string
  currentPath: string
  savedAt: number
}

export interface AutosaveProbeSummary {
  projectName?: string
  savedAt?: number
  itemCount: number
  projectId?: string
}

export interface AutosaveProbeResult {
  needsRecovery: boolean
  snapshot?: AutosaveSnapshot
  summary?: AutosaveProbeSummary
  autosaveDir: string | null
}

export type LeftPanelId = 'service-flow' | 'library-browser' | 'live-transcript'

export interface PaneLayoutState {
  collapsed: boolean
  sizePct: number
}

export interface PanelStates {
  left: PaneLayoutState
  right: PaneLayoutState
  bottom: PaneLayoutState
}

export type OutputMode = 'live' | 'blackout' | 'logo' | 'clear'

export type PresentationMode = 'preview-live' | 'direct-live'

export interface KeyboardShortcuts {
  nextSlide: string
  prevSlide: string
  previewNextSlide: string
  previewPrevSlide: string
  jumpSlide1: string
  jumpSlide2: string
  jumpSlide3: string
  jumpSlide4: string
  jumpSlide5: string
  jumpSlide6: string
  jumpSlide7: string
  jumpSlide8: string
  jumpSlide9: string
  goLive: string
  suppressScripture: string
  freeze: string
  blackout: string
  logo: string
  clear: string
  save: string
  search: string
  focusAgenda: string
  focusLibrary: string
  focusLiveTranscript: string
  focusEditorViewer: string
  focusOutputPreview: string
  focusMediaBrowser: string
  toggleOutputPreview: string
  toggleEditorFocus: string
  maximizeActivePanel: string
  cycleWorkspacePanel: string
}

export interface TemplateItemSpec {
  scriptureSelection?: ScriptureSelection
  title: string
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other'
  slides: string[]
}

export interface ServiceTemplate {
  id: string
  name: string
  description: string
  items: TemplateItemSpec[]
  isCustom?: boolean
}

export type TranslationDisplayMode = 'primary' | 'secondary' | 'both'

export interface OutputProfile {
  lyricLanguage?: 'original' | 'translation' | 'transliteration' | 'bilingual' | 'phonetic'
  maxLinesPerSlide?: 2 | 3 | 4 | 6
  id: 'audience' | 'stage' | 'stream'
  /**
   * When true, this output window should be open.
   * Audience defaults to true; stage/stream default false.
   * Go Live never opens windows — Outputs panel toggles and deferred
   * post-operator-ready idle restore do (VRS-067; not at settings hydrate).
   */
  enabled?: boolean
  displayId?: number
  backgroundMode: 'transparent' | 'chroma' | 'black' | 'theme' | 'custom'
  customBackgroundColor?: string
  /** Which translation(s) this output shows when scripture is live. Default primary. */
  translationDisplay?: TranslationDisplayMode
}

export interface AppSettings {
  venues?: import('./venue').Venue[]
  theme: 'light' | 'dark' | 'system'
  operatorAppearance?: import('./operatorAppearance').OperatorAppearance
  language: string
  autoUpdate: boolean
  panelStates?: PanelStates
  /** Versioned Dockview layout (VRS-193). Sole live layout authority once set. */
  workspaceLayout?: import('./workspaceLayoutSnapshot').WorkspaceLayoutSnapshot
  /** Saved operator layout presets (VRS-194). */
  workspaceUserPresets?: import('./workspaceLayoutPresets').WorkspaceUserPreset[]
  workspaceLayoutLocked?: boolean
  /** Baseline for reset, retained while adjusting the layout. */
  activeWorkflowPresetId?: string | null
  selectedTab?: string
  recentProjects?: ProjectMetadata[]
  startupBehavior?: 'dashboard' | 'last-project' | 'new-project'
  shortcuts?: KeyboardShortcuts
  defaultLocation?: string
  customTemplates?: ServiceTemplate[]
  defaultTransition?: 'cut' | 'fade' | 'dissolve'
  defaultTransitionDuration?: number
  performanceMode?: import('./transcription').SystemPerformanceMode
  presentationMode?: PresentationMode
  /** @deprecated Read via `readTranslationLabelFormat`; written as `translationLabelFormat`. */
  bibleVersionDisplay?: 'id' | 'name'
  translationLabelFormat?: 'id' | 'name'
  primaryTranslationId?: string
  secondaryTranslationId?: string | null
  /**
   * Lexical search corpus policy (VRS-133 / design §36.2).
   * Display translation remains `primaryTranslationId` (VRS-113).
   */
  searchCorpusMode?: import('./retrieval/searchCorpus').SearchCorpusMode
  /** Used when `searchCorpusMode` is `selected`. */
  searchTranslationIds?: string[]
  scriptureVerseLayout?: 'per-verse' | 'continuous'
  /** Display formats for generated output content (VRS-118). */
  displayTemplates?: import('./displayTemplates/types').DisplayTemplate[]
  displayTemplateAssignments?: import('./displayTemplates/types').DisplayTemplateAssignments
  /**
   * Versioned Stage profile library (VRS-176). Independent of Audience display templates.
   * One active profile is Core Free; multi-active → `outputs.stage.multiProfile` (VRS-187/177).
   */
  stageProfiles?: import('./stageProfiles/types').StageProfileLibrary
  /**
   * Multi-route Stage outputs (VRS-177). Each route binds one profile to one display.
   * Core Free: one enabled route without `outputs.stage.multiProfile`.
   */
  stageRoutes?: import('./stageRoutes/types').StageRouteLibrary
  /**
   * One-device multichannel output routing library (VRS-181).
   * Activation gated by `audio.routing.multichannel` (soft until VRS-187).
   */
  audioRouting?: import('./audioRouting').AudioRoutingLibrary
  /**
   * NDI High Bandwidth SDR send profile (VRS-179). Independent of Stream
   * capture-window enable; linux/x64 only until other platforms PASS VRS-178.
   */
  ndi?: import('./ndi').NdiOutputSettings
  /** Layout when two translations appear on one slide (VRS-115). Default stacked. */
  scriptureDualArrangement?: ScriptureArrangement
  /** Operator scripture viewer columns. Default 1. Two-column flow is opt-in. */
  scriptureViewerColumns?: 1 | 2
  /**
   * Operator scripture browse layout. Default `chapter`.
   * `continuous` is a trial whole-book list (VRS-106); do not promote without a follow-up.
   */
  scriptureBrowseMode?: 'chapter' | 'continuous'
  /** Absolute path to church logo for logo output mode; empty/unset = VersAI fallback. */
  churchLogoPath?: string
  /** Default font for non-scripture presentation / slide text on outputs. */
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  /** Output monitor & logo preview aspect ratio preset or custom `W:H` (UI-23). */
  outputAspectRatio?: string
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>
  /**
   * Local control API (VRS-231). Off by default; loopback unless LAN is explicit.
   */
  localControl?: import('./localControl').LocalControlSettings
  /**
   * MIDI control dispatch enable (VRS-234). Off by default.
   * Mapping profiles live under userData/midi-control; this flag only arms ingest.
   */
  midiControl?: import('./midiControl').MidiControlSettings
  /**
   * Lighting control enable (VRS-235). Off by default.
   * Looks/endpoints live under userData/lighting-control.
   */
  lightingControl?: import('./lightingControl').LightingControlSettings
  /**
   * Time-coded cue sequences enable (VRS-236). Off by default.
   * Profiles live under userData/timecode-cues; enable ≠ armed.
   */
  timecodeCues?: import('./timecodeCues').TimecodeCuesSettings
  /** Countdown timer presets in seconds */
  timerPresets?: number[]
  /** Left workspace panel stack order */
  leftPanelOrder?: string[]
  /** Per-pane accordion collapse for the left stack (VRS-229). */
  leftPanelCollapsed?: Partial<Record<LeftPanelId, boolean>>
  /** Quick Access strip collapse per library section */
  quickAccessCollapsed?: Partial<Record<'songs' | 'slides' | 'media', boolean>>
  /** Runtime live-audio capture. Off by default; does not uninstall models. */
  audioCaptureEnabled?: boolean
  /** Empty string selects the system default input. */
  audioInputDeviceId?: string
  /** Echo cancellation / noise suppression / AGC. Off for clean mixer feeds. */
  audioProcessingEnabled?: boolean
  /** Channel selection for stereo/multichannel interpreter setups. Default 'mono-mix'. */
  audioChannelMode?: import('./audioCapture').InputChannelMode
  /** Voice activity detection on the live PCM path. Timing evidence only. */
  transcriptDisplayPolish?: boolean
  /** Persistent custom church hotwords / alias mappings (newline-delimited, VRS-346). */
  customHotwords?: string
  audioVadEnabled?: boolean
  /** 0 = conservative (fewer false starts), 1 = most sensitive. Default 0.35. */
  audioVadSensitivity?: number
  /**
   * When false, the live transcript pane is omitted from the left stack.
   * Hide is UI-only; capture/ASR keep running. Default true.
   */
  liveTranscriptVisible?: boolean
  /**
   * @deprecated Migrated to `performanceMode` + `spokenLanguage` (VRS-353).
   */
  liveTranscriptionBackend?: LiveTranscriptionBackendId
  /** Spoken language policy for automatic tier-based speech recognition routing (VRS-353). */
  spokenLanguage?: import('./transcription/languagePolicy').SpokenLanguage
  /** One-shot VRS-353 migration marker: legacy performanceMode/backend moved to 4-tier routing. */
  asrTierMigrated?: boolean
  /** One-shot AI-03 migration marker: legacy moonshine/whisper default moved to zipformer-en. */
  liveAsrDefaultMigrated?: boolean
  /**
   * Optional local inference compute preference (VRS-349). Default 'auto'.
   * Set to 'cpu' to keep Sherpa/Transformers inference off integrated GPUs.
   */
  inferenceDevicePreference?: InferenceDevicePreference
  /**
   * Local/org policy: preflight defaults to “record this service” when true.
   * Does not start recording by itself. Default false (VRS-141).
   */
  recordingEnabledDefault?: boolean
  /** Optional anonymous grouping on finalized local recordings. */
  speakerDetectionEnabled?: boolean
  /** Delete finalized recordings older than this many days. 0 = age prune off. Default 30. */
  recordingRetentionDays?: number
  /** Soft cap on total recordings size in GB. 0 = size prune off. Default 10. */
  recordingMaxGb?: number
  /**
   * Local transcript retention for service runs (VRS-218). Default OFF (fail-closed).
   * Distinct from audio recording retention (VRS-141).
   */
  transcriptRetentionMode?: import('./serviceTranscript').TranscriptRetentionMode
  /** SAVE_LOCAL age prune in days. 0 = age prune off. Default 30. */
  transcriptRetentionDays?: number
  /** SAVE_LOCAL soft size cap in MB of retained transcript text. 0 = size prune off. Default 100. */
  transcriptRetentionMaxMb?: number
  /** Desired embedding model tier (VRS-127). Default fast. */
  desiredEmbeddingTier?: 'fast' | 'balanced' | 'accurate'
  /** Live suggestion automation ladder (VRS-147 / VRS-217). Only suggestions_only is enabled until calibration PASS. */
  reviewMarkers?: Record<string, string[]>
  reviewMarkerNotes?: Record<string, Record<string, string>>
  reviewVocabulary?: string[]
  scriptureSnoozeSeconds?: number
  automationLevel?:
    | 'suggestions_only'
    | 'auto_select_slides'
    | 'auto_display_lyrics'
    | 'auto_select_scripture'
    | 'auto_display_scripture'
    | 'fully_automatic'
  /** Dev/beta live suggestion diagnostics panel (VRS-148). Default false. */
  liveSuggestionDiagnosticsEnabled?: boolean
  /** Automatically add accepted live suggestion scriptures to the Service Agenda (AI-18). Default false. */
  autoAddLiveSuggestionsToAgenda?: boolean
  /**
   * Opt-in verse-completion follow-along for the currently live scripture passage (VRS-347).
   * Separate from semantic-search `auto_display_scripture` automation. Default 'off'.
   */
  scriptureFollowAlongMode?: import('./liveSuggestions/verseFollowAlong').ScriptureFollowAlongMode
  /**
   * Context-gated voice navigation during live scripture. New profiles default to on.
   */
  voiceNavigationCuesEnabled?: boolean
  /** Follow the live song independently of diagnostics. On unless disabled. */
  lyricTrackingEnabled?: boolean
  /** Dev lyric-tracking diagnostics panel (VRS-169). Default false. */
  lyricTrackingDiagnosticsEnabled?: boolean
  /**
   * SMPTE LTC ingest toggle (VRS-175). Disabled by default so no unattended
   * audio channel is auditioned. Independent from MTC.
   */
  ltcEnabled?: boolean
  /** Audio input device id used for LTC. Empty means no auto-grab. */
  ltcAudioDeviceId?: string
  /** Channel index within the LTC input device (0-based). */
  ltcChannelIndex?: number
  /** Expected frame rate; `auto` accepts any decoded rate. */
  ltcExpectedFrameRate?: 'auto' | '23.976' | '24' | '25' | '29.97-ND' | '29.97-DF' | '30'
  /** MIDI Time Code ingest toggle (VRS-175). */
  mtcEnabled?: boolean
  /** Web MIDI port id used for MTC. Empty means no auto-grab. */
  mtcMidiPortId?: string
  /** Expected frame rate; `auto` accepts any decoded rate. */
  mtcExpectedFrameRate?: AppSettings['ltcExpectedFrameRate']
  /** Operator wall offset applied to external TC displays (microseconds). */
  timeCodeUserOffsetUs?: number
  /** Milliseconds LTC/MTC may freewheel before the mapping segment closes. */
  timeCodeFreewheelMs?: number
  /** Operator-only diagnostics surface. Default false. */
  timeCodeDiagnosticsEnabled?: boolean
  /** Enables Advanced / Production Mode tools (Channel Topology, diagnostics, etc.). Default false. */
  advancedMode?: boolean
  /** Prompt with unified Service Start & Recording Consent dialog before auto-starting a service. Default true. */
  promptBeforeAutoStartService?: boolean
}

export interface OpenOutputWindowsState {
  audience: boolean
  stage: boolean
  stream: boolean
}

export interface AudiencePayload {
  testUntil?: number
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  activeLiveSlide?: ProjectSlide
  liveOutputText: string
  isLiveScripture: boolean
  liveBackgroundMedia?: string
  isTimerActive: boolean
  countdownTimeLeft: number
  defaultTransition: 'cut' | 'dissolve' | 'fade'
  defaultTransitionDuration: number
  scriptureVerseLayout?: 'per-verse' | 'continuous'
  churchLogoPath?: string
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  /** Resolved translation display for this output (VRS-114). */
  translationDisplay: TranslationDisplayMode
  /** Resolved display template for this output + live content (VRS-118). */
  template: import('./displayTemplates/types').DisplayTemplate
  profile: OutputProfile
  /** True when another window/engine (operator routing or Audience) owns program audio. */
  muteProgramAudio?: boolean
  playback?: {
    clip?: import('./clip').Clip
    seekEpoch?: number
    isPlaying: boolean
    currentTime: number
    duration: number
    isMuted: boolean
    isLooping: boolean
  }
}

export interface UpdateStatus {
  status: 'available' | 'not-available'
  version?: string
  releaseNotes?: string
}

export type SongSectionType = 'verse' | 'chorus' | 'bridge' | 'tag' | 'outro'

export interface ParsedSection {
  type: SongSectionType
  /** Auto-generated label, e.g. "Verse 1", "Chorus 2" */
  label: string
  /** Raw lyric content for this section (marker line stripped) */
  content: string
  /** 0-based position in the song */
  index: number
}

export interface SongTagInfo {
  id: string
  name: string
  createdAt: Date
}

export interface SongWithTags {
  id: string
  title: string
  artist: string | null
  composer: string | null
  lyrics: string | null
  verseArrangement: string | null
  /** Tip version pointer; null only before canonical migration. */
  latestVersionId?: string | null
  isFavorite: boolean
  createdAt: Date
  updatedAt: Date
  tags: SongTagInfo[]
}

export interface StageNotice {
  readonly text: string
  readonly tone?: 'info' | 'warning'
}

export interface StagePayload {
  testUntil?: number
  browserFrozen?: boolean
  browserStage?: { next: string; key: string; chords: string[][] }
  /** Route instance this payload targets (VRS-177). */
  routeId: string
  routeName?: string
  bindingStatus?: import('./stageRoutes/types').StageRouteBindingStatus
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  activeLiveSlide: ProjectSlide | undefined
  liveOutputText: string
  isLiveScripture: boolean
  isTimerActive: boolean
  countdownTimeLeft: number
  currentTime: Date
  /** Monotonic service elapsed ms when ACTIVE run; null otherwise. */
  serviceElapsedMs?: number | null
  churchLogoPath?: string
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  translationDisplay: TranslationDisplayMode
  /** Ephemeral non-blocking notice pill (e.g. missing requested translation, VRS-361). */
  stageNotice?: StageNotice | null
  /** Resolved display template for this output + live content (VRS-118). */
  template: import('./displayTemplates/types').DisplayTemplate
  profile: OutputProfile
  /** Active Stage profile document (VRS-176). */
  stageProfile: import('./stageProfiles/types').StageProfile
  /** Precomputed widget selector results keyed by widget id. */
  widgetData: import('./stageProfiles/types').StageWidgetDataMap
  playback?: {
    clip?: import('./clip').Clip
    seekEpoch?: number
    isPlaying: boolean
    currentTime: number
    duration: number
    isMuted: boolean
    isLooping: boolean
  }
}

export interface StreamPayload {
  testUntil?: number
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  activeLiveSlide: ProjectSlide | undefined
  liveOutputText: string
  isLiveScripture: boolean
  liveBackgroundMedia?: string
  isTimerActive: boolean
  countdownTimeLeft: number
  churchLogoPath?: string
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  translationDisplay: TranslationDisplayMode
  /** Resolved display template for this output + live content (VRS-118). */
  template: import('./displayTemplates/types').DisplayTemplate
  profile: OutputProfile
  /** True when another window/engine (operator routing or Audience) owns program audio. */
  muteProgramAudio?: boolean
  playback?: {
    clip?: import('./clip').Clip
    seekEpoch?: number
    isPlaying: boolean
    currentTime: number
    duration: number
    isMuted: boolean
    isLooping: boolean
  }
}

// --- Display templates (VRS-118) ---
export type {
  DisplayAspectFamily,
  DisplayAspectTarget,
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  DisplayTemplateAspectPolicy,
  DisplayTemplateBackground,
  DisplayTemplateFitPriority,
  DisplayTemplateRegion,
  DisplayTemplateRegionOverride,
  DisplayTemplateRegionRole,
  DisplayTemplateSizeMode,
  DisplayTemplateSplitRules,
  DisplayTemplateVariant,
  AvailableBox,
  OutputAspectDescriptor,
  TemplateDiagnostic,
  TemplateEdges,
  VariantResolutionKind
} from './displayTemplates/types'
export {
  ASPECT_FAMILY_DIMENSIONS,
  BUILTIN_DISPLAY_TEMPLATES,
  BUILTIN_TEMPLATE_IDS,
  DISPLAY_TEMPLATE_FORMAT_VERSION,
  checkDisplayTemplateCompatibility,
  materializeVariant,
  migrateLegacyDisplaySettings,
  normaliseDisplayTemplateAssignments,
  normaliseDisplayTemplates,
  resolveAvailableBox,
  resolveAvailableBoxForTarget,
  resolveColumnAvailableBox,
  resolveDisplayTemplate,
  resolvePaginationAuthority,
  resolveSharedPageCounts,
  resolveVariant,
  validateTemplateAgainstOutputs
} from './displayTemplates/index'

export type {
  StageEdges,
  StageProfile,
  StageProfileLibrary,
  StageWidget,
  StageWidgetDataMap,
  StageWidgetType,
  WidgetDataResult
} from './stageProfiles/types'
export {
  STAGE_MULTI_PROFILE_CAPABILITY,
  STAGE_PROFILE_FORMAT_VERSION,
  STAGE_WIDGET_TYPES,
  defaultStageProfileLibrary,
  getActiveStageProfile,
  listBuiltinStageProfiles,
  normaliseStageProfileLibrary
} from './stageProfiles/index'

export type {
  NdiAudioSource,
  NdiColorRange,
  NdiOutputSettings,
  NdiRuntimeDiagnostics,
  NdiRuntimeStatus,
  NdiStatusPhase
} from './ndi'
export {
  DEFAULT_NDI_SOURCE_NAME,
  NDI_AUDIO_SAMPLE_RATE,
  NDI_INTEGRATION_CAPABILITY,
  defaultNdiOutputSettings,
  isNdiPlatformSupported,
  isNdiStartAllowed,
  normalizeNdiOutputSettings,
  resolveHonestNdiPhase
} from './ndi'

export type {
  AudioRouteMapping,
  AudioRoutingDeviceIdentity,
  AudioRoutingEnginePhase,
  AudioRoutingEngineStatus,
  AudioRoutingLibrary,
  AudioRoutingProfile,
  AudioSourceBusId
} from './audioRouting'
export {
  AUDIO_ROUTING_FORMAT_VERSION,
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  AUDIO_SOURCE_BUSES,
  defaultAudioRoutingLibrary,
  isAudioRoutingActivationAllowed,
  normaliseAudioRoutingLibrary
} from './audioRouting'

export type {
  CapabilityCatalogue,
  CapabilityDefinition,
  CapabilityExplanation,
  CapabilityKey,
  CapabilityScope,
  CapabilityUnavailableBehaviour,
  CapabilityValueKind,
  EntitlementContext,
  EntitlementDecision,
  EntitlementGrant,
  EntitlementOutcome,
  EntitlementReasonCode,
  ProductCapabilityMapping
} from './capabilities'
export {
  CAPABILITY_CATALOGUE_FORMAT_VERSION,
  CAPABILITY_DENIED_IPC_CODE,
  CORE_FREE_CAPABILITY_KEYS,
  FIXTURE_PRODUCT_MAPPINGS,
  CapabilityDeniedError,
  buildCapabilityCatalogue,
  buildCoreFreeDefinitions,
  buildProductionCapabilityDefinitions,
  evaluateCapability,
  explainCapabilityDecision,
  formatCapabilityLockMessage,
  isCapabilityAllowed,
  isCapabilityDecisionAllowed,
  isCoreFreeCapabilityKey,
  mergeCatalogueWithCoreBaseline,
  requireCapability,
  toIpcCapabilityError
} from './capabilities'

export type {
  EntitlementLifecycleState,
  EntitlementProductDisplay,
  EntitlementProviderErrorCode,
  EntitlementProviderKind,
  EntitlementProviderRequest,
  EntitlementSignatureMetadata,
  EntitlementSnapshotEnvelope,
  EntitlementSubjectContext,
  FixtureEntitlementScenario,
  PublicEntitlementSnapshot,
  PublicEntitlementStatus
} from './entitlements'
export {
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  FIXTURE_ENTITLEMENT_SCENARIOS,
  CoreEntitlementProvider,
  EntitlementProviderError,
  FixtureEntitlementProvider,
  HostedEntitlementProviderAdapter,
  assertPublicSnapshotSafe,
  buildCoreFreeGrants,
  buildDecisionsFromGrants,
  emptyEntitlementSubjectContext,
  entitlementContextKey,
  isFixtureEntitlementScenario,
  toPublicEntitlementSnapshot
} from './entitlements'

export type {
  ApplySplitRulesOptions,
  EffectiveSplitRules,
  FitOrDetectOverflowInput,
  FitOrDetectOverflowResult,
  FitGeneratedSlideContentInput,
  FitGeneratedSlideContentResult,
  GeneratedFitSlideBase,
  FakeTextMeasurerPolicy,
  TextMeasureBoxPx,
  TextMeasureResult,
  TextMeasurer,
  PaginateGeneratedContentInput,
  PaginateSlideBase,
  GeneratedPageIdentity
} from './textMeasurement'
export {
  applySplitRules,
  authorityPageCountFromSlides,
  computeMinResolvedScale,
  createFakeTextMeasurer,
  effectiveAutoFitFloor,
  effectiveSpanSizesPt,
  effectiveSplitRules,
  estimateFakeHeightPx,
  fitGeneratedSlideContent,
  fitGeneratedSlideGroup,
  fitOrDetectOverflow,
  hashGeneratedContent,
  hashStringFnv1a,
  isGeneratedPageStale,
  normalizeSplitRuleValue,
  paginateGeneratedContent
} from './textMeasurement'

export type {
  VersaiAPI,
  VersaiAppApi,
  VersaiAudioApi,
  VersaiAudienceApi,
  VersaiBibleApi,
  VersaiRetrievalApi,
  VersaiStructuredGenerationApi,
  VersaiDiagnosticsApi,
  VersaiDisplayApi,
  VersaiFsApi,
  VersaiMediaApi,
  VersaiProjectApi,
  VersaiServiceEventsApi,
  VersaiServiceTranscriptApi,
  VersaiSpeakerDiarizationApi,
  VersaiSpeakerIdentityApi,
  VersaiSpeakerReviewBundle,
  VersaiCreatePersonInput,
  VersaiUpdatePersonInput,
  VersaiCreateParticipantInput,
  VersaiAppendAssignmentInput,
  VersaiCorrectAssignmentInput,
  VersaiAcceptSuggestionInput,
  VersaiBulkAcceptSuggestionsInput,
  VersaiGrantConsentInput,
  VersaiDiarizationRunOutcome,
  VersaiLyricTrackingApi,
  VersaiSettingsApi,
  VersaiLocalControlApi,
  VersaiMidiControlApi,
  VersaiLightingControlApi,
  VersaiTimecodeCuesApi,
  VersaiSlidesApi,
  VersaiSongsApi,
  VersaiStageApi,
  VersaiStageRuntimeApi,
  VersaiNdiApi,
  VersaiEntitlementsApi,
  VersaiStreamApi,
  VersaiTranscriptionApi,
  VersaiWindowApi,
  VersaiWorkspacePopoutApi
} from './ipc/versaiApi'

export interface SlideUpdate {
  expectedUpdatedAtMs: number
  title?: string
  content: string
}

export interface SlideInfo {
  id: string
  title: string
  category?: string
  content: string | null
  isFavorite?: boolean
  createdAt: Date
  updatedAt: Date
}

export interface ScriptureBookInfo {
  bookNumber: number
  bookName: string
  bookAbbreviation: string
}

export interface ScriptureVerseInfo {
  id: string
  translationId: string
  bookNumber: number
  bookName: string
  bookAbbreviation: string
  chapter: number
  verse: number
  text: string
}

export interface ScriptureSearchHit extends ScriptureVerseInfo {
  secondarySnippet?: string
}

export interface ScriptureSelectionVerses {
  primary: ScriptureVerseInfo[]
  secondary?: ScriptureVerseInfo[]
}

/** Display row for a retrieval candidate hydrated against one translation. */
export interface HydratedCanonicalRef {
  canonicalVerseId: string
  spanEndVerseId: string
  bookNumber: number
  bookName: string
  bookAbbreviation: string
  chapter: number
  verseStart: number
  verseEnd: number
  /** Present when the span ends in a later chapter of the same book. */
  endChapter?: number
  text: string
  score: number
  sources: Array<'reference' | 'lexical' | 'semantic'>
}

export interface FavoriteScriptureInfo {
  id: string
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
  segments: VerseSegment[]
  createdAt: Date
}

export type ChunkGenerationStatus = 'pending' | 'in_progress' | 'complete'

export interface PivotChunkGenerationStatus {
  pivotId: string
  status: ChunkGenerationStatus
  lastBookNumber: number
  chunkCount: number
  canonicalTextCount: number
  processedBooks: number
  pendingBooks: number
  types: string[]
}

export interface ChunkGenerationProgressEvent extends PivotChunkGenerationStatus {
  processedBooksDelta: number
  complete: boolean
}

export type EmbeddingModelTier = 'fast' | 'balanced' | 'accurate'

export type ModelInstallPhase =
  | 'not_installed'
  | 'downloading'
  | 'verifying'
  | 'installed'
  | 'failed'
  | 'active'

export interface ModelInstallProgressEvent {
  modelId: string
  phase: ModelInstallPhase
  progress: number
  error?: string
  artifactKey?: string
}

/** Renderer-facing snapshot from ModelManager.list() (opaque manifest payload). */
export interface RetrievalModelSnapshot {
  /** Resident semantic index for the active encoder, supplied by getModelStatus. */
  activeSemanticCorpusId?: string | null
  /** True while startup auto-activation of the bundled retrieval model is in flight (VRS-474). */
  autoActivating?: boolean
  desiredTier: EmbeddingModelTier
  activeModelId: string | null
  models: Array<{
    phase: ModelInstallPhase
    modelInstalled: boolean
    artifactsInstalled: string[]
    indexReady: boolean
    isActive: boolean
    isDesired: boolean
    manifest: {
      id: string
      tier: EmbeddingModelTier
      displayName: string
      hfModelId: string
      embeddingDimension: number
    }
  }>
}

export interface MediaFolder {
  id: string
  name: string
  parentId: string | null
  mediaType: 'image' | 'video' | 'audio' | 'background'
  createdAt: Date
  updatedAt: Date
}

export interface MediaInfo {
  id: string
  title: string
  filePath: string
  mediaType: 'image' | 'video' | 'audio' | 'background'
  folderId: string | null
  // FFmpeg-extracted metadata (nullable — populated after import processing)
  thumbnailPath?: string | null
  duration?: number | null // seconds
  width?: number | null
  height?: number | null
  loop?: boolean | null
  preload?: 'auto' | 'metadata' | 'none' | null
  isFavorite?: boolean
  /** Serialized AudioTopology JSON (VRS-180). */
  audioTopologyJson?: string | null
  /** Content fingerprint for topology invalidation (VRS-180). */
  contentFingerprint?: string | null
  /** Last actionable audio probe error for operators (VRS-180). */
  audioProbeError?: string | null
  createdAt: Date
  updatedAt: Date
}

export type InferenceDevicePreference = 'auto' | 'cpu'

export function normalizeInferenceDevicePreference(raw: unknown): InferenceDevicePreference {
  return raw === 'cpu' ? 'cpu' : 'auto'
}
