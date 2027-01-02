import {
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  type OperatorAppearance
} from '../../../shared/operatorAppearance'
import {
  DEFAULT_SPOKEN_LANGUAGE,
  isLiveTranscriptionBackendId,
  migrateLegacyAsrSettings,
  type LiveTranscriptionBackendId,
  type SystemPerformanceMode
} from '../../../shared/transcription'
import type { SpokenLanguage } from '../../../shared/transcription/languagePolicy'
import {
  normalizeScriptureFollowAlongMode,
  type ScriptureFollowAlongMode
} from '../../../shared/liveSuggestions/verseFollowAlong'
import { create } from 'zustand'
import {
  PanelStates,
  ProjectMetadata,
  AppSettings,
  KeyboardShortcuts,
  ScriptureArrangement,
  ServiceTemplate,
  OutputProfile,
  LeftPanelId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  PresentationMode,
  InferenceDevicePreference,
  normalizeInferenceDevicePreference
} from '../../../shared/types'
import { mergeWithDefaults } from '../../../shared/keyboardShortcuts'
import { normalizeScriptureViewerColumns } from '../../../shared/scriptureViewerColumns'
import { normalizeScriptureBrowseMode } from '../../../shared/scriptureBrowseMode'
import {
  DEFAULT_OUTPUT_ASPECT_RATIO,
  normalizeOutputAspectRatio
} from '../../../shared/outputAspectRatio'
import { DEFAULT_PANEL_STATES, normalizePanelStates } from '../../../shared/panelStates'
import {
  DEFAULT_LEFT_PANEL_COLLAPSED,
  DEFAULT_LEFT_PANEL_ORDER,
  normalizeLeftPanelCollapsed,
  normalizeLeftPanelOrder
} from '../../../shared/leftPanelStack'
import {
  defaultDisplayTemplateAssignments,
  migrateLegacyDisplaySettings,
  normaliseDisplayTemplateAssignments,
  normaliseDisplayTemplates
} from '../../../shared/displayTemplates'
import {
  defaultStageProfileLibrary,
  migrateStageProfiles,
  normaliseStageProfileLibrary,
  type StageProfileLibrary
} from '../../../shared/stageProfiles'
import {
  defaultStageRouteLibrary,
  migrateStageRoutes,
  normaliseStageRouteLibrary,
  type StageRouteLibrary
} from '../../../shared/stageRoutes'
import {
  defaultNdiOutputSettings,
  normalizeNdiOutputSettings,
  type NdiOutputSettings
} from '../../../shared/ndi'
import {
  defaultAudioRoutingLibrary,
  normaliseAudioRoutingLibrary,
  type AudioRoutingLibrary
} from '../../../shared/audioRouting'
import { syncLegacyStageOutput, primaryRouteFromLegacyOutput } from '../outputs/stageRouteSync'
import {
  readTranslationLabelFormat,
  resolveTranslationSelection,
  type TranslationLabelFormat
} from '../../../shared/translationSelection'
import {
  readLeftPanelOrderLegacy,
  clearLeftPanelOrderLegacy,
  readQuickAccessCollapsedLegacy,
  clearQuickAccessCollapsedLegacy,
  readTimerPresetsLegacy,
  clearTimerPresetsLegacy,
  type QuickAccessSection
} from '../storage/localPreferences'
import {
  createDefaultWorkspaceLayoutSnapshot,
  normalizeWorkspaceLayoutSnapshot,
  migrateLegacyWorkspaceLayout,
  workspaceLayoutSnapshotsEqual,
  resolveWorkspaceLayoutInput,
  type WorkspaceLayoutSnapshot
} from '../../../shared/workspaceLayoutSnapshot'
import {
  createBuiltinWorkflowLayoutSnapshot,
  createUserPresetId,
  EDITOR_FOCUS_PRESET_ID,
  findPresetNameConflict,
  normalizePresetName,
  normalizeWorkspaceUserPresets,
  WORKSPACE_USER_PRESET_MAX_COUNT,
  type WorkspaceUserPreset
} from '../../../shared/workspaceLayoutPresets'
import { diagLog } from '../diagnostics/log'

