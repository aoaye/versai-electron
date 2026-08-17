import type { DiagnosticStatus, LogArea, LogLevel } from './diagnostics'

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

export interface ProjectMetadata {
  id: string
  name: string
  path: string
  lastModified: number
}

export interface ScriptureRef {
  bookNumber: number
  bookName: string
  chapter: number
  verseStart?: number | null
  verseEnd?: number | null
  translationId: string
}

export interface ProjectItem {
  id: string
  title: string
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other'
  isActive?: boolean
  notes?: string
  filePath?: string
  mediaType?: 'image' | 'video' | 'audio' | 'background'
  loop?: boolean
  preload?: 'auto' | 'metadata' | 'none'
  scriptureRef?: ScriptureRef
}

// --- Slides ---

export interface SlideElement {
  type: 'text' | 'image'
  x: number // percentage
  y: number // percentage
  w: number // percentage
  h: number // percentage
  text?: string
  color?: string
  fontSize?: number // in pt
  fontFamily?: string
  align?: 'left' | 'center' | 'right' | 'justify'
  imagePath?: string
}

export interface ProjectSlide {
  id: string
  text: string
  /** Solid color for slide text (native decks). Defaults to white in renderers. */
  textColor?: string
  layout?: 'text-only' | 'image-only' | 'split-horizontal' | 'split-vertical' | 'lower-third'
  imagePath?: string
  backgroundType?: 'color' | 'image' | 'video' | 'none'
  backgroundColor?: string
  backgroundImage?: string
  transition?: 'cut' | 'fade'
  transitionDuration?: number
  duration?: number
  notes?: string
  elements?: SlideElement[]
}

export interface ProjectData {
  metadata: ProjectMetadata
  items: ProjectItem[]
  slidesData: Record<string, ProjectSlide[]>
}

/** Autosave history slots (newest → oldest). VRS-062 / consumed by VRS-063. */
export type AutosaveSlotName = 'current' | 'previous' | 'backup1' | 'backup2'

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error'

/** Minimal session state persisted with autosave for crash recovery (VRS-063). */
export interface AutosaveSession {
  activeId: string
  liveId: string
  activeSlideId: string
  liveSlideId: string
  selectedTab?: string
  panelStates?: PanelStates
}

export interface AutosaveSnapshot {
  version: 1
  savedAt: number
  project: ProjectMetadata | null
  items: ProjectItem[]
  slidesByItemId: Record<string, ProjectSlide[]>
  session: AutosaveSession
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

export interface PanelStates {
  leftCollapsed: boolean
  topCenterCollapsed: boolean
  bottomCollapsed: boolean
}

export type OutputMode = 'live' | 'blackout' | 'logo' | 'clear'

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
  blackout: string
  logo: string
  clear: string
  save: string
  search: string
}