export interface SettingsState {
  operatorAppearance: OperatorAppearance
  theme: 'dark' | 'light' | 'system'
  language: string
  autoUpdate: boolean
  panelStates: PanelStates
  selectedTab: string
  recentProjects: ProjectMetadata[]
  startupBehavior: 'dashboard' | 'last-project' | 'new-project'
  shortcuts?: KeyboardShortcuts
  defaultLocation?: string
  customTemplates: ServiceTemplate[]
  defaultTransition: 'cut' | 'fade' | 'dissolve'
  defaultTransitionDuration: number
  performanceMode: SystemPerformanceMode
  spokenLanguage: SpokenLanguage
  presentationMode: PresentationMode
  translationLabelFormat: TranslationLabelFormat
  primaryTranslationId: string | null
  secondaryTranslationId: string | null
  searchCorpusMode: import('../../../shared/retrieval/searchCorpus').SearchCorpusMode
  searchTranslationIds: string[]
  scriptureVerseLayout: 'per-verse' | 'continuous'
  scriptureDualArrangement: ScriptureArrangement
  scriptureViewerColumns: 1 | 2
  scriptureBrowseMode: 'chapter' | 'continuous'
  churchLogoPath: string
  defaultPresentationFont: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  outputAspectRatio: string
  displayTemplates: DisplayTemplate[]
  displayTemplateAssignments: DisplayTemplateAssignments
  venues?: AppSettings['venues']
  stageProfiles: StageProfileLibrary
  stageRoutes: StageRouteLibrary
  ndi: NdiOutputSettings
  audioRouting: AudioRoutingLibrary
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>
  timerPresets: number[]
  leftPanelOrder: string[]
  leftPanelCollapsed: Partial<Record<LeftPanelId, boolean>>
  quickAccessCollapsed: Partial<Record<QuickAccessSection, boolean>>
  audioCaptureEnabled: boolean
  audioInputDeviceId: string
  audioProcessingEnabled: boolean
  audioChannelMode: import('../../../shared/audioCapture').InputChannelMode
  transcriptDisplayPolish: boolean
  customHotwords: string
  audioVadEnabled: boolean
  audioVadSensitivity: number
  liveTranscriptVisible: boolean
  liveTranscriptionBackend: LiveTranscriptionBackendId
  speakerDetectionEnabled: boolean
  recordingEnabledDefault: boolean
  recordingRetentionDays: number
  recordingMaxGb: number
  transcriptRetentionMode: import('../../../shared/serviceTranscript').TranscriptRetentionMode
  transcriptRetentionDays: number
  transcriptRetentionMaxMb: number
  reviewMarkers?: Record<string, string[]>
  reviewMarkerNotes?: Record<string, Record<string, string>>
  reviewVocabulary?: string[]
  scriptureSnoozeSeconds: number
  automationLevel: AppSettings['automationLevel']
  liveSuggestionDiagnosticsEnabled: boolean
  autoAddLiveSuggestionsToAgenda: boolean
  scriptureFollowAlongMode: ScriptureFollowAlongMode
  voiceNavigationCuesEnabled: boolean
  lyricTrackingEnabled: boolean
  inferenceDevicePreference: InferenceDevicePreference
  lyricTrackingDiagnosticsEnabled: boolean
  ltcEnabled: boolean
  ltcAudioDeviceId: string
  ltcChannelIndex: number
  ltcExpectedFrameRate: NonNullable<AppSettings['ltcExpectedFrameRate']>
  mtcEnabled: boolean
  mtcMidiPortId: string
  mtcExpectedFrameRate: NonNullable<AppSettings['mtcExpectedFrameRate']>
  timeCodeUserOffsetUs: number
  timeCodeFreewheelMs: number
  timeCodeDiagnosticsEnabled: boolean
  advancedMode: boolean
  promptBeforeAutoStartService: boolean
  workspaceLayout: WorkspaceLayoutSnapshot | null
  workspaceUserPresets: WorkspaceUserPreset[]
  workspaceLayoutLocked: boolean
  activeWorkflowPresetId: string | null
  /** True after the first successful `loadSettings` attempt finishes (VRS-193). */
  settingsHydrated: boolean

  setTheme: (theme: 'dark' | 'light' | 'system') => void
  setLanguage: (language: string) => void
  setAutoUpdate: (autoUpdate: boolean) => void
  loadSettings: () => Promise<void>
  updateSettings: (settings: Partial<AppSettings>) => Promise<void>
  updateWorkspaceLayout: (snapshot: WorkspaceLayoutSnapshot) => Promise<void>
  resetWorkspaceLayout: () => Promise<void>
  setActiveWorkflowPresetId: (id: string | null) => Promise<void>
  saveWorkspaceUserPreset: (
    name: string,
    snapshot: WorkspaceLayoutSnapshot
  ) => Promise<{ ok: true; preset: WorkspaceUserPreset } | { ok: false; error: string }>
  renameWorkspaceUserPreset: (
    id: string,
    name: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  replaceWorkspaceUserPreset: (id: string, snapshot: WorkspaceLayoutSnapshot) => Promise<void>
  deleteWorkspaceUserPreset: (id: string) => Promise<void>
  addRecentProject: (project: ProjectMetadata) => Promise<void>
  clearRecentProjects: () => Promise<void>
  addTimerPreset: (seconds: number) => Promise<void>
  removeTimerPreset: (seconds: number) => Promise<void>
  setQuickAccessCollapsed: (section: QuickAccessSection, collapsed: boolean) => Promise<void>
  reconcileTranslations: (installedIds: readonly string[]) => Promise<void>
  setPrimaryTranslation: (id: string, installedIds: readonly string[]) => Promise<void>
  setSecondaryTranslation: (id: string | null, installedIds: readonly string[]) => Promise<void>
  swapTranslations: (installedIds: readonly string[]) => Promise<void>
}

function normalizeOutputs(
  loaded: AppSettings['outputs'] | undefined,
  fallback: Record<'audience' | 'stage' | 'stream', OutputProfile>
): Record<'audience' | 'stage' | 'stream', OutputProfile> {
  const merge = (id: 'audience' | 'stage' | 'stream', profile?: OutputProfile): OutputProfile => {
    const raw = profile as (OutputProfile & { layout?: unknown; margins?: unknown }) | undefined
    const cleaned = raw ? { ...raw } : undefined
    if (cleaned) {
      delete (cleaned as { layout?: unknown }).layout
      delete (cleaned as { margins?: unknown }).margins
    }
    return {
      ...fallback[id],
      ...cleaned,
      id,
      translationDisplay:
        cleaned?.translationDisplay ?? fallback[id].translationDisplay ?? 'primary',
      // Audience defaults on for VideoSAM-like first-run; stage/stream stay opt-in
      enabled: cleaned?.enabled ?? id === 'audience'
    }
  }

  return {
    audience: merge('audience', loaded?.audience),
    stage: merge('stage', loaded?.stage),
    stream: merge('stream', loaded?.stream)
  }
}

const DEFAULT_OUTPUTS: Record<'audience' | 'stage' | 'stream', OutputProfile> = {
  audience: {
    id: 'audience',
    enabled: true,
    backgroundMode: 'theme',
    translationDisplay: 'primary'
  },
  stage: {
    id: 'stage',
    enabled: false,
    backgroundMode: 'black',
    translationDisplay: 'primary'
  },
  stream: {
    id: 'stream',
    enabled: false,
    backgroundMode: 'black',
    translationDisplay: 'primary'
  }
}

let voicePreferenceRequest = 0
export const useSettingsStore = create<SettingsState>((set, get) => ({
  theme: 'system',
  operatorAppearance: DEFAULT_APPEARANCE,
  language: 'en',
  autoUpdate: false,
  panelStates: DEFAULT_PANEL_STATES,
  selectedTab: 'buttons',
  recentProjects: [],
  startupBehavior: 'dashboard',
  defaultLocation: '',
  customTemplates: [],
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  performanceMode: 'basic',
  spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
  presentationMode: 'preview-live',
  translationLabelFormat: 'id',
  primaryTranslationId: null,
  secondaryTranslationId: null,
  searchCorpusMode: 'automatic',
  searchTranslationIds: [],
  scriptureVerseLayout: 'per-verse',
  scriptureDualArrangement: 'stacked',
  scriptureViewerColumns: 1,
  scriptureBrowseMode: 'chapter',
  churchLogoPath: '',
  defaultPresentationFont: 'sans',
  outputAspectRatio: DEFAULT_OUTPUT_ASPECT_RATIO,
  displayTemplates: normaliseDisplayTemplates(undefined),
  displayTemplateAssignments: defaultDisplayTemplateAssignments(),
  stageProfiles: defaultStageProfileLibrary(),
  stageRoutes: defaultStageRouteLibrary(defaultStageProfileLibrary().activeProfileId),
  ndi: defaultNdiOutputSettings(),
  audioRouting: defaultAudioRoutingLibrary(),
  outputs: { ...DEFAULT_OUTPUTS },
  timerPresets: [300, 600],
  leftPanelOrder: [...DEFAULT_LEFT_PANEL_ORDER],
  leftPanelCollapsed: { ...DEFAULT_LEFT_PANEL_COLLAPSED },
  quickAccessCollapsed: { songs: true, slides: true, media: true },
  audioCaptureEnabled: false,
  audioInputDeviceId: '',
  audioProcessingEnabled: true,
  audioChannelMode: 'mono-mix',
  transcriptDisplayPolish: false,
  customHotwords: '',
  audioVadEnabled: true,
  audioVadSensitivity: 0.35,
  liveTranscriptVisible: true,
  liveTranscriptionBackend: 'zipformer-en',
  speakerDetectionEnabled: false,
  recordingEnabledDefault: false,
  recordingRetentionDays: 30,
  recordingMaxGb: 10,
  transcriptRetentionMode: 'OFF',
  transcriptRetentionDays: 30,
  transcriptRetentionMaxMb: 100,
  scriptureSnoozeSeconds: 15,
  automationLevel: 'suggestions_only',
  liveSuggestionDiagnosticsEnabled: false,
  autoAddLiveSuggestionsToAgenda: false,
  scriptureFollowAlongMode: 'off',
  // Main owns the new-profile default. Never assume a saved preference before boot.
  voiceNavigationCuesEnabled: false,
  lyricTrackingEnabled: true,
  inferenceDevicePreference: 'auto',
  lyricTrackingDiagnosticsEnabled: false,
  ltcEnabled: false,
  ltcAudioDeviceId: '',
  ltcChannelIndex: 0,
  ltcExpectedFrameRate: 'auto',
  mtcEnabled: false,
  mtcMidiPortId: '',
  mtcExpectedFrameRate: 'auto',
  timeCodeUserOffsetUs: 0,
  timeCodeFreewheelMs: 2000,
  timeCodeDiagnosticsEnabled: false,
  advancedMode: false,
  promptBeforeAutoStartService: true,
  workspaceLayout: null,
  workspaceUserPresets: [],
  workspaceLayoutLocked: false,
  activeWorkflowPresetId: null,
  settingsHydrated: false,
  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
  setAutoUpdate: (autoUpdate) => set({ autoUpdate }),

  loadSettings: async () => {
    const voiceRequest = ++voicePreferenceRequest
    set({ voiceNavigationCuesEnabled: false })
    const res = await window.api.settings.get()
    if (res.success && res.data) {
      let timerPresets = res.data.timerPresets
      let leftPanelOrder = res.data.leftPanelOrder
      let quickAccessCollapsed = res.data.quickAccessCollapsed
      const legacyPatch: Partial<AppSettings> = {}

      if (!timerPresets?.length) {
        const legacy = readTimerPresetsLegacy()
        if (legacy?.length) {
          timerPresets = legacy
          legacyPatch.timerPresets = legacy
          clearTimerPresetsLegacy()
        }
      }

      if (!leftPanelOrder?.length) {
        const legacy = readLeftPanelOrderLegacy()
        if (
          legacy?.length &&
          legacy.includes('service-flow') &&
          legacy.includes('library-browser')
        ) {
          leftPanelOrder = legacy
          clearLeftPanelOrderLegacy()
        }
      }

      const normalizedOrder = normalizeLeftPanelOrder(leftPanelOrder)
      if (JSON.stringify(normalizedOrder) !== JSON.stringify(leftPanelOrder ?? [])) {
        legacyPatch.leftPanelOrder = normalizedOrder
      }
      leftPanelOrder = normalizedOrder

      const qaPatch: Partial<Record<QuickAccessSection, boolean>> = {
        ...(quickAccessCollapsed ?? {})
      }
      let qaMigratedFromLegacy = false
      for (const section of ['songs', 'slides', 'media'] as const) {
        if (qaPatch[section] === undefined) {
          const legacy = readQuickAccessCollapsedLegacy(section)
          if (legacy !== null) {
            qaPatch[section] = legacy
            clearQuickAccessCollapsedLegacy(section)
            qaMigratedFromLegacy = true
          }
        }
      }
      if (qaMigratedFromLegacy) {
        quickAccessCollapsed = qaPatch
        legacyPatch.quickAccessCollapsed = qaPatch
      }

      // VRS-118: migrate scriptureLayout / OutputProfile.layout / raw margins → display templates.
      // migrateLegacyDisplaySettings is the only production reader of those legacy identifiers.
      const rawData = res.data as AppSettings & {
        scriptureLayout?: unknown
        scriptureFont?: unknown
        scriptureBackground?: unknown
        scriptureBackgroundCustomColor?: unknown
      }
      const migrated = migrateLegacyDisplaySettings({
        scriptureLayout: rawData.scriptureLayout,
        scriptureFont: rawData.scriptureFont,
        scriptureBackground: rawData.scriptureBackground,
        scriptureBackgroundCustomColor: rawData.scriptureBackgroundCustomColor,
        displayTemplates: rawData.displayTemplates,
        displayTemplateAssignments: rawData.displayTemplateAssignments,
        outputs: rawData.outputs
      })

      const persistPatch = migrated.persistPatch as Partial<AppSettings> &
        Record<string, unknown> & { clearKeys?: string[] }
      legacyPatch.displayTemplates = persistPatch.displayTemplates as DisplayTemplate[]
      legacyPatch.displayTemplateAssignments =
        persistPatch.displayTemplateAssignments as DisplayTemplateAssignments
      // Clear consumed legacy keys via clearKeys — IPC structured-clone drops undefined.
      if (persistPatch.clearKeys?.length) {
        ;(legacyPatch as Record<string, unknown>).clearKeys = persistPatch.clearKeys
      }
      if (migrated.didMigrate && persistPatch.outputs) {
        const currentOutputs = normalizeOutputs(rawData.outputs, get().outputs || DEFAULT_OUTPUTS)
        legacyPatch.outputs = {
          audience: {
            ...currentOutputs.audience,
            ...(persistPatch.outputs.audience as Partial<OutputProfile>)
          },
          stage: {
            ...currentOutputs.stage,
            ...(persistPatch.outputs.stage as Partial<OutputProfile>)
          },
          stream: {
            ...currentOutputs.stream,
            ...(persistPatch.outputs.stream as Partial<OutputProfile>)
          }
        }
      }

      // VRS-176: ensure Stage profile library exists (default matches Stage Confidence chrome).
      const stageMigrated = migrateStageProfiles(rawData.stageProfiles)
      const stageProfiles = normaliseStageProfileLibrary(stageMigrated.library)
      if (stageMigrated.didMigrate || !rawData.stageProfiles) {
        legacyPatch.stageProfiles = stageProfiles
      }

      const routesMigrated = migrateStageRoutes({
        stageRoutes: rawData.stageRoutes,
        outputsStage: rawData.outputs?.stage,
        activeProfileId: stageProfiles.activeProfileId
      })
      const stageRoutes = normaliseStageRouteLibrary(
        routesMigrated.library,
        stageProfiles.activeProfileId
      )
      if (routesMigrated.didMigrate || !rawData.stageRoutes) {
        legacyPatch.stageRoutes = stageRoutes
      }

      const ndi = normalizeNdiOutputSettings(rawData.ndi)
      if (!rawData.ndi) {
        legacyPatch.ndi = ndi
      }

      const audioRouting = normaliseAudioRoutingLibrary(rawData.audioRouting)
      if (!rawData.audioRouting) {
        legacyPatch.audioRouting = audioRouting
      }

      // VRS-193: prefer persisted Dockview snapshot; migrate only when absent.
      // Present-but-invalid (future/corrupt) → default + diagnostic, never legacy re-migrate.
      const layoutResolved = resolveWorkspaceLayoutInput(res.data.workspaceLayout)
      let workspaceLayout: WorkspaceLayoutSnapshot
      if (layoutResolved.kind === 'valid') {
        workspaceLayout = layoutResolved.snapshot
      } else if (layoutResolved.kind === 'invalid') {
        diagLog.warn('settings', 'Workspace layout invalid; restoring default', {
          reason: layoutResolved.reason
        })
        workspaceLayout = createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true })
        legacyPatch.workspaceLayout = workspaceLayout
      } else {
        workspaceLayout = migrateLegacyWorkspaceLayout({
          panelStates: res.data.panelStates,
          leftPanelOrder: leftPanelOrder,
          leftPanelCollapsed: res.data.leftPanelCollapsed,
          liveTranscriptVisible: res.data.liveTranscriptVisible !== false
        })
        legacyPatch.workspaceLayout = workspaceLayout
      }

      if (
        workspaceLayout.dockview &&
        typeof workspaceLayout.dockview === 'object' &&
        '__versaiPendingDefault' in workspaceLayout.dockview
      ) {
        const preset = window.innerWidth < 1280 ? 'compact' : 'default-live'
        workspaceLayout = createBuiltinWorkflowLayoutSnapshot(preset)
        legacyPatch.workspaceLayout = workspaceLayout
        legacyPatch.activeWorkflowPresetId = preset
      }
      const normalizedOutputs = normalizeOutputs(
        (legacyPatch.outputs as AppSettings['outputs']) ?? rawData.outputs,
        get().outputs || DEFAULT_OUTPUTS
      )
      const outputsWithStage = syncLegacyStageOutput(stageRoutes, normalizedOutputs)
      if (
        JSON.stringify(outputsWithStage.stage) !== JSON.stringify(normalizedOutputs.stage) &&
        !legacyPatch.outputs
      ) {
        legacyPatch.outputs = outputsWithStage
      }

      if (Object.keys(legacyPatch).length > 0) {
        await window.api.settings.update(legacyPatch as Partial<AppSettings>)
      }

      const asrMigrated = migrateLegacyAsrSettings(res.data)
      set({
        theme: res.data.theme,
        operatorAppearance: normalizeAppearance(res.data.operatorAppearance),
        language: res.data.language,
        autoUpdate: res.data.autoUpdate,
        panelStates: normalizePanelStates(res.data.panelStates),
        selectedTab: res.data.selectedTab || 'buttons',
        recentProjects: res.data.recentProjects || [],
        startupBehavior: res.data.startupBehavior || 'dashboard',
        defaultLocation: res.data.defaultLocation || '',
        customTemplates: res.data.customTemplates || [],
        defaultTransition: res.data.defaultTransition || 'fade',
        defaultTransitionDuration:
          res.data.defaultTransitionDuration !== undefined
            ? res.data.defaultTransitionDuration
            : 300,
        performanceMode: asrMigrated.performanceMode,
        spokenLanguage: asrMigrated.spokenLanguage,
        presentationMode:
          res.data.presentationMode === 'direct-live' ? 'direct-live' : 'preview-live',
        translationLabelFormat: readTranslationLabelFormat(res.data),
        primaryTranslationId: res.data.primaryTranslationId ?? null,
        secondaryTranslationId: res.data.secondaryTranslationId ?? null,
        searchCorpusMode:
          res.data.searchCorpusMode === 'current' || res.data.searchCorpusMode === 'selected'
            ? res.data.searchCorpusMode
            : 'automatic',
        searchTranslationIds: Array.isArray(res.data.searchTranslationIds)
          ? res.data.searchTranslationIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            )
          : [],
        scriptureVerseLayout: res.data.scriptureVerseLayout || 'per-verse',
        scriptureDualArrangement: res.data.scriptureDualArrangement || 'stacked',
        scriptureViewerColumns: normalizeScriptureViewerColumns(res.data.scriptureViewerColumns),
        scriptureBrowseMode: normalizeScriptureBrowseMode(res.data.scriptureBrowseMode),
        churchLogoPath: res.data.churchLogoPath || '',
        defaultPresentationFont: res.data.defaultPresentationFont || 'sans',
        outputAspectRatio: normalizeOutputAspectRatio(res.data.outputAspectRatio),
        displayTemplates: migrated.displayTemplates,
        displayTemplateAssignments: migrated.displayTemplateAssignments,
        stageProfiles,
        stageRoutes,
        timerPresets: timerPresets?.length ? timerPresets : [300, 600],
        leftPanelOrder: normalizeLeftPanelOrder(leftPanelOrder),
        leftPanelCollapsed: normalizeLeftPanelCollapsed(res.data.leftPanelCollapsed),
        quickAccessCollapsed: {
          songs: quickAccessCollapsed?.songs ?? true,
          slides: quickAccessCollapsed?.slides ?? true,
          media: quickAccessCollapsed?.media ?? true
        },
        audioCaptureEnabled: res.data.audioCaptureEnabled ?? false,
        audioInputDeviceId: res.data.audioInputDeviceId ?? '',
        audioProcessingEnabled: res.data.audioProcessingEnabled !== false,
        audioChannelMode:
          res.data.audioChannelMode === 'left-only' || res.data.audioChannelMode === 'right-only'
            ? res.data.audioChannelMode
            : 'mono-mix',
        transcriptDisplayPolish: res.data.transcriptDisplayPolish === true,
        customHotwords: typeof res.data.customHotwords === 'string' ? res.data.customHotwords : '',
        audioVadEnabled: res.data.audioVadEnabled !== false,
        audioVadSensitivity:
          typeof res.data.audioVadSensitivity === 'number'
            ? Math.max(0, Math.min(1, res.data.audioVadSensitivity))
            : 0.35,
        liveTranscriptVisible: res.data.liveTranscriptVisible !== false,
        liveTranscriptionBackend: isLiveTranscriptionBackendId(res.data.liveTranscriptionBackend)
          ? res.data.liveTranscriptionBackend
          : 'zipformer-en',
        speakerDetectionEnabled: res.data.speakerDetectionEnabled === true,
        recordingEnabledDefault: res.data.recordingEnabledDefault === true,
        recordingRetentionDays:
          typeof res.data.recordingRetentionDays === 'number'
            ? Math.max(0, res.data.recordingRetentionDays)
            : 30,
        recordingMaxGb:
          typeof res.data.recordingMaxGb === 'number' ? Math.max(0, res.data.recordingMaxGb) : 10,
        transcriptRetentionMode:
          res.data.transcriptRetentionMode === 'SESSION_ONLY' ||
          res.data.transcriptRetentionMode === 'SAVE_LOCAL'
            ? res.data.transcriptRetentionMode
            : 'OFF',
        transcriptRetentionDays:
          typeof res.data.transcriptRetentionDays === 'number'
            ? Math.max(0, res.data.transcriptRetentionDays)
            : 30,
        transcriptRetentionMaxMb:
          typeof res.data.transcriptRetentionMaxMb === 'number'
            ? Math.max(0, res.data.transcriptRetentionMaxMb)
            : 100,
        reviewMarkers: res.data.reviewMarkers,
        reviewVocabulary: res.data.reviewVocabulary,
        scriptureSnoozeSeconds: res.data.scriptureSnoozeSeconds ?? 15,
        automationLevel: res.data.automationLevel ?? 'suggestions_only',
        liveSuggestionDiagnosticsEnabled: res.data.liveSuggestionDiagnosticsEnabled === true,
        autoAddLiveSuggestionsToAgenda: res.data.autoAddLiveSuggestionsToAgenda === true,
        scriptureFollowAlongMode: normalizeScriptureFollowAlongMode(
          res.data.scriptureFollowAlongMode
        ),
        ...(voiceRequest === voicePreferenceRequest
          ? { voiceNavigationCuesEnabled: res.data.voiceNavigationCuesEnabled !== false }
          : {}),
        lyricTrackingEnabled: res.data.lyricTrackingEnabled !== false,
        inferenceDevicePreference: normalizeInferenceDevicePreference(
          res.data.inferenceDevicePreference
        ),
        lyricTrackingDiagnosticsEnabled: res.data.lyricTrackingDiagnosticsEnabled === true,
        ltcEnabled: res.data.ltcEnabled === true,
        ltcAudioDeviceId: res.data.ltcAudioDeviceId ?? '',
        ltcChannelIndex:
          typeof res.data.ltcChannelIndex === 'number' && res.data.ltcChannelIndex >= 0
            ? Math.floor(res.data.ltcChannelIndex)
            : 0,
        ltcExpectedFrameRate: res.data.ltcExpectedFrameRate ?? 'auto',
        mtcEnabled: res.data.mtcEnabled === true,
        mtcMidiPortId: res.data.mtcMidiPortId ?? '',
        mtcExpectedFrameRate: res.data.mtcExpectedFrameRate ?? 'auto',
        timeCodeUserOffsetUs:
          typeof res.data.timeCodeUserOffsetUs === 'number'
            ? Math.trunc(res.data.timeCodeUserOffsetUs)
            : 0,
        timeCodeFreewheelMs:
          typeof res.data.timeCodeFreewheelMs === 'number' && res.data.timeCodeFreewheelMs >= 0
            ? Math.max(0, Math.floor(res.data.timeCodeFreewheelMs))
            : 2000,
        timeCodeDiagnosticsEnabled: res.data.timeCodeDiagnosticsEnabled === true,
        advancedMode: res.data.advancedMode === true,
        promptBeforeAutoStartService: res.data.promptBeforeAutoStartService !== false,
        venues: Array.isArray(rawData.venues) ? rawData.venues : [],
        outputs: outputsWithStage,
        ndi,
        audioRouting,
        workspaceLayout,
        workspaceUserPresets: normalizeWorkspaceUserPresets(res.data.workspaceUserPresets),
        workspaceLayoutLocked: res.data.workspaceLayoutLocked === true,
        activeWorkflowPresetId:
          legacyPatch.activeWorkflowPresetId ??
          (typeof res.data.activeWorkflowPresetId === 'string'
            ? res.data.activeWorkflowPresetId === EDITOR_FOCUS_PRESET_ID
              ? null
              : res.data.activeWorkflowPresetId
            : res.data.activeWorkflowPresetId === null
              ? null
              : null),
        shortcuts: mergeWithDefaults(res.data.shortcuts),
        settingsHydrated: true
      })
      void window.api.ndi?.applySettings(ndi)
    } else {
      set({ settingsHydrated: true })
    }
  },