export interface TemplateItemSpec {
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

export interface OutputProfile {
  id: 'audience' | 'stage' | 'stream'
  /**
   * When true, this output window should be open.
   * Audience defaults to true; stage/stream default false.
   * Go Live never opens windows — Outputs panel toggles and deferred
   * post-operator-ready idle restore do (VRS-067; not at settings hydrate).
   */
  enabled?: boolean
  displayId?: number
  layout: 'full' | 'lower-third'
  backgroundMode: 'transparent' | 'chroma' | 'black' | 'theme' | 'custom'
  customBackgroundColor?: string
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system'
  language: string
  autoUpdate: boolean
  panelStates?: PanelStates
  selectedTab?: string
  recentProjects?: ProjectMetadata[]
  startupBehavior?: 'dashboard' | 'last-project' | 'new-project'
  shortcuts?: KeyboardShortcuts
  defaultLocation?: string
  customTemplates?: ServiceTemplate[]
  defaultTransition?: 'cut' | 'fade' | 'dissolve'
  defaultTransitionDuration?: number
  performanceMode?: 'quality' | 'balanced' | 'low-power'
  bibleVersionDisplay?: 'id' | 'name'
  scriptureFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  scriptureLayout?: 'fullscreen' | 'lower-third'
  scriptureBackground?: 'theme' | 'black' | 'green' | 'custom'
  scriptureBackgroundCustomColor?: string
  scriptureVerseLayout?: 'per-verse' | 'continuous'
  /** Absolute path to church logo for logo output mode; empty/unset = VersAI fallback. */
  churchLogoPath?: string
  /** Default font for non-scripture presentation / slide text on outputs. */
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>
}

export interface AudiencePayload {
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
  scriptureBackground?: 'theme' | 'black' | 'green' | 'custom'
  scriptureBackgroundCustomColor?: string
  scriptureFont?: string
  scriptureLayout?: 'fullscreen' | 'lower-third'
  scriptureVerseLayout?: 'per-verse' | 'continuous'
  churchLogoPath?: string
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  profile: OutputProfile
  playback?: {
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
  isFavorite: boolean
  createdAt: Date
  updatedAt: Date
  tags: SongTagInfo[]
}

export interface StagePayload {
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  activeLiveSlide: ProjectSlide | undefined
  liveOutputText: string
  isLiveScripture: boolean
  isTimerActive: boolean
  countdownTimeLeft: number
  currentTime: Date
  churchLogoPath?: string
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  scriptureFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  scriptureLayout?: 'fullscreen' | 'lower-third'
  profile: OutputProfile
  playback?: {
    isPlaying: boolean
    currentTime: number
    duration: number
    isMuted: boolean
    isLooping: boolean
  }
}

export interface StreamPayload {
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
  scriptureFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  scriptureLayout?: 'fullscreen' | 'lower-third'
  profile: OutputProfile
  playback?: {
    isPlaying: boolean
    currentTime: number
    duration: number
    isMuted: boolean
    isLooping: boolean
  }
}

export interface VersaiAPI {
  stream: {
    openWindow: (displayId?: number, options?: { transparent?: boolean }) => Promise<void>
    closeWindow: () => Promise<void>
    onSyncPayload: (callback: (payload: StreamPayload) => void) => () => void
    sendSyncPayload: (payload: StreamPayload) => void
  }
  fs: {
    getPathForFile: (file: File) => string
    selectDirectory: () => Promise<IpcResponse<string>>
    selectFile: (filters?: { name: string; extensions: string[] }[]) => Promise<IpcResponse<string>>
    selectFiles: (
      filters?: { name: string; extensions: string[] }[]
    ) => Promise<IpcResponse<string[]>>
    selectSavePath: (options?: {
      title?: string
      defaultPath?: string
      filters?: { name: string; extensions: string[] }[]
    }) => Promise<IpcResponse<string>>
    readFile: (path: string) => Promise<IpcResponse<string>>
    writeFile: (path: string, content: string) => Promise<IpcResponse<void>>
    readFileBuffer: (path: string) => Promise<IpcResponse<Uint8Array>>
  }
  db: {
    query: (sql: string, params?: unknown[]) => Promise<IpcResponse<unknown[]>>
    execute: (sql: string, params?: unknown[]) => Promise<IpcResponse<void>>
  }
  display: {
    getScreens: () => Promise<IpcResponse<DisplayInfo[]>>
    getPrimaryScreen: () => Promise<IpcResponse<DisplayInfo>>
    onDisplaysChanged: (callback: (displays: DisplayInfo[]) => void) => () => void
  }
  settings: {
    get: () => Promise<IpcResponse<AppSettings>>
    update: (settings: Partial<AppSettings>) => Promise<IpcResponse<void>>
  }
  project: {
    create: (
      name: string,
      path: string,
      initialItems?: ProjectItem[],
      initialSlidesData?: Record<string, ProjectSlide[]>
    ) => Promise<IpcResponse<ProjectData>>
    open: (path: string) => Promise<IpcResponse<ProjectData>>
    save: (
      metadata: ProjectMetadata | null,
      items: ProjectItem[],
      slidesData: Record<string, ProjectSlide[]>
    ) => Promise<IpcResponse<ProjectMetadata>>
    autosave: (snapshot: AutosaveSnapshot) => Promise<IpcResponse<AutosaveWriteResult>>
    probeAutosave: () => Promise<IpcResponse<AutosaveProbeResult>>
    discardAutosave: () => Promise<IpcResponse<void>>
  }
  songs: {
    getAll: () => Promise<IpcResponse<SongWithTags[]>>
    getById: (id: string) => Promise<IpcResponse<SongWithTags | null>>
    search: (query: string, limit?: number) => Promise<IpcResponse<SongWithTags[]>>
    rebuildFts: () => Promise<IpcResponse<{ indexed: number }>>
    toggleFavorite: (id: string) => Promise<IpcResponse<void>>
    logRecentUsage: (id: string) => Promise<IpcResponse<void>>
    getRecent: (limit?: number) => Promise<IpcResponse<SongWithTags[]>>
    getMostUsed: (limit?: number) => Promise<IpcResponse<SongWithTags[]>>
    getSuggestedStarters: (limit?: number) => Promise<IpcResponse<string[]>>
    create: (
      songData: {
        id: string
        title: string
        artist?: string | null
        composer?: string | null
        lyrics?: string | null
        verseArrangement?: string | null
        isFavorite?: boolean
        createdAt: Date
        updatedAt: Date
      },
      tagNames: string[]
    ) => Promise<IpcResponse<void>>
    update: (
      id: string,
      songData: Partial<{
        title: string
        artist: string | null
        composer: string | null
        lyrics: string | null
        verseArrangement: string | null
        isFavorite: boolean
        updatedAt: Date
      }>,
      tagNames?: string[]
    ) => Promise<IpcResponse<void>>
    delete: (id: string) => Promise<IpcResponse<void>>
  }
  app: {
    signalReady: () => void
    onMenuAction: (callback: (action: string) => void) => () => void
    checkForUpdates: () => Promise<IpcResponse<UpdateStatus>>
    downloadUpdate: () => Promise<IpcResponse<void>>
    installUpdate: () => Promise<IpcResponse<void>>
    exportBackup: () => Promise<IpcResponse<void>>
    importBackup: () => Promise<IpcResponse<void>>
  }
  diagnostics: {
    log: (payload: {
      level: LogLevel
      area: LogArea
      message: string
      meta?: Record<string, unknown>
    }) => Promise<IpcResponse<void>>
    openLogs: () => Promise<IpcResponse<string>>
    export: () => Promise<IpcResponse<{ filePath: string }>>
    status: () => Promise<IpcResponse<DiagnosticStatus>>
    memory: () => Promise<
      IpcResponse<{
        rss: number
        heapTotal: number
        heapUsed: number
        external: number
        arrayBuffers: number
      }>
    >
  }
  window: {
    minimize: () => Promise<void>
    maximize: () => Promise<void>
    close: () => Promise<void>
    isMaximized: () => Promise<boolean>
    onStateChange: (callback: (isMaximized: boolean) => void) => () => void
  }
  audience: {
    sendSyncPayload: (payload: AudiencePayload) => void
    onSyncPayload: (callback: (payload: AudiencePayload) => void) => () => void
    openWindow: (displayId?: number, options?: { fullscreen?: boolean }) => Promise<void>
    closeWindow: () => Promise<void>
  }
  stage: {
    sendSyncPayload: (payload: StagePayload) => void
    onSyncPayload: (callback: (payload: StagePayload) => void) => () => void
    openWindow: (displayId?: number) => Promise<void>
    closeWindow: () => Promise<void>
  }
  bible: {
    install: (
      taskId: string
    ) => Promise<IpcResponse<{ taskId: string; translationId: string; name: string }>>
    getInstalled: () => Promise<
      IpcResponse<
        {
          id: string
          name: string
          language: string
          createdAt: Date
          updatedAt: Date
        }[]
      >
    >
    uninstall: (translationId: string) => Promise<IpcResponse<void>>
    getBooks: (translationId: string) => Promise<IpcResponse<ScriptureBookInfo[]>>
    getChaptersCount: (translationId: string, bookNumber: number) => Promise<IpcResponse<number>>
    getVersesCount: (
      translationId: string,
      bookNumber: number,
      chapter: number
    ) => Promise<IpcResponse<number>>
    getVersesByRange: (
      translationId: string,
      bookNumber: number,
      chapter: number,
      start?: number | null,
      end?: number | null
    ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
    search: (
      translationId: string,
      query: string,
      limit?: number
    ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
    getFavorites: () => Promise<IpcResponse<FavoriteScriptureInfo[]>>
    addFavorite: (
      bookNumber: number,
      bookName: string,
      chapter: number,
      verseStart: number,
      verseEnd: number
    ) => Promise<IpcResponse<FavoriteScriptureInfo>>
    deleteFavorite: (id: string) => Promise<IpcResponse<void>>
    onInstallProgress: (
      callback: (data: {
        taskId: string
        translationId: string
        name: string
        progress: number
        status: string
        error?: string
      }) => void
    ) => () => void
  }
  canonical: {
    getBackfillStatus: () => Promise<IpcResponse<TranslationBackfillStatus[]>>
    onBackfillProgress: (callback: (payload: CanonicalBackfillProgressEvent) => void) => () => void
  }
  slides: {
    getAll: () => Promise<IpcResponse<SlideInfo[]>>
    getById: (id: string) => Promise<IpcResponse<SlideInfo | null>>
    create: (slideData: SlideInfo) => Promise<IpcResponse<void>>
    update: (
      id: string,
      slideData: Partial<Omit<SlideInfo, 'id' | 'createdAt'>>
    ) => Promise<IpcResponse<void>>
    delete: (id: string) => Promise<IpcResponse<void>>
    clone: (id: string) => Promise<IpcResponse<SlideInfo>>
    toggleFavorite: (id: string) => Promise<IpcResponse<void>>
    logUsage: (id: string) => Promise<IpcResponse<void>>
    getRecentUsed: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
    getMostUsed: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
    getFavorites: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
    importPptx: (filePath?: string) => Promise<IpcResponse<SlideInfo>>
    /**
     * Import PowerPoint into the slides library.
     * When LibreOffice produced a PDF, `pendingPdfPath` is set and the renderer
     * must rasterize then call `completePptxFromPdfPages`.
     */
    importPowerPoint: () => Promise<
      IpcResponse<{
        deck?: SlideInfo
        title: string
        slides: ProjectSlide[]
        visualSource: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'
        pendingPdfPath?: string
      }>
    >
    /** Persist library deck after LibreOffice PDF was rasterized in the renderer. */
    completePptxFromPdfPages: (
      title: string,
      pages: { text: string; dataUrl: string }[],
      visualSource?: 'libreoffice'
    ) => Promise<IpcResponse<SlideInfo>>
    importOdp: () => Promise<IpcResponse<SlideInfo>>
    saveImportedPdf: (
      title: string,
      pages: { text: string; dataUrl: string }[]
    ) => Promise<IpcResponse<SlideInfo>>
    /** Parse presentation file into slides for temporary Agenda use (not library). */
    parseForAgenda: (filePath: string) => Promise<
      IpcResponse<{
        title: string
        slides: ProjectSlide[]
        importType: string
        visualSource?: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'
        pendingPdfPath?: string
      }>
    >
    materializePdfForAgenda: (
      title: string,
      pages: { text: string; dataUrl: string }[],
      options?: { importType?: string; visualSource?: string }
    ) => Promise<
      IpcResponse<{
        title: string
        slides: ProjectSlide[]
        importType: string
        visualSource?: string
      }>
    >
  }
  media: {
    getCategoryContents: (
      mediaType: 'image' | 'video' | 'audio' | 'background',
      folderId: string | null
    ) => Promise<IpcResponse<{ folders: MediaFolder[]; items: MediaInfo[] }>>
    createFolder: (
      name: string,
      mediaType: 'image' | 'video' | 'audio' | 'background',
      parentId: string | null
    ) => Promise<IpcResponse<MediaFolder>>
    deleteFolder: (id: string) => Promise<IpcResponse<void>>
    renameFolder: (id: string, name: string) => Promise<IpcResponse<void>>
    importFiles: (
      mediaType: 'image' | 'video' | 'audio' | 'background',
      folderId: string | null
    ) => Promise<IpcResponse<MediaInfo[]>>
    importFromPaths: (
      filePaths: string[],
      mediaType?: 'image' | 'video' | 'audio' | 'background',
      folderId?: string | null
    ) => Promise<IpcResponse<MediaInfo[]>>
    deleteItem: (id: string) => Promise<IpcResponse<void>>
    renameItem: (id: string, title: string) => Promise<IpcResponse<void>>
    getRecent: (limit: number) => Promise<IpcResponse<MediaInfo[]>>
    search: (query: string, limit?: number) => Promise<IpcResponse<MediaInfo[]>>
    toggleFavorite: (id: string) => Promise<IpcResponse<void>>
    logUsage: (id: string) => Promise<IpcResponse<void>>
    getRecentUsed: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
    getMostUsed: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
    getFavorites: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
    reprocessMetadata: (id: string) => Promise<IpcResponse<MediaInfo>>
    reprocessMissingThumbnails: () => Promise<IpcResponse<{ reprocessedCount: number }>>
    updateOptions: (
      id: string,
      loop: boolean,
      preload: 'auto' | 'metadata' | 'none'
    ) => Promise<IpcResponse<void>>
    checkMissing: () => Promise<IpcResponse<{ missingIds: string[] }>>
    relinkItem: (id: string, newPath: string) => Promise<IpcResponse<MediaInfo>>
    autoRelinkFolder: (folderPath?: string) => Promise<IpcResponse<{ relinkedCount: number }>>
    onImportProgress: (
      callback: (data: {
        current: number
        total: number
        fileName: string
        phase: string
        progress: number
      }) => void
    ) => () => void
  }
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

export interface FavoriteScriptureInfo {
  id: string
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
  createdAt: Date
}

export type CanonicalBackfillStatus = 'pending' | 'in_progress' | 'complete'

export interface TranslationBackfillStatus {
  translationId: string
  status: CanonicalBackfillStatus
  lastRowid: number
  mapped: number
  exceptions: number
  pending: number
}

export interface CanonicalBackfillProgressEvent extends TranslationBackfillStatus {
  processed: number
  complete: boolean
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
  createdAt: Date
  updatedAt: Date
}