  updateSettings: async (settings) => {
    // Never arm spoken Live actions before persistence or re-arm them after
    // an operator's stop, even if a pending enable finishes afterwards.
    if (settings.voiceNavigationCuesEnabled !== undefined) {
      const { voiceNavigationCuesEnabled, ...rest } = settings
      const request = ++voicePreferenceRequest
      if (!voiceNavigationCuesEnabled) set({ voiceNavigationCuesEnabled: false })
      const saved = await window.api.settings.update({ voiceNavigationCuesEnabled })
      if (!saved?.success) throw Error('Could not save live assistance settings')
      if (request === voicePreferenceRequest) set({ voiceNavigationCuesEnabled })
      if (!Object.keys(rest).length) return
      settings = rest
    }
    // Only reflect speaker detection consent after main confirms persistence.
    if (settings.speakerDetectionEnabled !== undefined) {
      const { speakerDetectionEnabled, ...otherSettings } = settings
      const result = await window.api.settings.update({ speakerDetectionEnabled })
      if (!result?.success) throw new Error('Could not save speaker detection settings')
      set({ speakerDetectionEnabled })
      if (!Object.keys(otherSettings).length) return
      settings = otherSettings
    }
    if (settings.shortcuts) {
      const merged = mergeWithDefaults({ ...get().shortcuts, ...settings.shortcuts })
      set({ ...settings, shortcuts: merged } as Partial<SettingsState>)
      await window.api.settings.update({ ...settings, shortcuts: merged })
      return
    }
    const next: Partial<SettingsState> = { ...settings }
    if (settings.outputAspectRatio !== undefined) {
      const normalizedRatio = normalizeOutputAspectRatio(settings.outputAspectRatio)
      next.outputAspectRatio = normalizedRatio
      settings = { ...settings, outputAspectRatio: normalizedRatio }
    }
    if (settings.displayTemplates) {
      next.displayTemplates = normaliseDisplayTemplates(settings.displayTemplates)
    }
    if (settings.displayTemplateAssignments) {
      next.displayTemplateAssignments = normaliseDisplayTemplateAssignments(
        settings.displayTemplateAssignments
      )
    }
    if (settings.stageRoutes) {
      next.stageRoutes = normaliseStageRouteLibrary(
        settings.stageRoutes,
        (settings.stageProfiles ?? get().stageProfiles).activeProfileId
      )
      if (next.outputs || get().outputs) {
        next.outputs = syncLegacyStageOutput(
          next.stageRoutes,
          (next.outputs as NonNullable<AppSettings['outputs']>) ?? get().outputs ?? DEFAULT_OUTPUTS
        )
        settings = { ...settings, outputs: next.outputs }
      }
    } else if (settings.outputs) {
      const activeProfileId = (settings.stageProfiles ?? get().stageProfiles).activeProfileId
      next.stageRoutes = primaryRouteFromLegacyOutput(get().stageRoutes, settings.outputs.stage)
      next.stageRoutes = normaliseStageRouteLibrary(next.stageRoutes, activeProfileId)
      settings = { ...settings, stageRoutes: next.stageRoutes }
    }
    if (settings.stageProfiles) {
      next.stageProfiles = normaliseStageProfileLibrary(settings.stageProfiles)
    }
    if (settings.ndi) {
      next.ndi = normalizeNdiOutputSettings({ ...get().ndi, ...settings.ndi })
      settings = { ...settings, ndi: next.ndi }
    }
    if (settings.audioRouting) {
      next.audioRouting = normaliseAudioRoutingLibrary(settings.audioRouting)
      settings = { ...settings, audioRouting: next.audioRouting }
    }
    if (settings.workspaceLayout !== undefined) {
      const normalized = normalizeWorkspaceLayoutSnapshot(settings.workspaceLayout)
      if (normalized) {
        const current = get().workspaceLayout
        if (current && normalized.updatedAt < current.updatedAt) {
          delete next.workspaceLayout
          const { workspaceLayout: _drop, ...rest } = settings
          settings = rest
          void _drop
        } else {
          next.workspaceLayout = normalized
          settings = { ...settings, workspaceLayout: normalized }
        }
      } else {
        delete next.workspaceLayout
        const { workspaceLayout: _drop, ...rest } = settings
        settings = rest
        void _drop
      }
    }
    const previous = get()
    const liveKeys = (
      ['customHotwords', 'lyricTrackingEnabled', 'automationLevel'] as const
    ).filter((key) => Object.hasOwn(settings, key))
    const previousVenues = previous.venues
    set(next)
    try {
      const result = await window.api.settings.update(settings)
      if (liveKeys.length && !result?.success)
        throw Error('Could not save live assistance settings')
      if ((settings.venues || settings.outputs) && result?.success === false)
        throw new Error('Could not save display settings')
      if (settings.audioCaptureEnabled !== undefined && result?.success === false) {
        throw new Error(result.error?.message ?? 'Could not save microphone settings')
      }
    } catch (error) {
      for (const key of liveKeys) {
        if (get()[key] === settings[key]) set({ [key]: previous[key] })
      }
      if (settings.venues && get().venues === settings.venues) set({ venues: previousVenues })
      // A failed start must not leave the microphone running. Never restart a
      // microphone the operator stopped just because persistence failed.
      if (settings.audioCaptureEnabled !== undefined) set({ audioCaptureEnabled: false })
      throw error
    }
    if (next.ndi) {
      void window.api.ndi?.applySettings(next.ndi)
    }
  },

  updateWorkspaceLayout: async (snapshot) => {
    const snap = normalizeWorkspaceLayoutSnapshot(snapshot)
    if (!snap) return
    const current = get().workspaceLayout
    // Ignore stale in-flight persists so reset/restore wins.
    if (current && snap.updatedAt < current.updatedAt) return
    if (workspaceLayoutSnapshotsEqual(current, snap)) return
    set({ workspaceLayout: snap })
    await window.api.settings.update({ workspaceLayout: snap })
  },

  resetWorkspaceLayout: async () => {
    const snap = createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true })
    set({ workspaceLayout: snap, activeWorkflowPresetId: 'default-live' })
    await window.api.settings.update({
      workspaceLayout: snap,
      activeWorkflowPresetId: 'default-live'
    })
  },

  setActiveWorkflowPresetId: async (id) => {
    set({ activeWorkflowPresetId: id })
    await window.api.settings.update({ activeWorkflowPresetId: id })
  },

  saveWorkspaceUserPreset: async (name, snapshot) => {
    const normalizedName = normalizePresetName(name)
    if (!normalizedName) {
      return { ok: false as const, error: 'Enter a valid preset name.' }
    }
    const snap = normalizeWorkspaceLayoutSnapshot(snapshot)
    if (!snap) {
      return { ok: false as const, error: 'Current layout could not be saved.' }
    }
    const current = get().workspaceUserPresets
    if (current.length >= WORKSPACE_USER_PRESET_MAX_COUNT) {
      return {
        ok: false as const,
        error: `Maximum of ${WORKSPACE_USER_PRESET_MAX_COUNT} custom presets reached.`
      }
    }
    if (findPresetNameConflict(normalizedName, current)) {
      return { ok: false as const, error: 'A preset with that name already exists.' }
    }
    const preset: WorkspaceUserPreset = {
      id: createUserPresetId(),
      name: normalizedName,
      snapshot: snap,
      updatedAt: Date.now()
    }
    const workspaceUserPresets = [...current, preset]
    set({ workspaceUserPresets, activeWorkflowPresetId: preset.id })
    await window.api.settings.update({
      workspaceUserPresets,
      activeWorkflowPresetId: preset.id
    })
    return { ok: true as const, preset }
  },

  renameWorkspaceUserPreset: async (id, name) => {
    const normalizedName = normalizePresetName(name)
    if (!normalizedName) {
      return { ok: false as const, error: 'Enter a valid preset name.' }
    }
    const current = get().workspaceUserPresets
    if (findPresetNameConflict(normalizedName, current, id)) {
      return { ok: false as const, error: 'A preset with that name already exists.' }
    }
    const workspaceUserPresets = current.map((p) =>
      p.id === id ? { ...p, name: normalizedName, updatedAt: Date.now() } : p
    )
    set({ workspaceUserPresets })
    await window.api.settings.update({ workspaceUserPresets })
    return { ok: true as const }
  },

  replaceWorkspaceUserPreset: async (id, snapshot) => {
    const snap = normalizeWorkspaceLayoutSnapshot(snapshot)
    if (!snap) return
    const workspaceUserPresets = get().workspaceUserPresets.map((p) =>
      p.id === id ? { ...p, snapshot: snap, updatedAt: Date.now() } : p
    )
    set({ workspaceUserPresets, activeWorkflowPresetId: id })
    await window.api.settings.update({ workspaceUserPresets, activeWorkflowPresetId: id })
  },

  deleteWorkspaceUserPreset: async (id) => {
    const workspaceUserPresets = get().workspaceUserPresets.filter((p) => p.id !== id)
    const activeWorkflowPresetId =
      get().activeWorkflowPresetId === id ? null : get().activeWorkflowPresetId
    set({ workspaceUserPresets, activeWorkflowPresetId })
    await window.api.settings.update({ workspaceUserPresets, activeWorkflowPresetId })
  },

  addRecentProject: async (project) => {
    const current = get().recentProjects
    // Remove if already exists by path to avoid duplicates
    const filtered = current.filter((p) => p.path.toLowerCase() !== project.path.toLowerCase())
    const updated = [project, ...filtered].slice(0, 10) // Limit to 10 recent
    set({ recentProjects: updated })
    await window.api.settings.update({ recentProjects: updated })
  },

  clearRecentProjects: async () => {
    set({ recentProjects: [] })
    await window.api.settings.update({ recentProjects: [] })
  },

  addTimerPreset: async (seconds) => {
    const { timerPresets } = get()
    if (timerPresets.includes(seconds)) return
    const updated = [...timerPresets, seconds].sort((a, b) => a - b)
    set({ timerPresets: updated })
    await window.api.settings.update({ timerPresets: updated })
  },

  removeTimerPreset: async (seconds) => {
    const updated = get().timerPresets.filter((p) => p !== seconds)
    set({ timerPresets: updated })
    await window.api.settings.update({ timerPresets: updated })
  },

  setQuickAccessCollapsed: async (section, collapsed) => {
    const quickAccessCollapsed = { ...get().quickAccessCollapsed, [section]: collapsed }
    set({ quickAccessCollapsed })
    await window.api.settings.update({ quickAccessCollapsed })
  },

  reconcileTranslations: async (installedIds) => {
    const resolved = resolveTranslationSelection(installedIds, {
      primaryTranslationId: get().primaryTranslationId,
      secondaryTranslationId: get().secondaryTranslationId
    })
    if (
      resolved.primaryTranslationId === get().primaryTranslationId &&
      resolved.secondaryTranslationId === get().secondaryTranslationId
    ) {
      return
    }
    set({
      primaryTranslationId: resolved.primaryTranslationId,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
    await window.api.settings.update({
      primaryTranslationId: resolved.primaryTranslationId ?? undefined,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
  },

  setPrimaryTranslation: async (id, installedIds) => {
    const resolved = resolveTranslationSelection(installedIds, {
      primaryTranslationId: id,
      secondaryTranslationId: get().secondaryTranslationId
    })
    set({
      primaryTranslationId: resolved.primaryTranslationId,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
    await window.api.settings.update({
      primaryTranslationId: resolved.primaryTranslationId ?? undefined,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
  },

  setSecondaryTranslation: async (id, installedIds) => {
    const resolved = resolveTranslationSelection(installedIds, {
      primaryTranslationId: get().primaryTranslationId,
      secondaryTranslationId: id
    })
    set({
      primaryTranslationId: resolved.primaryTranslationId,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
    await window.api.settings.update({
      primaryTranslationId: resolved.primaryTranslationId ?? undefined,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
  },

  swapTranslations: async (installedIds) => {
    const { primaryTranslationId, secondaryTranslationId } = get()
    if (!primaryTranslationId || !secondaryTranslationId) return
    const resolved = resolveTranslationSelection(installedIds, {
      primaryTranslationId: secondaryTranslationId,
      secondaryTranslationId: primaryTranslationId
    })
    set({
      primaryTranslationId: resolved.primaryTranslationId,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
    await window.api.settings.update({
      primaryTranslationId: resolved.primaryTranslationId ?? undefined,
      secondaryTranslationId: resolved.secondaryTranslationId
    })
  }
}))
