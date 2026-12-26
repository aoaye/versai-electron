import { resolveLiveSongIdentity } from './live/liveSongIdentity'
import { flushSync } from 'react-dom'
import { Recovery } from './components/workspace/Recovery'
import { usePublicControls } from './components/workspace/publicControls'
import { Production } from './components/workspace/Production'
import { VolunteerGuide } from './components/workspace/VolunteerGuide'
import { RunningOrder } from './components/workspace/RunningOrder'
import { DisplayTemplateEditor } from './components/displayTemplateEditor'
import { createStarterNativeDeckContent } from '../../shared/slideDocuments'
import { EditorActionsContext } from './workspace/EditorActionsContext'
import { helpSettings } from './help/operatorManual'
import { useSongImport } from './hooks/useSongImport'
import { WorkspaceNavigation } from './workspace/WorkspaceNavigation'
import { FolderOpen, FilePlus, MusicNotes, BookOpen, FilmStrip } from '@phosphor-icons/react'
import { TextEntryDialog, type TextEntryRequest } from '@/components/ui/TextEntryDialog'
import { OperatorHelp } from './help/OperatorHelp'
import type { HelpAction, SongAction } from './help/operatorManual'
import { useLayoutEffect, useEffect, useState, useRef, useCallback, useMemo } from 'react'
import {
  exportSong,
  formatFromExtension,
  type ExportDegradationReport
} from '../../shared/songModel'
import { usePresentLive } from './live/usePresentLive'
import { discardServiceSession, endServiceSession } from './live/serviceLifecycle'
import { toggleOutputFreeze } from './outputs/freezeOutput'
import { formatElapsedMs } from '../../shared/timeFormat'
import { captureAgendaGuard } from './agenda/commitAgendaPlan'
import { useAddToAgenda } from './agenda/useAddToAgenda'
import { useApplyTheme, useTheme } from './hooks/useTheme'
import { useLiveAudioCapture } from './hooks/useLiveAudioCapture'
import { useAudioCaptureToast } from './hooks/useAudioCaptureToast'
import { useLiveTranscription } from './hooks/useLiveTranscription'
import { useTimeCodeIngest } from './hooks/useTimeCodeIngest'
import { useMidiControl } from './hooks/useMidiControl'
import { useLiveSuggestions } from './hooks/useLiveSuggestions'
import { LiveDiagnosticsFeedBridge } from './hooks/useLiveDiagnosticsFeed'
import { useTranscriptionContext } from './hooks/useTranscriptionContext'
import { useScriptureFollowAlong } from './hooks/useScriptureFollowAlong'
import { useFastPass1LiveActions } from './hooks/useFastPass1LiveActions'
import { usePrimaryTranslationId } from './hooks/useTranslationSelection'
import { useGlobalKeyboardShortcuts } from './hooks/useGlobalKeyboardShortcuts'
import { useAppMenuActions } from './hooks/useAppMenuActions'
import { useOperatorBusBridge } from './hooks/useOperatorBusBridge'
import { clearLiveText, hasLiveTextToClear } from './live/clearLiveText'
import { editorSavePending } from './hooks/useEditorSave'
import { useOperatorExit } from './hooks/useOperatorExit'
import { Banner, useToast, PanelErrorBoundary, Button } from './components/ui'
import { SettingsHub } from './components/settings/SettingsHub'
import type { SettingsSectionId } from './components/settings/settingsSearch'
import { ServiceFlow } from './components/workspace/ServiceFlow'
import { WorkspaceHeader } from './components/workspace/WorkspaceHeader'
import { WorkspaceFooter } from './components/workspace/WorkspaceFooter'
import { LaunchDialog } from './components/workspace/dialogs/LaunchDialog'
import { NewProjectDialog } from './components/workspace/dialogs/NewProjectDialog'
import { OpenService } from './components/workspace/OpenService'
import { ServiceExport } from './components/workspace/ServiceExport'
import { PlanHistoryDialog } from './components/workspace/PlanHistoryDialog'
import { AgendaSongDialog } from './components/workspace/AgendaSongDialog'
import { EditNotesDialog } from './components/workspace/dialogs/EditNotesDialog'
import { ClearAgendaDialog } from './components/workspace/dialogs/ClearAgendaDialog'
import { ApplyTemplateDialog } from './components/workspace/dialogs/ApplyTemplateDialog'
import { SaveTemplateDialog } from './components/workspace/dialogs/SaveTemplateDialog'
import { UnsavedChangesDialog } from './components/workspace/dialogs/UnsavedChangesDialog'
import { CrashRecoveryDialog } from './components/workspace/dialogs/CrashRecoveryDialog'
import { SongImportReviewDialog } from './components/workspace/dialogs/SongImportReviewDialog'
import { SongExportDegradationDialog } from './components/workspace/dialogs/SongExportDegradationDialog'
import { ScriptureStyleDialog } from './components/workspace/dialogs/ScriptureStyleDialog'
import { PRESET_TEMPLATES, expandServiceTemplateWithDisplayFit } from './templates/presetTemplates'
import {
  ProjectData,
  ProjectItem,
  ProjectMetadata,
  ServiceTemplate,
  SongWithTags,
  SlideInfo,
  ProjectSlide,
  MediaInfo,
  DisplayInfo
} from '../../shared/types'
import { logPanelError, logPerfMs } from './diagnostics/log'
import { startPerfTimer } from './boot/perfMetrics'
import { useAppBoot, type CrashRecoveryDialogState } from './boot/useAppBoot'
import { useOutputPayloadSync } from './outputs/useOutputPayloadSync'
import { useDisplayHotplug } from './outputs/useDisplayHotplug'
import { useStageRuntime, useStageTimerControls } from './hooks/useStageRuntime'
import { OutputPreviewColumn } from './components/workspace/OutputPreviewColumn'
import { MediaBrowser } from './components/workspace/MediaBrowser'
import { SlideEditor } from './components/workspace/SlideEditor'
import { MediaPreview } from './components/workspace/MediaPreview'
import {
  isForegroundMediaPath,
  isBuiltInBackground,
  isNeatConfigName,
  isPlayableMediaPath
} from './components/workspace/neatConfigs'
import {
  GlobalSearchResult,
  parseSearchQuery,
  runGlobalSearch,
  buildUsageSignals
} from './search/globalSearch'
import { SearchResultAction } from './search/insertServiceItem'
import { TitleBar, TITLE_BAR_MENU_TRIGGER_CLASS } from './components/workspace/TitleBar'
import { WorkspaceMenu } from './components/workspace/WorkspaceMenu'
import {
  LiveTranscriptPanel,
  ScriptureSuggestionsPanel
} from './components/workspace/LiveTranscriptPanel'
import { ArchiveWorkspace } from './components/archive'
import { DiagnosticsWorkspacePanel } from './components/workspace/DiagnosticsWorkspacePanel'
import { DockviewWorkspace, type DockviewWorkspaceController } from './workspace/DockviewWorkspace'
import {
  flushPendingEditorFocusOnReady,
  requestEditorFocusOnProjectOpen
} from './workspace/workspacePanelActions'
import { revealViewerTab } from './workspace/documentPanelDock'
import { requestDocumentPanelRemoval } from './workspace/documentPanelBridge'
import { useDocumentWorkspaceStore } from './stores/documentWorkspaceStore'
import { openNewSongDocument, openSongDocumentFromLibrary } from './documents/songDocumentActions'
import { openSlideDeckDocumentFromLibrary } from './documents/slideDeckDocumentActions'
import { registerSongClosePrompt } from './documents/songDocumentController'
import { registerSlideDeckClosePrompt } from './documents/slideDeckDocumentController'
import { convertSlideDeckToNative } from './documents/slideDeckDocumentConvert'
import {
  previewLibrarySong,
  previewLibrarySlideDeck,
  previewScriptureSlides
} from './documents/documentPresentationBridge'
import { closeAllDirtyDocumentSessions } from './workspace/reconcileDocumentWorkspace'
import { isImportedSlideDeck, isPdfSlideDeck } from './documents/slideDeckDocumentUtils'
import { getDocumentAdapter } from './documents/registry'
import type { DocumentCloseDecision, DocumentSessionId } from '../../shared/documentSession'
import { finalizeDocumentSessionClose } from './documents/documentSessionLifecycle'
import { useWorkspacePopoutSync } from './workspace/useWorkspacePopoutSync'
import type { WorkspacePopoutPersistedMeta } from '../../shared/workspacePopoutBounds'
import type { WorkspacePanelId } from '../../shared/workspacePanels'
import { WORKSPACE_PANEL_IDS } from '../../shared/workspacePanels'
import type { WorkspaceLayoutSnapshot } from '../../shared/workspaceLayoutSnapshot'
import {
  BUILTIN_WORKFLOW_PRESETS,
  createBuiltinWorkflowLayoutSnapshot,
  type BuiltinWorkflowPresetId
} from '../../shared/workspaceLayoutPresets'
import { SongLibraryBrowser } from './components/workspace/SongLibraryBrowser'
import { ScriptureViewer } from './components/workspace/ScriptureViewer'
import {
  useServiceFlowStore,
  getSlidesForItem,
  usePresentationStore,
  useOutputStore,
  useMediaStore,
  useSettingsStore,
  useSongStore,
  useBibleStore,
  useScriptureStore,
  useSlideStore,
  useServiceEventStore,
  useServiceRecordingStore,
  useEntitlementStore,
  useProductionPreflightStore,
  startEntitlementStoreSync
} from './stores'
import { useLiveSuggestionStore } from './stores/liveSuggestionStore'
import { useServiceReviewStore } from './stores/serviceReviewStore'
import { canTakeSuggestionLive } from './stores/suggestionPresentation'
import type { HydratedSuggestion } from '../../shared/liveSuggestions/types'
import { ServiceStartDialog } from './components/service/ServiceStartDialog'
import { useServiceStartPromptStore } from './stores/serviceStartPromptStore'
import { PlanCheck } from './components/preflight/PlanCheck'
import { ProductionPreflightDialog } from './components/preflight/ProductionPreflightDialog'
import { formatAutosaveSavedAt } from './autosave'
import { selectPreviewSlides } from './stores/previewSlides'
import {
  scriptureSelectionsMatch,
  migrateScriptureProjectItems
} from '../../shared/scriptureReference'
import { useAutosaveSession } from './autosave/useAutosaveSession'
import { createAgendaPreviewSource } from '../../shared/presentationSource'
import { agendaScriptureSelection } from './agenda/scriptureSelection'
import { scriptureNavigationVersion } from './stores/scriptureStore'
import type { AutosaveStatus, ScriptureSelection } from '../../shared/types'
import { useNdiStatus } from './hooks/useNdiStatus'
import { useAudioRoutingHydrate } from './hooks/useAudioRoutingHydrate'

/** Resolve library/service mediaType for a path (used when deciding BG persistence). */
function resolveMediaTypeForBackgroundPath(filePath: string): string | null {
  if (!filePath) return null
  const norm = filePath.replace(/\\/g, '/').toLowerCase()
  const { mediaList, recentUploads } = useMediaStore.getState()
  const fromLibrary = [...mediaList, ...recentUploads].find(
    (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
  )
  if (fromLibrary) return fromLibrary.mediaType
  const fromService = useServiceFlowStore
    .getState()
    .items.find((it) => it.filePath && it.filePath.replace(/\\/g, '/').toLowerCase() === norm)
  return fromService?.mediaType || null
}

/** Clear Media Preview overlays only — keep Background Media / Neat / solid BGs. */
function clearForegroundPreviewBackgroundIfNeeded(
  setPreviewBackgroundMedia: (media: string) => void
): void {
  const current = useMediaStore.getState().previewBackgroundMedia
  if (isForegroundMediaPath(current, resolveMediaTypeForBackgroundPath(current))) {
    setPreviewBackgroundMedia('')
  }
}

// Handle global keyboard shortcuts below — bindings from shared catalog (VRS-071)

function App(): React.JSX.Element {
  useApplyTheme()
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()
  useLiveAudioCapture()
  useAudioCaptureToast(toast)
  useLiveTranscription()
  useTimeCodeIngest()
  useMidiControl()
  const { phase: ndiPhase } = useNdiStatus()
  useAudioRoutingHydrate()
  useLiveSuggestions()
  useTranscriptionContext()
  useScriptureFollowAlong()
  useFastPass1LiveActions(toast)

  const { fetchInstalled } = useBibleStore()

  // --- UI Preferences Modal States ---
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [settingsRow, setSettingsRow] = useState<string>()
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('general')
  const [screens, setScreens] = useState<DisplayInfo[]>([])

  useDisplayHotplug({
    isSettingsOpen: isSettingsModalOpen,
    onScreens: setScreens,
    toast
  })

  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false)
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false)
  const [timingOpen, setTimingOpen] = useState(false)
  const [themesOpen, setThemesOpen] = useState(false)
  const [isScriptureStyleModalOpen, setIsScriptureStyleModalOpen] = useState(false)
  const [checkingPlan, setCheckingPlan] = useState(false)
  const [packageFile, setPackageFile] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [historyMode, setHistoryMode] = useState<'duplicate' | 'history' | null>(null)
  const [activeProject, showProject] = useState<ProjectMetadata | null>(null)
  // loadDraft synchronously notifies autosave before React commits the new title.
  const currentPlan = useRef<ProjectMetadata | null>(null)
  const setActiveProject = useCallback((project: ProjectMetadata | null): void => {
    currentPlan.current = project
    showProject(project)
  }, [])

  // Template Modal States
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false)
  const [isSaveTemplateModalOpen, setIsSaveTemplateModalOpen] = useState(false)
  const [newTemplateName, setNewTemplateName] = useState('')
  const [newTemplateDesc, setNewTemplateDesc] = useState('')
  const [newProjectTemplateId, setNewProjectTemplateId] = useState('blank')

  // Notes Modal, Clear All
  const [editingSong, setEditingSong] = useState<ProjectItem | null>(null)
  const [noteEditingItemId, setNoteEditingItemId] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  const [isClearAllModalOpen, setIsClearAllModalOpen] = useState(false)
  const [previewSong, setPreviewSong] = useState<SongWithTags | null>(null)
  const [previewSlideDeck, setPreviewSlideDeck] = useState<SlideInfo | null>(null)
  const [previewTitle, setPreviewTitle] = useState<string>('')

  // Song Editing States
  const [textEntry, setTextEntry] = useState<TextEntryRequest | null>(null)
  const [recovery, showRecovery] = useState(false)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    void window.api.window
      ?.standby?.()
      .then(setHeld)
      .catch(() => setHeld(true))
  }, [])
  const [guide, setGuide] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [focusSongAction, setFocusSongAction] = useState<SongAction | 'search' | null>(null)
  const clearSongFocus = useCallback(() => setFocusSongAction(null), [])
  const [activeLibraryTab, setActiveLibraryTab] = useState<'songs' | 'scriptures'>('songs')
  const [centerPaneTab, setCenterPaneTab] = useState<
    'slides' | 'editor' | 'scriptures' | 'deck-editor'
  >('slides')

  // Slide Deck Editing — per-session document panels (VRS-200)

  const documentCloseResolverRef = useRef<((decision: DocumentCloseDecision) => void) | null>(null)
  const [unsavedChangesDialog, setUnsavedChangesDialog] = useState<{
    isOpen: boolean
    title?: string
    onConfirm?: () => void
    onSaveAndConfirm?: () => Promise<void>
  }>({ isOpen: false })
  const [crashRecoveryDialog, setCrashRecoveryDialog] = useState<CrashRecoveryDialogState>({
    isOpen: false
  })
  const [exportDegradationDialog, setExportDegradationDialog] = useState<{
    isOpen: boolean
    report: ExportDegradationReport | null
    targetName: string
    onConfirm?: () => void | Promise<void>
  }>({ isOpen: false, report: null, targetName: '' })
  /** VRS-067: last-project open in flight — shell stays interactive */
  const [isOpeningProject, setIsOpeningProject] = useState(false)

  useEffect(() => {
    const promptDocumentClose = async (
      sessionId: DocumentSessionId,
      title: string,
      isDirty: boolean
    ): Promise<DocumentCloseDecision> => {
      if (!isDirty) return 'discarded'
      return new Promise((resolve) => {
        documentCloseResolverRef.current = resolve
        setUnsavedChangesDialog({
          isOpen: true,
          title: `Unsaved changes in "${title}"`,
          onConfirm: () => {
            setUnsavedChangesDialog({ isOpen: false })
            documentCloseResolverRef.current?.('discarded')
            documentCloseResolverRef.current = null
          },
          onSaveAndConfirm: async () => {
            const session = useDocumentWorkspaceStore.getState().sessions[sessionId]
            if (!session) return
            const ok = await getDocumentAdapter(session.kind).save(sessionId)
            if (ok) {
              useDocumentWorkspaceStore.getState().setSessionDirty(sessionId, false)
              setUnsavedChangesDialog({ isOpen: false })
              documentCloseResolverRef.current?.('saved')
              documentCloseResolverRef.current = null
            }
          }
        })
      })
    }

    registerSongClosePrompt(promptDocumentClose)
    registerSlideDeckClosePrompt(promptDocumentClose)
    return () => {
      registerSongClosePrompt(null)
      registerSlideDeckClosePrompt(null)
    }
  }, [])

  // Auto-switch center pane tab is handled directly in onTabChange

  // New Project Form States
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectPath, setNewProjectPath] = useState('')
  const [newProjectError, setNewProjectError] = useState('')

  // Save State and Search States
  const [explicitChanges, setHasUnsavedChanges] = useState(false)
  const [savedDraft, setSavedDraft] = useState<Pick<
    ReturnType<typeof useServiceFlowStore.getState>,
    'items' | 'slidesByItemId'
  > | null>(null)
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('idle')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const dockviewControllerRef = useRef<DockviewWorkspaceController | null>(null)
  const pendingFocusEditorRef = useRef(false)
  const [workspacePresentPanelIds, setWorkspacePresentPanelIds] = useState<WorkspacePanelId[]>([
    ...WORKSPACE_PANEL_IDS
  ])
  const [workspaceActivePanelId, setWorkspaceActivePanelId] = useState<WorkspacePanelId | null>(
    'editor-viewer'
  )
  const [outputPreviewVisible, setOutputPreviewVisible] = useState(true)
  const [editorFocusActive, setEditorFocusActive] = useState(false)
  const handleDockviewControllerReady = useCallback(
    (controller: DockviewWorkspaceController | null) => {
      dockviewControllerRef.current = controller
      flushPendingEditorFocusOnReady(controller, pendingFocusEditorRef, setWorkspaceActivePanelId)
      if (controller) {
        setOutputPreviewVisible(controller.isOutputPreviewVisible())
        setEditorFocusActive(controller.isEditorFocusActive())
      }
    },
    []
  )
  const handleSelectWorkspacePanel = useCallback((id: WorkspacePanelId) => {
    dockviewControllerRef.current?.focusOrReveal(id)
    setWorkspaceActivePanelId(id)
  }, [])
  const handleMaximizeActiveWorkspacePanel = useCallback(() => {
    dockviewControllerRef.current?.maximizeActive()
  }, [])
  const handleFloatActiveWorkspacePanel = useCallback(() => {
    dockviewControllerRef.current?.floatActive()
  }, [])
  const handleHideActiveWorkspacePanel = useCallback(() => {
    dockviewControllerRef.current?.hideActive()
    setWorkspaceActivePanelId(dockviewControllerRef.current?.getActivePanelId() ?? null)
  }, [])
  const handleWorkspacePresenceChange = useCallback((ids: WorkspacePanelId[]) => {
    setWorkspacePresentPanelIds(ids)
    const controller = dockviewControllerRef.current
    if (controller) {
      setOutputPreviewVisible(controller.isOutputPreviewVisible())
      setEditorFocusActive(controller.isEditorFocusActive())
    }
  }, [])
  const handleWorkspaceActivePanelChange = useCallback((id: WorkspacePanelId | null) => {
    setWorkspaceActivePanelId(id)
  }, [])

  // --- Global Zustand Stores ---
  const {
    items,
    activeId: activeServiceId,
    liveId,
    slidesByItemId,
    setActiveId: setActiveServiceId,
    setItems,
    commitDraft,
    loadDraft,
    canUndo,
    canRedo
  } = useServiceFlowStore()
  const planDirty = (): boolean => {
    const draft = useServiceFlowStore.getState()
    if (!activeProject) return explicitChanges || draft.items.length > 0
    return (
      explicitChanges ||
      Boolean(
        savedDraft &&
        (draft.items !== savedDraft.items || draft.slidesByItemId !== savedDraft.slidesByItemId)
      )
    )
  }
  const hasUnsavedChanges = activeProject ? planDirty() : explicitChanges
  const mostUsedSongs = useSongStore((s) => s.mostUsedSongs)
  const {
    transientPreviewSlides,
    previewSource,
    liveTakenFrom,
    liveSlides,
    activeSlideId,
    liveSlideId,
    setLoop,
    clearTransientPreviewSlides,
    setActiveSlideId,
    nextSlide,
    prevSlide,
    nextPreviewSlide,
    prevPreviewSlide
  } = usePresentationStore()
  const {
    isTimerActive,
    countdownTimeLeft,
    countdownDurationSec,
    countdownState,
    startTimer,
    stopTimer,
    resumeTimer,
    addTimerSeconds,
    subtractTimerSeconds,
    resetTimer,
    clearTimer
  } = useStageTimerControls()
  useStageRuntime()
  const timerPresets = useSettingsStore((s) => s.timerPresets)
  const addTimerPreset = useSettingsStore((s) => s.addTimerPreset)
  const removeTimerPreset = useSettingsStore((s) => s.removeTimerPreset)
  const liveTranscriptVisible = useSettingsStore((s) => s.liveTranscriptVisible !== false)
  const settingsHydrated = useSettingsStore((s) => s.settingsHydrated)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled === true)
  const liveDiagnosticsEnabled = useSettingsStore(
    (s) => s.liveSuggestionDiagnosticsEnabled === true
  )
  const lyricDiagnosticsEnabled = useSettingsStore(
    (s) => s.lyricTrackingDiagnosticsEnabled === true
  )
  const timeCodeDiagnosticsEnabled = useSettingsStore((s) => s.timeCodeDiagnosticsEnabled === true)
  const {
    isBlackout,
    isLogoOnly,
    isClear,
    isFrozen,
    liveOutputText,
    setBlackout,
    setLogoOnly,
    setOutputMode
  } = useOutputStore()
  const handleClearLive = useCallback(() => {
    clearLiveText()
  }, [])

  const handleToggleFreeze = useCallback(() => {
    const res = toggleOutputFreeze()
    if (!res.ok) {
      toast(
        res.reason === 'clear_active'
          ? 'Clear is active — resume output before freezing'
          : 'Nothing is currently live to freeze',
        'info'
      )
      return
    }
    toast(res.isFrozen ? 'Output Frozen' : 'Output Unfrozen', 'info', {
      replacementKey: 'output-freeze'
    })
  }, [toast])
  const { previewBackgroundMedia, setPreviewBackgroundMedia } = useMediaStore()
  const {
    recentProjects,
    startupBehavior,
    updateSettings,
    updateWorkspaceLayout,
    resetWorkspaceLayout,
    workspaceLayout,
    workspaceUserPresets,
    workspaceLayoutLocked,
    activeWorkflowPresetId,
    setActiveWorkflowPresetId,
    saveWorkspaceUserPreset,
    renameWorkspaceUserPreset,
    replaceWorkspaceUserPreset,
    deleteWorkspaceUserPreset,
    addRecentProject,
    shortcuts,
    defaultLocation,
    customTemplates,
    defaultTransition,
    defaultTransitionDuration,
    outputs
  } = useSettingsStore()

  const layoutProtected = useCallback((): boolean => {
    if (!useSettingsStore.getState().workspaceLayoutLocked) return false
    toast('Unlock the workspace to change its layout.', 'info')
    return true
  }, [toast])
  const handleResetWorkspaceLayout = useCallback(() => {
    if (layoutProtected()) return
    void (async () => {
      const confirmed = window.confirm(
        'Reset workspace layout to the default arrangement? Your project, Preview, Live, and other settings are not changed.'
      )
      if (!confirmed) return
      const canCloseDirty = await closeAllDirtyDocumentSessions()
      if (!canCloseDirty) return
      if (dockviewControllerRef.current) {
        dockviewControllerRef.current.resetLayout()
        void setActiveWorkflowPresetId('default-live')
        setEditorFocusActive(false)
        return
      }
      void resetWorkspaceLayout()
      setEditorFocusActive(false)
    })()
  }, [layoutProtected, resetWorkspaceLayout, setActiveWorkflowPresetId])
  const handleWorkspaceLayoutSnapshotChange = useCallback(
    (snapshot: WorkspaceLayoutSnapshot) => {
      void updateWorkspaceLayout(snapshot)
    },
    [updateWorkspaceLayout]
  )
  const handleWorkspacePopoutsMetaChange = useCallback(
    (popouts: WorkspacePopoutPersistedMeta[]) => {
      const current = useSettingsStore.getState().workspaceLayout
      if (!current) return
      void updateWorkspaceLayout({
        ...current,
        popouts,
        presetOrigin: 'custom',
        updatedAt: Date.now()
      })
    },
    [updateWorkspaceLayout]
  )
  useWorkspacePopoutSync({
    theme,
    layoutSnapshot: workspaceLayout,
    onPopoutsMetaChange: handleWorkspacePopoutsMetaChange
  })
  const handleApplyBuiltinWorkflowPreset = useCallback(
    (presetId: BuiltinWorkflowPresetId) => {
      if (layoutProtected()) return
      const snapshot = createBuiltinWorkflowLayoutSnapshot(presetId)
      dockviewControllerRef.current?.applyLayoutSnapshot(snapshot)
      void updateWorkspaceLayout(snapshot)
      void setActiveWorkflowPresetId(presetId)
      setEditorFocusActive(false)
    },
    [layoutProtected, updateWorkspaceLayout, setActiveWorkflowPresetId]
  )
  const handleApplyUserWorkflowPreset = useCallback(
    (presetId: string) => {
      if (layoutProtected()) return
      const preset = workspaceUserPresets.find((p) => p.id === presetId)
      if (!preset) return
      dockviewControllerRef.current?.applyLayoutSnapshot(preset.snapshot)
      const appliedSnapshot: WorkspaceLayoutSnapshot = {
        ...preset.snapshot,
        updatedAt: Date.now(),
        presetOrigin: 'custom'
      }
      void updateWorkspaceLayout(appliedSnapshot)
      void setActiveWorkflowPresetId(presetId)
      setEditorFocusActive(false)
    },
    [layoutProtected, workspaceUserPresets, updateWorkspaceLayout, setActiveWorkflowPresetId]
  )
  const userBaseline = workspaceUserPresets.find((p) => p.id === activeWorkflowPresetId)
  const builtinBaseline =
    BUILTIN_WORKFLOW_PRESETS.find((p) => p.id === activeWorkflowPresetId) ??
    BUILTIN_WORKFLOW_PRESETS[0]
  const handleRestorePreset = (): void => {
    if (userBaseline) handleApplyUserWorkflowPreset(userBaseline.id)
    else handleApplyBuiltinWorkflowPreset(builtinBaseline.id)
  }
  const handleSaveWorkflowPreset = useCallback(() => {
    const snapshot = dockviewControllerRef.current?.captureWorkingLayoutSnapshot()
    if (!snapshot) {
      toast('Workspace is not ready to save a layout.', 'warning')
      return
    }
    setTextEntry({
      title: 'Save layout preset',
      label: 'Preset name',
      onSubmit: async (name) => {
        const result = await saveWorkspaceUserPreset(name, snapshot)
        if (!result.ok) toast(result.error, 'warning')
        else toast(`Saved layout preset “${result.preset.name}”.`, 'success')
      }
    })
  }, [saveWorkspaceUserPreset, toast])
  const handleRenameWorkflowPreset = useCallback(
    (presetId: string) => {
      const preset = workspaceUserPresets.find((p) => p.id === presetId)
      if (!preset) return
      setTextEntry({
        title: 'Rename layout preset',
        label: 'Preset name',
        initialValue: preset.name,
        onSubmit: async (name) => {
          const result = await renameWorkspaceUserPreset(presetId, name)
          if (!result.ok) toast(result.error, 'warning')
          else toast('Preset renamed.', 'success')
        }
      })
    },
    [workspaceUserPresets, renameWorkspaceUserPreset, toast]
  )
  const handleReplaceWorkflowPreset = useCallback(
    async (presetId: string) => {
      const preset = workspaceUserPresets.find((p) => p.id === presetId)
      if (!preset) return
      const confirmed = window.confirm(
        `Replace “${preset.name}” with the current panel arrangement?`
      )
      if (!confirmed) return
      const snapshot = dockviewControllerRef.current?.captureWorkingLayoutSnapshot()
      if (!snapshot) {
        toast('Workspace is not ready to capture the current layout.', 'warning')
        return
      }
      await replaceWorkspaceUserPreset(presetId, snapshot)
      toast(`Replaced preset “${preset.name}”.`, 'success')
    },
    [workspaceUserPresets, replaceWorkspaceUserPreset, toast]
  )
  const handleDeleteWorkflowPreset = useCallback(
    async (presetId: string) => {
      const preset = workspaceUserPresets.find((p) => p.id === presetId)
      if (!preset) return
      const confirmed = window.confirm(`Delete preset “${preset.name}”?`)
      if (!confirmed) return
      await deleteWorkspaceUserPreset(presetId)
      toast('Preset deleted.', 'info')
    },
    [workspaceUserPresets, deleteWorkspaceUserPreset, toast]
  )
  const handleToggleOutput = useCallback(() => {
    const controller = dockviewControllerRef.current
    if (!controller) return
    if (layoutProtected()) return
    setOutputPreviewVisible(controller.toggleOutputPreview())
    setEditorFocusActive(false)
  }, [layoutProtected])
  const handleToggleEditorFocus = useCallback(() => {
    const controller = dockviewControllerRef.current
    if (!controller) return
    const active = controller.toggleEditorFocus()
    setEditorFocusActive(active)
    setOutputPreviewVisible(controller.isOutputPreviewVisible())
  }, [])

  const serviceOpenRun = useServiceEventStore((s) => s.openRun)
  const serviceElapsedMs = useServiceEventStore((s) => s.elapsedMs)
  const serviceFallbackNotice = useServiceEventStore((s) => s.fallbackNotice)
  const serviceLastError = useServiceEventStore((s) => s.lastError)
  const lastEndedRunId = useServiceEventStore((s) => s.lastEndedRunId)
  const lastReviewableRun = useServiceReviewStore((s) => s.lastReviewableRun)
  const entitlementRunDeferred = useEntitlementStore((s) => s.runDeferred)
  const recordingActive = useServiceRecordingStore((s) => s.active)
  const recordingLastError = useServiceRecordingStore((s) => s.lastError)

  useEffect(() => {
    useServiceEventStore
      .getState()
      .setPlanHints(activeProject?.name ?? null, activeProject?.id ?? null)
  }, [activeProject?.id, activeProject?.name])

  useEffect(() => {
    return startEntitlementStoreSync()
  }, [])

  useEffect(() => {
    if (serviceOpenRun?.status !== 'ACTIVE') return
    useServiceEventStore.getState().tickElapsed()
    const id = window.setInterval(() => useServiceEventStore.getState().tickElapsed(), 1000)
    return () => window.clearInterval(id)
  }, [serviceOpenRun?.id, serviceOpenRun?.status])

  useEffect(() => {
    if (!serviceLastError) return
    toast(serviceLastError, 'danger')
    useServiceEventStore.getState().setLastError(null)
  }, [serviceLastError, toast])

  const formatServiceElapsed = (ms: number): string => formatElapsedMs(ms, { padMinutes: true })

  const handleStartService = useCallback(() => {
    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'explicit',
      title: activeProject?.name?.trim(),
      planId: activeProject?.id ?? null
    })
  }, [activeProject?.id, activeProject?.name])

  const handleOpenProductionPreflight = useCallback(() => {
    useProductionPreflightStore.getState().openAnytime()
  }, [])

  const handleEndService = useCallback(() => {
    void (async () => {
      const ended = await endServiceSession()
      if (!ended) return
      useServiceReviewStore.getState().rememberReviewableRun(ended)
      // Non-blocking affordance — do not auto-start heavy analysis.
      const openReview = window.confirm(
        'Service ended. Open Service Review for this run? (Analysis already scheduled post-end; Review loads existing results only.)'
      )
      if (openReview) {
        dockviewControllerRef.current?.focusOrReveal('service-review')
      }
    })()
  }, [])

  const handleOpenServiceReview = useCallback(() => {
    const reviewStore = useServiceReviewStore.getState()
    const eventStore = useServiceEventStore.getState()
    const open = eventStore.openRun
    if (open && (open.status === 'ENDED' || open.status === 'INTERRUPTED')) {
      reviewStore.rememberReviewableRun(open)
    } else if (eventStore.lastEndedRunId) {
      reviewStore.setSelectedRunId(eventStore.lastEndedRunId)
    } else if (reviewStore.lastReviewableRun) {
      reviewStore.setSelectedRunId(reviewStore.lastReviewableRun.id)
    }
    dockviewControllerRef.current?.focusOrReveal('service-review')
  }, [])

  const handleOpenArchive = useCallback(() => {
    dockviewControllerRef.current?.focusOrReveal('service-review')
  }, [])

  const handleDiscardService = useCallback(() => {
    const ok = window.confirm(
      'Discard this interrupted service run and permanently delete its events? This cannot be undone.'
    )
    if (!ok) return
    const openId = useServiceEventStore.getState().openRun?.id
    void discardServiceSession().then((discarded) => {
      if (!discarded) return
      useServiceReviewStore.getState().clearReviewableRun(openId)
      const endedId = useServiceEventStore.getState().lastEndedRunId
      if (openId && endedId === openId) {
        useServiceEventStore.setState({ lastEndedRunId: null })
      }
    })
  }, [])

  const handleOpenRecordingPreflight = useCallback(() => {
    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'record-audio',
      defaultRecord: true
    })
  }, [])

  const handleStopRecording = useCallback(() => {
    void useServiceRecordingStore.getState().stopRecording()
  }, [])

  useEffect(() => {
    void useServiceRecordingStore.getState().hydrateStatus()
  }, [])

  useEffect(() => {
    const onInterrupted = (): void => {
      void useServiceRecordingStore.getState().hydrateStatus()
    }
    window.addEventListener('versai:recording-interrupted', onInterrupted)
    return () => window.removeEventListener('versai:recording-interrupted', onInterrupted)
  }, [])

  useEffect(() => {
    if (!recordingLastError) return
    toast(recordingLastError, 'danger')
    useServiceRecordingStore.getState().clearError()
  }, [recordingLastError, toast])

  const prevDiagnosticsRef = useRef<{
    hydrated: boolean
    live: boolean
    lyric: boolean
    timecode: boolean
  }>({
    hydrated: false,
    live: false,
    lyric: false,
    timecode: false
  })
  const pendingRevealDiagnosticsRef = useRef(false)

  useEffect(() => {
    if (!settingsHydrated) return
    const prev = prevDiagnosticsRef.current
    if (!prev.hydrated) {
      prevDiagnosticsRef.current = {
        hydrated: true,
        live: liveDiagnosticsEnabled,
        lyric: lyricDiagnosticsEnabled,
        timecode: timeCodeDiagnosticsEnabled
      }
      return
    }
    const newlyEnabled =
      (!prev.live && liveDiagnosticsEnabled) ||
      (!prev.lyric && lyricDiagnosticsEnabled) ||
      (!prev.timecode && timeCodeDiagnosticsEnabled)
    prevDiagnosticsRef.current = {
      hydrated: true,
      live: liveDiagnosticsEnabled,
      lyric: lyricDiagnosticsEnabled,
      timecode: timeCodeDiagnosticsEnabled
    }
    if (!liveDiagnosticsEnabled && !lyricDiagnosticsEnabled && !timeCodeDiagnosticsEnabled) {
      pendingRevealDiagnosticsRef.current = false
    } else if (newlyEnabled) {
      if (isSettingsModalOpen) {
        pendingRevealDiagnosticsRef.current = true
      } else {
        dockviewControllerRef.current?.focusOrReveal('diagnostics')
      }
    }
  }, [
    settingsHydrated,
    liveDiagnosticsEnabled,
    lyricDiagnosticsEnabled,
    timeCodeDiagnosticsEnabled,
    isSettingsModalOpen
  ])

  useEffect(() => {
    if (!isSettingsModalOpen && pendingRevealDiagnosticsRef.current) {
      pendingRevealDiagnosticsRef.current = false
      dockviewControllerRef.current?.focusOrReveal('diagnostics')
    }
  }, [isSettingsModalOpen])

  const previewSlides = useMemo(
    () => selectPreviewSlides(transientPreviewSlides, activeServiceId, slidesByItemId),
    [transientPreviewSlides, activeServiceId, slidesByItemId]
  )

  const lyricBinding = useMemo(() => {
    if (serviceOpenRun?.status !== 'ACTIVE' || !previewSlides.length || !liveSlides.length) return
    const preview = resolveLiveSongIdentity(
      transientPreviewSlides.length ? undefined : items.find((i) => i.id === activeServiceId),
      previewSlides.find((s) => s.id === activeSlideId) ?? previewSlides[0],
      previewSource
    )
    const live = resolveLiveSongIdentity(
      items.find((i) => i.id === liveId),
      liveSlides.find((s) => s.id === liveSlideId),
      liveId ? null : liveTakenFrom?.takenFrom
    )
    if (!preview || preview.id !== live?.id) return
    // A newer revision can reuse every slide ID while the previous take remains live.
    if (
      previewSlides !== liveSlides &&
      (previewSlides.length !== liveSlides.length ||
        previewSlides.some(
          (slide, i) => slide.id !== liveSlides[i]?.id || slide.text !== liveSlides[i]?.text
        ))
    )
      return
    return { itemId: preview.id, serviceRunId: serviceOpenRun.id }
  }, [
    serviceOpenRun,
    items,
    activeServiceId,
    previewSlides,
    transientPreviewSlides,
    activeSlideId,
    previewSource,
    liveId,
    liveSlides,
    liveSlideId,
    liveTakenFrom
  ])

  // Scripture viewer reactive hooks
  const activeBook = useScriptureStore((state) => state.activeBook)
  const selectedScripture = useScriptureStore((state) => state.selection)
  const primaryTranslationId = usePrimaryTranslationId()
  const {
    presentPreview,
    presentClickedSlide,
    presentAgendaItem,
    presentAgendaMedia,
    presentMediaHotTake,
    presentMediaBackgroundOnly
  } = usePresentLive()

  const isSongActive = useMemo(() => {
    if (previewSong !== null || previewSlideDeck !== null || previewBackgroundMedia !== '')
      return true
    const activeItem = items.find((item) => item.id === activeServiceId)
    return activeItem
      ? activeItem.type === 'song' ||
          activeItem.type === 'presentation' ||
          activeItem.type === 'media' ||
          activeItem.type === 'other'
      : false
  }, [previewSong, previewSlideDeck, previewBackgroundMedia, activeServiceId, items])

  useAutosaveSession({
    activeProjectRef: currentPlan,
    onStatus: setAutosaveStatus
  })
  useOutputPayloadSync()

  const activeServiceItem = items.find((item) => item.id === activeServiceId) ||
    items[0] || { title: '' }

  const songPreviewRequest = useRef(0)
  const openScriptureViewer = useCallback(
    (selection: ScriptureSelection | null, slides: ProjectSlide[]): void => {
      songPreviewRequest.current++
      const primary = useSettingsStore.getState().primaryTranslationId
      const location = selection ?? { translationId: primary ?? '', segments: [] }
      void useScriptureStore
        .getState()
        .applyScriptureSelection(
          { ...location, translationId: primary || location.translationId },
          slides
        )
      revealViewerTab()
      setActiveLibraryTab('scriptures')
      setCenterPaneTab('scriptures')
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewTitle('')
    },
    [setPreviewSong, setPreviewSlideDeck, setPreviewTitle]
  )
  const openAgendaScripture = useCallback(
    (item: ProjectItem): void => {
      const selection = agendaScriptureSelection(
        item,
        getSlidesForItem(item.id),
        useScriptureStore.getState().books,
        useSettingsStore.getState().primaryTranslationId
      )
      const slides = getSlidesForItem(item.id)
      usePresentationStore
        .getState()
        .setPreviewSource(
          createAgendaPreviewSource(item.id, item.title, slides.map((s) => s.id).join(':'))
        )
      openScriptureViewer(selection, slides)
      if (!selection)
        toast('Showing saved slides. This item has no usable scripture reference.', 'warning')
    },
    [openScriptureViewer, toast]
  )

  const handleSelectService = useCallback(
    (id: string): void => {
      revealViewerTab()
      // An Add can select the new row synchronously, before React renders the committed draft.
      const item = useServiceFlowStore.getState().items.find((it) => it.id === id)
      if (item && item.type === 'media') {
        if (item.filePath) {
          setPreviewBackgroundMedia(item.filePath)
          setActiveServiceId(id)
          // Media is visual-only — never invent overlay text from the title/filename
          clearTransientPreviewSlides()
          setActiveSlideId('')

          const asBackground =
            item.mediaType === 'background' ||
            isNeatConfigName(item.filePath) ||
            !isPlayableMediaPath(item.filePath)

          if (asBackground) return

          setActiveLibraryTab('songs')
          setPreviewSong(null)
          setPreviewSlideDeck(null)
          setPreviewTitle('')
          setCenterPaneTab('slides')
        }
        return
      }
      if (item && item.type === 'scripture') {
        openAgendaScripture(item)
        clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
        clearTransientPreviewSlides()
        setActiveServiceId(id)
        const firstSlideId = getSlidesForItem(id)[0]?.id || ''
        setActiveSlideId(firstSlideId)
        setLoop(true)
      } else {
        setActiveLibraryTab('songs')
        setCenterPaneTab('slides')

        {
          clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
        }
        setPreviewSong(null)
        setPreviewSlideDeck(null)
        setPreviewTitle('')
        clearTransientPreviewSlides()
        setActiveServiceId(id)
        const firstSlideId = getSlidesForItem(id)[0]?.id || ''
        setActiveSlideId(firstSlideId)
        setLoop(item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true)
      }
    },
    [
      openAgendaScripture,
      setActiveLibraryTab,
      setCenterPaneTab,
      setPreviewSong,
      setPreviewTitle,
      setActiveServiceId,
      setActiveSlideId,
      setLoop,
      setPreviewBackgroundMedia,
      clearTransientPreviewSlides
    ]
  )

  const planOpenGeneration = useRef(0)
  const planGeneration = useCallback(() => planOpenGeneration.current, [])
  const decidingClose = useRef(false)
  const capturePlanGuard = useCallback(() => {
    const plan = planOpenGeneration.current
    const currentDraft = captureAgendaGuard()
    return (): boolean =>
      !decidingClose.current && plan === planOpenGeneration.current && currentDraft()
  }, [])
  const {
    addScripture: handleAddScriptureToFlow,
    addSong,
    addDeck: handleAddSlideDeckToFlow,
    addMedia: handleAddMediaToFlow,
    addDroppedFiles,
    addFromToolbar
  } = useAddToAgenda({
    captureGuard: capturePlanGuard,
    markDirty: () => setHasUnsavedChanges(true),
    selectItem: handleSelectService
  })

  const handleAddSongToFlow = useCallback(
    (song: SongWithTags): void => {
      void addSong(song)
    },
    [addSong]
  )

  const handleDoubleClickSlide = useCallback(
    (slideId: string): void => {
      presentClickedSlide(previewSlides, slideId, activeServiceId)
    },
    [previewSlides, activeServiceId, presentClickedSlide]
  )

  const handleDoubleClickItem = useCallback(
    (itemId: string): void => {
      const item = items.find((it) => it.id === itemId)
      if (item && item.type === 'media') {
        if (item.filePath) {
          presentAgendaMedia(item.filePath, itemId)
          toast(`Presenting media "${item.title}" live`, 'success')
        }
        return
      }
      if (item && item.type === 'scripture') {
        openAgendaScripture(item)
        const itemSlides = getSlidesForItem(itemId)
        const firstSlide = itemSlides[0]

        clearTransientPreviewSlides()
        setActiveServiceId(itemId)
        if (firstSlide) {
          setActiveSlideId(firstSlide.id)
        }

        presentAgendaItem(
          itemSlides,
          itemId,
          Boolean(useMediaStore.getState().previewBackgroundMedia)
        )
        setLoop(true)
        toast('Sent item live instantly!', 'success')
      } else {
        setActiveLibraryTab('songs')
        setCenterPaneTab('slides')

        setPreviewSong(null)
        setPreviewTitle('')
        const itemSlides = getSlidesForItem(itemId)
        const firstSlide = itemSlides[0]

        clearTransientPreviewSlides()
        setActiveServiceId(itemId)
        if (firstSlide) {
          setActiveSlideId(firstSlide.id)
        }

        presentAgendaItem(
          itemSlides,
          itemId,
          Boolean(useMediaStore.getState().previewBackgroundMedia)
        )
        setLoop(item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true)
        toast('Sent item live instantly!', 'success')
      }
    },
    [
      openAgendaScripture,
      items,
      setActiveLibraryTab,
      setCenterPaneTab,
      clearTransientPreviewSlides,
      setActiveSlideId,
      setActiveServiceId,
      setLoop,
      toast,
      presentAgendaItem,
      presentAgendaMedia
    ]
  )

  const loadFullSong = useCallback(async (song: SongWithTags): Promise<SongWithTags> => {
    // List payloads omit lyrics; always hydrate via getById when lyrics are missing.
    if (song.lyrics != null) return song
    try {
      const res = await window.api.songs.getById(song.id)
      if (res.success && res.data) return res.data
    } catch (err) {
      console.error('Failed to load song lyrics:', err)
    }
    return song
  }, [])

  const handlePreviewLibrarySong = useCallback(
    async (song: SongWithTags, takeLive = false): Promise<void> => {
      revealViewerTab()
      const request = ++songPreviewRequest.current
      const original = usePresentationStore.getState()
      const agenda = useServiceFlowStore.getState().activeId
      const background = useMediaStore.getState().previewBackgroundMedia
      const current = (): boolean => {
        const state = usePresentationStore.getState()
        return (
          request === songPreviewRequest.current &&
          state.activeSlideId === original.activeSlideId &&
          state.transientPreviewSlides === original.transientPreviewSlides &&
          state.liveTakenFrom === original.liveTakenFrom &&
          state.liveSlides === original.liveSlides &&
          state.liveSlideId === original.liveSlideId &&
          useServiceFlowStore.getState().activeId === agenda &&
          useMediaStore.getState().previewBackgroundMedia === background
        )
      }
      try {
        const full = await loadFullSong(song)
        if (!current()) return
        if (!full.lyrics?.trim()) {
          toast('No lyrics available for this song.', 'warning')
          return
        }
        const prepared = await previewLibrarySong(full, current)
        if (!prepared.length) {
          if (current()) toast('No slides available for this song.', 'warning')
          return
        }
        const state = usePresentationStore.getState()
        if (
          request !== songPreviewRequest.current ||
          state.transientPreviewSlides !== prepared ||
          state.activeSlideId !== prepared[0].id
        )
          return
        setActiveLibraryTab('songs')
        setCenterPaneTab('slides')
        clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
        setPreviewSong(full)
        setPreviewSlideDeck(null)
        setPreviewTitle('')
        if (takeLive) presentPreview()
        void window.api.songs.logRecentUsage(full.id)
      } catch {
        if (current()) toast('Could not prepare this song. Try again.', 'danger')
      }
    },
    [
      loadFullSong,
      setCenterPaneTab,
      setPreviewBackgroundMedia,
      setActiveLibraryTab,
      toast,
      presentPreview
    ]
  )

  const handlePreviewScripture = useCallback(
    (title: string, scriptureSlides: ProjectSlide[]): void => {
      const presentation = usePresentationStore.getState()
      const alreadyPreviewing =
        presentation.transientPreviewSlides === scriptureSlides ||
        (presentation.transientPreviewSlides.length === 0 && scriptureSlides.length === 0)

      if (scriptureSlides.length === 0) {
        if (!alreadyPreviewing) {
          usePresentationStore.getState().setTransientPreviewSlides(scriptureSlides)
        }
        setPreviewTitle(title)
        return
      }

      clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewTitle(title)
      const currentActiveId = presentation.activeSlideId
      const isAlreadyPreviewed =
        !scriptureSlides[0]?.scripture?.suggestionId &&
        scriptureSlides.some((slide) => slide.id === currentActiveId)
      const sourceRevision =
        scriptureSlides.length > 0
          ? scriptureSlides.map((slide) => slide.id).join(':')
          : `empty:${title}`
      previewScriptureSlides(title, scriptureSlides, `scripture:${title}`, sourceRevision)
      if (isAlreadyPreviewed) {
        usePresentationStore.getState().setActiveSlideId(currentActiveId)
      } else if (scriptureSlides.length > 0) {
        usePresentationStore.getState().setActiveSlideId(scriptureSlides[0]?.id || '')
      }

      const activeItem = items.find((it) => it.id === activeServiceId)
      const storeSelection = {
        translationId: primaryTranslationId || selectedScripture.translationId || '',
        segments: selectedScripture.segments
      }
      const agendaSelection =
        activeItem &&
        agendaScriptureSelection(
          activeItem,
          getSlidesForItem(activeItem.id),
          useScriptureStore.getState().books,
          primaryTranslationId
        )
      const isViewingActiveServiceScripture =
        activeItem &&
        activeItem.type === 'scripture' &&
        agendaSelection &&
        storeSelection.segments.length > 0 &&
        scriptureSelectionsMatch(agendaSelection, storeSelection)

      if (!isViewingActiveServiceScripture) {
        setActiveServiceId('')
      }
    },
    [
      items,
      activeServiceId,
      selectedScripture,
      primaryTranslationId,
      setActiveServiceId,
      setPreviewBackgroundMedia
    ]
  )

  const addSuggestion = useCallback(
    (title: string, slides: ProjectSlide[], selection: ScriptureSelection) => {
      handleAddScriptureToFlow(title, slides, selection, 'never')
    },
    [handleAddScriptureToFlow]
  )
  const handleAcceptSuggestion = useCallback(
    (card: HydratedSuggestion) => {
      // A preview click must never become a live take while the verse is loading.
      const mayTakeLive = (): boolean =>
        canTakeSuggestionLive(
          card,
          useSettingsStore.getState().presentationMode,
          useOutputStore.getState().isFrozen
        )
      const requestedLive = mayTakeLive()
      const before = usePresentationStore.getState()
      const planCurrent = capturePlanGuard()
      const version = scriptureNavigationVersion()
      const request = ++songPreviewRequest.current
      const agenda = useServiceFlowStore.getState()
      const mode = useOutputStore.getState().outputMode
      void useLiveSuggestionStore.getState().acceptCard(
        card,
        (title, slides, selection) => {
          openScriptureViewer(selection, slides)
          handlePreviewScripture(title, slides)
          setActiveServiceId('')
          if (requestedLive && mayTakeLive() && slides.length > 0 && slides[0]) {
            presentClickedSlide(slides, slides[0].id, '')
          }
        },
        addSuggestion,
        () => {
          const current = usePresentationStore.getState()
          const flow = useServiceFlowStore.getState()
          return (
            planCurrent() &&
            request === songPreviewRequest.current &&
            version === scriptureNavigationVersion() &&
            current.liveSlideId === before.liveSlideId &&
            current.liveSlides === before.liveSlides &&
            current.liveTakenFrom === before.liveTakenFrom &&
            current.activeSlideId === before.activeSlideId &&
            current.transientPreviewSlides === before.transientPreviewSlides &&
            flow.activeId === agenda.activeId &&
            mode === useOutputStore.getState().outputMode
          )
        }
      )
    },
    [
      handlePreviewScripture,
      capturePlanGuard,
      addSuggestion,
      presentClickedSlide,
      openScriptureViewer,
      setActiveServiceId
    ]
  )

  const handleAddSuggestionToAgenda = useCallback(
    (card: HydratedSuggestion) => {
      void useLiveSuggestionStore
        .getState()
        .addCardToAgenda(card, addSuggestion, capturePlanGuard())
    },
    [addSuggestion, capturePlanGuard]
  )

  const handleEditSlideDeck = useCallback((deck: SlideInfo): void => {
    void openSlideDeckDocumentFromLibrary(deck)
  }, [])

  const handleConvertToNative = useCallback(
    async (deck: SlideInfo): Promise<void> => {
      if (
        !window.confirm(
          `This slide deck will be converted into a native VersAI slide deck. Slide visuals are kept as backgrounds so you can edit text. Continue?`
        )
      ) {
        return
      }
      const store = useDocumentWorkspaceStore.getState()
      const sessionId = store.findSessionByResource({ kind: 'slide-deck', resourceId: deck.id })
      await convertSlideDeckToNative(deck, { sessionId, toast })
    },
    [toast]
  )

  const handlePreviewSlideDeck = useCallback(
    (deck: SlideInfo): void => {
      clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      setPreviewSong(null)
      setPreviewSlideDeck(deck)
      setPreviewTitle('')

      revealViewerTab()
      previewLibrarySlideDeck(deck)
      setActiveLibraryTab('songs')
      setCenterPaneTab('slides')
    },
    [setCenterPaneTab, setPreviewBackgroundMedia, setActiveLibraryTab]
  )

  const handleDoubleClickMedia = useCallback(
    (filePath: string): void => {
      if (
        isBuiltInBackground(filePath) ||
        resolveMediaTypeForBackgroundPath(filePath) === 'background'
      ) {
        presentMediaBackgroundOnly(filePath)
        toast('Live background updated', 'success')
        return
      }
      // Align preview + live so one shared clock drives program (no dual playback)
      setActiveLibraryTab('songs')
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      presentMediaHotTake(filePath)
      toast(`Presenting media live`, 'success')
    },
    [setActiveLibraryTab, toast, presentMediaHotTake, presentMediaBackgroundOnly]
  )

  const handleDeleteSong = useCallback(
    async (id: string): Promise<void> => {
      const { deleteSong } = useSongStore.getState()
      const success = await deleteSong(id)
      if (success) {
        toast('Song deleted successfully', 'success')
        const store = useDocumentWorkspaceStore.getState()
        for (const session of Object.values(store.sessions)) {
          if (session.kind === 'song' && session.resourceRef.resourceId === id) {
            finalizeDocumentSessionClose(session.id, 'discarded')
          }
        }
        if (previewSong?.id === id) {
          setPreviewSong(null)
          clearTransientPreviewSlides()
          setActiveSlideId('')
        }
      } else {
        toast('Failed to delete song', 'danger')
      }
    },
    [previewSong, clearTransientPreviewSlides, setActiveSlideId, toast]
  )

  const handleNewDeckAction = useCallback((): void => {
    setTextEntry({
      title: 'New Slide Deck',
      label: 'Deck title',
      onSubmit: async (title) => {
        const deck = await useSlideStore
          .getState()
          .createSlideDeck(title, createStarterNativeDeckContent({ title, loop: true }))
        if (deck) handleEditSlideDeck(deck)
        else toast('Could not create the slide deck.', 'danger')
      }
    })
  }, [handleEditSlideDeck, toast])
  const handleNewSongAction = useCallback((): void => {
    void openNewSongDocument()
  }, [])

  const { startImport: handleImportSongAction, reviewProps } =
    useSongImport(handlePreviewLibrarySong)

  const handleExportSong = useCallback(
    async (song: SongWithTags): Promise<void> => {
      const full =
        song.lyrics != null ? song : (await window.api.songs.getById(song.id)).data || song
      const filters = [
        { name: 'JSON Song File', extensions: ['json'] },
        { name: 'Text Lyrics File', extensions: ['txt'] },
        { name: 'ChordPro File', extensions: ['chordpro', 'pro', 'cho'] },
        { name: 'OpenSong XML', extensions: ['xml'] },
        { name: 'OpenLyrics', extensions: ['openlyrics'] }
      ]

      const selectRes = await window.api.fs.selectSavePath({
        title: 'Export Song',
        defaultPath: `${full.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}`,
        filters
      })

      if (!selectRes.success || !selectRes.data) {
        return
      }

      const savePath = selectRes.data
      const format = formatFromExtension(savePath)

      // Structure-aware export: always pull the canonical structure for chord/meta round-trip.
      const structureRes = await window.api.songs.getStructure(full.id)
      const structure =
        structureRes.success && structureRes.data
          ? structureRes.data
          : (await import('../../shared/songModel')).buildPersistedStructureFromLyrics({
              songId: full.id,
              lyrics: full.lyrics,
              verseArrangement: full.verseArrangement
            })

      const exportInput = {
        title: full.title,
        artist: full.artist,
        composer: full.composer,
        tagNames: full.tags.map((t) => t.name),
        structure,
        projectedLyrics: structure.version.projectedLyrics ?? full.lyrics ?? null,
        projectedVerseArrangement:
          structure.version.projectedVerseArrangement ?? full.verseArrangement ?? null
      }
      const { content, report } = exportSong(format, exportInput)

      const writeAndToast = async (): Promise<void> => {
        const writeRes = await window.api.fs.writeFile(savePath, content)
        if (writeRes.success) {
          toast(`Song exported successfully to ${savePath.split(/[/\\]/).pop()}`, 'success')
        } else {
          toast(`Export failed: ${writeRes.error?.message || 'Unknown error'}`, 'danger')
        }
      }

      if (report.items.length > 0) {
        setExportDegradationDialog({
          isOpen: true,
          report,
          targetName: savePath.split(/[/\\]/).pop() ?? format,
          onConfirm: async () => {
            setExportDegradationDialog({
              isOpen: false,
              report: null,
              targetName: ''
            })
            await writeAndToast()
          }
        })
        return
      }
      await writeAndToast()
    },
    [toast]
  )

  const navigateHistory = useCallback(
    (direction: 'undo' | 'redo'): void => {
      const before = useServiceFlowStore.getState()
      before[direction]()
      const after = useServiceFlowStore.getState()
      if (before === after) return
      setHasUnsavedChanges(true)
      if (before.activeId !== after.activeId) {
        clearTransientPreviewSlides()
        setActiveSlideId(after.slidesByItemId[after.activeId]?.[0]?.id ?? '')
        const selected = after.items.find((item) => item.id === after.activeId)
        if (selected?.type === 'media') setPreviewBackgroundMedia(selected.filePath ?? '')
        else clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      }
    },
    [clearTransientPreviewSlides, setActiveSlideId, setPreviewBackgroundMedia]
  )
  const undo = useCallback(() => navigateHistory('undo'), [navigateHistory])
  const redo = useCallback(() => navigateHistory('redo'), [navigateHistory])

  const handleRemoveItem = (id: string): void => {
    const itemToRemove = items.find((item) => item.id === id)
    if (!itemToRemove) return
    const filtered = items.filter((item) => item.id !== id)
    setItems(filtered)
    setHasUnsavedChanges(true)
    toast(`Removed "${itemToRemove.title}" from Agenda`, 'warning')

    if (activeServiceId === id) {
      if (filtered.length > 0) {
        const deletedIndex = items.findIndex((item) => item.id === id)
        const nextActiveIndex = Math.min(deletedIndex, filtered.length - 1)
        handleSelectService(filtered[nextActiveIndex].id)
      } else {
        setActiveServiceId('')
        clearTransientPreviewSlides()
        setActiveSlideId('')
      }
    }
  }

  const handleDuplicateItem = (id: string): void => {
    const targetItem = items.find((item) => item.id === id)
    if (!targetItem) return

    const newId = `${targetItem.type}-${Date.now()}`
    const newItem: ProjectItem = {
      ...targetItem,
      id: newId,
      title: `${targetItem.title} (Copy)`,
      isActive: false
    }

    const targetSlides = getSlidesForItem(id)
    const copies = targetSlides.map((slide, index) => ({
      ...slide,
      id: `${newId}-${index + 1}`
    }))

    const index = items.findIndex((item) => item.id === id)
    const newItems = [...items]
    newItems.splice(index + 1, 0, newItem)

    commitDraft({
      items: newItems,
      slidesByItemId: { ...slidesByItemId, [newId]: copies },
      activeId: activeServiceId
    })
    setHasUnsavedChanges(true)
    toast(`Duplicated "${targetItem.title}"`, 'success')
  }

  const handleRenameItem = (id: string, newTitle: string): void => {
    const updated = items.map((item) => {
      if (item.id === id) {
        return { ...item, title: newTitle }
      }
      return item
    })
    setItems(updated)
    setHasUnsavedChanges(true)
    toast(`Renamed item to "${newTitle}"`, 'success')
  }

  const handleMoveUp = (id: string): void => {
    const index = items.findIndex((item) => item.id === id)
    if (index <= 0) return
    const newItems = [...items]
    const temp = newItems[index]
    newItems[index] = newItems[index - 1]
    newItems[index - 1] = temp
    setItems(newItems)
    setHasUnsavedChanges(true)
  }

  const handleMoveDown = (id: string): void => {
    const index = items.findIndex((item) => item.id === id)
    if (index === -1 || index >= items.length - 1) return
    const newItems = [...items]
    const temp = newItems[index]
    newItems[index] = newItems[index + 1]
    newItems[index + 1] = temp
    setItems(newItems)
    setHasUnsavedChanges(true)
  }

  const handleOpenEditNotes = (id: string): void => {
    const targetItem = items.find((item) => item.id === id)
    if (!targetItem) return
    setNoteEditingItemId(id)
    setNoteText(targetItem.notes || '')
  }

  const handleSaveNotes = (): void => {
    if (!noteEditingItemId) return
    const updated = items.map((item) => {
      if (item.id === noteEditingItemId) {
        return { ...item, notes: noteText }
      }
      return item
    })
    setItems(updated)
    setHasUnsavedChanges(true)
    setNoteEditingItemId(null)
    toast('Saved notes for agenda item', 'success')
  }

  const handleConfirmClearAll = (): void => {
    commitDraft({ items: [], slidesByItemId: {}, activeId: '' }, true)
    setActiveServiceId('')
    clearTransientPreviewSlides()
    setActiveSlideId('')
    setIsClearAllModalOpen(false)
    setHasUnsavedChanges(true)
    toast('Cleared all items from the Agenda', 'info')
  }

  // A native picker or async read can finish after a close decision starts.
  const handleProjectOpenSuccess = useCallback(
    (projectData: ProjectData): void => {
      if (decidingClose.current) return
      setActiveProject(projectData.metadata)
      addRecentProject(projectData.metadata)
      loadDraft({
        items: migrateScriptureProjectItems(projectData.items),
        slidesByItemId: projectData.slidesData,
        activeId: projectData.items[0]?.id ?? ''
      })

      if (projectData.items.length > 0) {
        const firstItemId = projectData.items[0].id
        setActiveServiceId(firstItemId)

        const firstItemSlides = projectData.slidesData[firstItemId] || []
        const firstSlideId = firstItemSlides[0]?.id || ''
        clearTransientPreviewSlides()
        setActiveSlideId(firstSlideId)
      } else {
        setActiveServiceId('')
        clearTransientPreviewSlides()
        setActiveSlideId('')
      }

      const loaded = useServiceFlowStore.getState()
      setSavedDraft({ items: loaded.items, slidesByItemId: loaded.slidesByItemId })
      setHasUnsavedChanges(false)
      requestEditorFocusOnProjectOpen(
        dockviewControllerRef.current,
        pendingFocusEditorRef,
        setWorkspaceActivePanelId
      )
    },
    [
      addRecentProject,
      setActiveProject,
      loadDraft,
      setActiveServiceId,
      clearTransientPreviewSlides,
      setActiveSlideId
    ]
  )

  const openPlanFile = useCallback(
    async (path: string): Promise<boolean | null> => {
      if (decidingClose.current) return null
      const generation = planOpenGeneration.current
      const result = await window.api.project.open(path)
      if (generation !== planOpenGeneration.current || decidingClose.current) return null
      if (!result.success || !result.data) {
        toast(result.error?.message || 'Failed to open plan', 'danger')
        return false
      }
      handleProjectOpenSuccess(result.data)
      toast(`Opened plan: ${result.data.metadata.name}`, 'success', {
        replacementKey: 'plan-status'
      })
      setIsLaunchModalOpen(false)
      return true
    },
    [handleProjectOpenSuccess, toast]
  )

  const handleOpenPlan = useCallback((): void => {
    if (decidingClose.current) return
    const generation = planOpenGeneration.current
    void window.api.fs.selectFile([{ name: 'VersAI Plan', extensions: ['json'] }]).then((res) => {
      if (generation === planOpenGeneration.current && res.success && res.data)
        return openPlanFile(res.data)
      return false
    })
  }, [openPlanFile])

  useEffect(() => {
    if (!isNewProjectModalOpen) return
    let cancelled = false
    void (async () => {
      const configured = defaultLocation?.trim()
      if (configured) {
        if (!cancelled) setNewProjectPath((prev) => prev || configured)
        return
      }
      const res = await window.api?.project?.getDefaultDirectory?.()
      if (!cancelled && res?.success && res.data) {
        setNewProjectPath((prev) => prev || res.data || '')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isNewProjectModalOpen, defaultLocation])

  const handleNewProjectNameChange = useCallback((name: string): void => {
    setNewProjectName(name)
    if (name.trim()) {
      setNewProjectError('')
    }
  }, [])

  const handleBrowseProjectDirectory = useCallback((): void => {
    void (async () => {
      const res = await window.api.fs.selectDirectory()
      if (res.success && res.data) {
        setNewProjectPath(res.data)
        setNewProjectError('')
      }
    })()
  }, [])

  const handleCreateProject = useCallback((): void => {
    if (decidingClose.current) return
    const generation = planOpenGeneration.current
    void (async () => {
      if (!newProjectName.trim()) {
        setNewProjectError('Plan name is required')
        return
      }
      if (!newProjectPath.trim()) {
        setNewProjectError('Choose a folder for the plan')
        return
      }
      const selectedTemplate = [...PRESET_TEMPLATES, ...customTemplates].find(
        (t) => t.id === newProjectTemplateId
      )

      let initialItems: ProjectItem[] | undefined
      let initialSlidesData: Record<string, ProjectSlide[]> | undefined

      if (selectedTemplate && selectedTemplate.items.length > 0) {
        const settings = useSettingsStore.getState()
        const expanded = await expandServiceTemplateWithDisplayFit(selectedTemplate, {
          templates: settings.displayTemplates,
          assignments: settings.displayTemplateAssignments,
          defaultPresentationFont: settings.defaultPresentationFont
        })
        initialItems = expanded.items
        initialSlidesData = expanded.slidesByItemId
      }

      if (generation !== planOpenGeneration.current) return
      const res = await window.api.project.create(
        newProjectName,
        newProjectPath,
        initialItems,
        initialSlidesData
      )
      if (generation !== planOpenGeneration.current) {
        if (res.success && res.data) {
          addRecentProject(res.data.metadata)
          toast('New plan saved in recent plans. Your current agenda is still open.', 'info')
          setIsNewProjectModalOpen(false)
        }
        return
      }
      if (res.success && res.data) {
        handleProjectOpenSuccess(res.data)
        toast(`Created plan: ${res.data.metadata.name}`, 'success', {
          replacementKey: 'plan-status'
        })
        setIsNewProjectModalOpen(false)
        setIsLaunchModalOpen(false)
        setNewProjectName('')
        setNewProjectPath('')
        setNewProjectError('')
        setNewProjectTemplateId('blank')
      } else {
        setNewProjectError(res.error?.message || 'Failed to create plan')
      }
    })()
  }, [
    newProjectName,
    newProjectPath,
    newProjectTemplateId,
    customTemplates,
    addRecentProject,
    handleProjectOpenSuccess,
    toast
  ])

  const handleCloseNewProjectDialog = useCallback((): void => {
    setIsNewProjectModalOpen(false)
    setNewProjectName('')
    setNewProjectPath('')
    setNewProjectError('')
  }, [])

  const handleOpenRecent = useCallback(
    async (project: ProjectMetadata): Promise<boolean> => {
      const opened = await openPlanFile(project.path)
      if (opened !== false) return opened === true
      void updateSettings({ recentProjects: recentProjects.filter((p) => p.path !== project.path) })
      return false
    },
    [openPlanFile, recentProjects, updateSettings]
  )

  const savingPlan = useRef(false)
  const saveCurrentPlan = useCallback(async (): Promise<boolean> => {
    if (savingPlan.current) {
      toast('Saving the current plan…', 'info', { replacementKey: 'plan-status' })
      return false
    }
    const snapshot = useServiceFlowStore.getState()
    savingPlan.current = true
    try {
      const res = await window.api.project.save(
        activeProject,
        snapshot.items,
        snapshot.slidesByItemId
      )
      if (!res.success || !res.data) {
        if (res.error?.message !== 'Save canceled')
          toast(res.error?.message || 'Failed to save plan', 'danger')
        return false
      }
      addRecentProject(res.data)
      if (currentPlan.current !== activeProject) return false
      const latest = useServiceFlowStore.getState()
      const edited =
        latest.items !== snapshot.items || latest.slidesByItemId !== snapshot.slidesByItemId
      // Exit must re-check the committed plan before answering Electron.
      flushSync(() => {
        setSavedDraft({ items: snapshot.items, slidesByItemId: snapshot.slidesByItemId })
        setActiveProject(res.data!)
        setHasUnsavedChanges(edited)
      })
      toast(
        edited ? 'Plan saved. Save again to include newer edits.' : 'Plan saved',
        edited ? 'info' : 'success',
        { replacementKey: 'plan-status' }
      )
      return !edited
    } catch {
      toast('Could not save this plan. Your edits are still open.', 'danger')
      return false
    } finally {
      savingPlan.current = false
    }
  }, [activeProject, addRecentProject, setActiveProject, toast])
  const handleSavePlan = useCallback((): void => {
    void saveCurrentPlan()
  }, [saveCurrentPlan])
  const exit = useOperatorExit({
    planDirty,
    savePlan: saveCurrentPlan,
    blocked: () =>
      Boolean(
        crashRecoveryDialog.isOpen ||
        documentCloseResolverRef.current ||
        savingPlan.current ||
        editorSavePending()
      )
  })

  const closeDecisionOpen = exit.dialog.isOpen || unsavedChangesDialog.isOpen
  useLayoutEffect(() => {
    decidingClose.current = closeDecisionOpen || crashRecoveryDialog.isOpen
    if (closeDecisionOpen) {
      planOpenGeneration.current++
    }
  }, [closeDecisionOpen, crashRecoveryDialog.isOpen])

  const handleApplyTemplate = useCallback(
    (templateId: string): void => {
      void (async () => {
        const selectedTemplate = [...PRESET_TEMPLATES, ...customTemplates].find(
          (t) => t.id === templateId
        )
        if (!selectedTemplate) return

        const generation = planOpenGeneration.current
        const before = useServiceFlowStore.getState()
        const settings = useSettingsStore.getState()
        const { items: newItems, slidesByItemId: newSlidesByItemId } =
          await expandServiceTemplateWithDisplayFit(selectedTemplate, {
            templates: settings.displayTemplates,
            assignments: settings.displayTemplateAssignments,
            defaultPresentationFont: settings.defaultPresentationFont
          })
        const current = useServiceFlowStore.getState()
        if (
          generation !== planOpenGeneration.current ||
          current.items !== before.items ||
          current.slidesByItemId !== before.slidesByItemId
        ) {
          toast('Agenda changed while preparing the template. Try again.', 'warning')
          return
        }
        commitDraft(
          {
            items: newItems,
            slidesByItemId: newSlidesByItemId,
            activeId: newItems[0]?.id ?? ''
          },
          true
        )

        if (newItems.length > 0) {
          const firstItemId = newItems[0].id
          setActiveServiceId(firstItemId)
          const firstItemSlides = newSlidesByItemId[firstItemId] || []
          clearTransientPreviewSlides()
          setActiveSlideId(firstItemSlides[0]?.id || '')
        } else {
          setActiveServiceId('')
          clearTransientPreviewSlides()
          setActiveSlideId('')
        }

        setHasUnsavedChanges(true)
        setIsTemplateModalOpen(false)
        toast(`Applied template: ${selectedTemplate.name}`, 'success')
      })()
    },
    [
      customTemplates,
      commitDraft,
      setActiveServiceId,
      clearTransientPreviewSlides,
      setActiveSlideId,
      setHasUnsavedChanges,
      toast
    ]
  )

  const handleSaveTemplateSubmit = useCallback((): void => {
    if (!newTemplateName.trim()) {
      toast('Template name is required', 'warning')
      return
    }

    const itemsSpec = items.map((item) => {
      const itemSlides = getSlidesForItem(item.id)
      return {
        title: item.title,
        type: item.type,
        scriptureSelection:
          agendaScriptureSelection(
            item,
            itemSlides,
            useScriptureStore.getState().books,
            useSettingsStore.getState().primaryTranslationId
          ) ?? undefined,
        slides: itemSlides.map((slide) => slide.text)
      }
    })

    const newTemplate: ServiceTemplate = {
      id: `template-${Date.now()}`,
      name: newTemplateName.trim(),
      description: newTemplateDesc.trim() || 'Custom Agenda layout template.',
      items: itemsSpec,
      isCustom: true
    }

    const currentTemplates = customTemplates || []
    updateSettings({
      customTemplates: [...currentTemplates, newTemplate]
    })
      .then(() => {
        setIsSaveTemplateModalOpen(false)
        setNewTemplateName('')
        setNewTemplateDesc('')
        toast(`Saved template "${newTemplate.name}" successfully!`, 'success')
      })
      .catch((err) => {
        toast(err?.message || 'Failed to save template', 'danger')
      })
  }, [
    newTemplateName,
    newTemplateDesc,
    items,
    customTemplates,
    updateSettings,
    setIsSaveTemplateModalOpen,
    toast
  ])

  // Global search — songs, media, decks, agenda, recents (scripture has its own bar)
  const runWorkspaceSearch = useCallback(
    async (query: string): Promise<GlobalSearchResult[]> => {
      // Indexed song/media hits carry the matched record, including files
      // outside the current folder. Only deck searches need a warm library.
      const { filter } = parseSearchQuery(query)
      const decks = useSlideStore.getState()
      if ((filter === 'all' || filter === 'slide') && !decks.slidesList.length)
        await decks.fetchSlides()
      const songState = useSongStore.getState()
      const slideState = useSlideStore.getState()
      const mediaState = useMediaStore.getState()

      const timer = startPerfTimer()
      const results = await runGlobalSearch(
        {
          query,
          songs: songState.songs,
          slideDecks: slideState.slidesList,
          agendaItems: items.map((it) => ({ id: it.id, title: it.title, type: it.type })),
          agendaSlides: useServiceFlowStore.getState().slidesByItemId,
          recentSongs: songState.recentSongs,
          recentMedia: mediaState.recentUploads,
          usage: buildUsageSignals({
            songs: songState.songs,
            recentSongs: songState.recentSongs,
            mostUsedSongs: songState.mostUsedSongs,
            recentMedia: mediaState.recentUsed.length
              ? mediaState.recentUsed
              : mediaState.recentUploads,
            mostUsedMedia: mediaState.mostUsed,
            favoriteMediaIds: mediaState.favoriteMedia.map((m) => m.id)
          }),
          perSourceLimit: 5
        },
        {
          searchMedia: async (q, limit) => {
            const res = await window.api.media.search(q, limit)
            return res.success && res.data ? res.data : []
          },
          searchSongs: async (q, limit) => {
            const res = await window.api.songs.search(q, limit)
            return res.success && res.data ? res.data : []
          }
        }
      )
      logPerfMs('search_ms', timer.end(), {
        queryLength: query.length,
        resultCount: results.length
      })
      return results
    },
    [items]
  )

  const openMediaFromSearch = useCallback(
    (filePath: string) => {
      const mediaType = resolveMediaTypeForBackgroundPath(filePath)
      const asBackground =
        mediaType === 'background' || isNeatConfigName(filePath) || !isPlayableMediaPath(filePath)

      setPreviewBackgroundMedia(filePath)

      if (asBackground) {
        const label =
          [...useMediaStore.getState().mediaList, ...useMediaStore.getState().recentUploads].find(
            (m) =>
              m.filePath.replace(/\\/g, '/').toLowerCase() ===
              filePath.replace(/\\/g, '/').toLowerCase()
          )?.title ||
          filePath.replace(/\\/g, '/').split('/').pop()?.split('.').shift() ||
          filePath
        toast(`Background set to "${label}"`, 'success')
        return
      }

      // Foreground media — Media Preview without inventing overlay text
      setActiveLibraryTab('songs')
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewTitle('')
      clearTransientPreviewSlides()
      setActiveSlideId('')
      setActiveServiceId('')
      setCenterPaneTab('slides')
    },
    [
      setActiveLibraryTab,
      setPreviewBackgroundMedia,
      clearTransientPreviewSlides,
      setActiveSlideId,
      setActiveServiceId,
      setCenterPaneTab,
      toast
    ]
  )

  const handleGlobalSearchAction = useCallback(
    (result: GlobalSearchResult, action: SearchResultAction) => {
      const resolveSong = (): SongWithTags | null => {
        const id = result.songId
        if (!id) return null
        return useSongStore.getState().songs.find((s) => s.id === id) ?? result.song ?? null
      }

      const resolveMedia = (): MediaInfo | null => {
        if (result.mediaId) {
          const { mediaList, recentUploads } = useMediaStore.getState()
          return (
            [...mediaList, ...recentUploads].find((m) => m.id === result.mediaId) ??
            result.media ??
            null
          )
        }
        if (result.mediaPath) {
          const { mediaList, recentUploads } = useMediaStore.getState()
          const norm = result.mediaPath.replace(/\\/g, '/').toLowerCase()
          return (
            [...mediaList, ...recentUploads].find(
              (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
            ) || null
          )
        }
        return null
      }

      const resolveDeck = (): SlideInfo | null => {
        if (!result.slideDeckId) return null
        return useSlideStore.getState().slidesList.find((d) => d.id === result.slideDeckId) || null
      }

      const previewContent = (takeLive = false): void => {
        if (result.songId && (result.type === 'song' || result.recentKind === 'song')) {
          const song = resolveSong()
          if (song) void handlePreviewLibrarySong(song, takeLive)
          else toast('Song not found in library', 'warning')
          return
        }
        ++songPreviewRequest.current
        if ((result.type === 'media' || result.recentKind === 'media') && result.mediaPath) {
          openMediaFromSearch(result.mediaPath)
        } else if (result.type === 'slideDeck') {
          const deck = resolveDeck()
          if (!deck) {
            toast('Slide deck not found', 'warning')
            return
          }
          handlePreviewSlideDeck(deck)
        } else if ((result.type === 'agenda' || result.type === 'agendaSlide') && result.itemId) {
          const item = items.find((item) => item.id === result.itemId)
          const slides = getSlidesForItem(result.itemId)
          if (
            !item ||
            (item.type === 'media' && !item.filePath) ||
            (result.slideId && !slides.some((s) => s.id === result.slideId)) ||
            (takeLive && item.type !== 'media' && !slides.length)
          ) {
            toast('This agenda selection is no longer available.', 'warning')
            return
          }
          handleSelectService(result.itemId)
          if (result.slideId) setActiveSlideId(result.slideId)
        } else return
        if (takeLive) presentPreview()
      }

      const addContent = (): void => {
        if (result.type === 'song' || (result.type === 'recent' && result.recentKind === 'song')) {
          const song = resolveSong()
          if (song) handleAddSongToFlow(song)
          else toast('Song not found in library', 'warning')
          return
        }
        if (
          result.type === 'media' ||
          (result.type === 'recent' && result.recentKind === 'media')
        ) {
          const media = resolveMedia()
          if (media) handleAddMediaToFlow(media)
          else toast('Media not found in library', 'warning')
          return
        }
        if (result.type === 'slideDeck') {
          const deck = resolveDeck()
          if (deck) handleAddSlideDeckToFlow(deck)
          else toast('Slide deck not found', 'warning')
          return
        }
        if (result.type === 'agenda' || result.type === 'agendaSlide') {
          toast('That item is already in the Agenda', 'info')
          return
        }
        toast('Cannot add this result to the Agenda', 'warning')
      }

      const editContent = (): void => {
        if (result.type === 'song' || (result.type === 'recent' && result.recentKind === 'song')) {
          const song = resolveSong()
          if (!song) {
            toast('Song not found in library', 'warning')
            return
          }
          void openSongDocumentFromLibrary(song)
          return
        }
        if (result.type === 'agenda' || result.type === 'agendaSlide') {
          if (result.itemId) {
            handleSelectService(result.itemId)
            if (result.slideId) setActiveSlideId(result.slideId)
          }
          return
        }
        if (result.type === 'slideDeck') {
          const deck = resolveDeck()
          if (deck) handleEditSlideDeck(deck)
          else toast('Slide deck not found', 'warning')
          return
        }
        toast('Nothing to edit for this result', 'info')
      }

      // A command row has no content target. Only an explicit live chord can take the preview.
      if (result.type === 'action') {
        if (result.actionId === 'new-song') handleNewSongAction()
        else if (result.actionId === 'themes') setThemesOpen(true)
        else if (result.actionId === 'scripture-format') setIsScriptureStyleModalOpen(true)
        else if (result.actionId === 'editor-viewer' || result.actionId === 'live-transcript')
          handleSelectWorkspacePanel(result.actionId)
        else if (result.actionId === 'new-slide-deck') handleNewDeckAction()
        else if (result.actionId === 'go-live' && action === 'goLive') presentPreview()
        else if (result.actionId === 'go-live')
          toast('Press Shift+Enter on Go Live to present the current preview.', 'info')
        else toast('Choose a content result and use the shortcut shown.', 'info')
        return
      }

      switch (action) {
        case 'preview':
          previewContent()
          break
        case 'goLive':
          previewContent(true)
          break
        case 'add':
          addContent()
          break
        case 'edit':
          editContent()
          break
        default:
          previewContent()
      }
    },
    [
      items,
      handleSelectWorkspacePanel,
      handleNewDeckAction,
      handleNewSongAction,
      handleEditSlideDeck,
      handlePreviewLibrarySong,
      openMediaFromSearch,
      handlePreviewSlideDeck,
      handleSelectService,
      handleAddSongToFlow,
      handleAddMediaToFlow,
      handleAddSlideDeckToFlow,
      setActiveSlideId,
      toast,
      presentPreview
    ]
  )

  // Keep click path as preview without circular dep issues
  const onSearchSelect = useCallback(
    (result: GlobalSearchResult) => {
      handleGlobalSearchAction(result, 'preview')
    },
    [handleGlobalSearchAction]
  )

  useGlobalKeyboardShortcuts({
    closeDecisionOpen,
    undo,
    redo,
    nextSlide,
    prevSlide,
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear: handleClearLive,
    setOutputMode,
    toggleFreeze: handleToggleFreeze,
    shortcuts,
    isSearchFocused,
    searchQuery,
    searchInputRef,
    setIsSearchFocused,
    setSearchQuery,
    setHasUnsavedChanges,
    toast,
    handleSavePlan,
    presentPreview,
    nextPreviewSlide,
    prevPreviewSlide,
    slides: previewSlides,
    setActiveSlideId,
    onFocusWorkspacePanel: handleSelectWorkspacePanel,
    onToggleOutputPreview: handleToggleOutput,
    onToggleEditorFocus: handleToggleEditorFocus,
    onMaximizeActiveWorkspacePanel: handleMaximizeActiveWorkspacePanel,
    onCycleWorkspacePanel: () => undefined,
    workspacePresentPanelIds,
    workspaceActivePanelId
  })

  useAppBoot({
    fetchInstalled,
    activeProjectId: activeProject?.id,
    onProjectOpenSuccess: handleProjectOpenSuccess,
    planGeneration,
    setItems,
    setHasUnsavedChanges,
    setActiveProject,
    setCrashRecoveryDialog,
    setIsLaunchModalOpen,
    setIsNewProjectModalOpen,
    setIsOpeningProject,
    toast
  })

  const checkingUpdate = useRef(false)
  const checkUpdates = async (): Promise<void> => {
    if (checkingUpdate.current) return
    checkingUpdate.current = true
    try {
      toast('Checking for updates…', 'info')
      const result = await window.api.app.checkForUpdates()
      if (!result.success || !result.data)
        throw new Error('Could not check for updates. Check your connection and try again.')
      if (result.data.status !== 'available') {
        toast(result.data.releaseNotes ?? 'VersAI is up to date.', 'info')
        return
      }
      if (!window.confirm('Download VersAI ' + result.data.version + '?')) return
      const download = await window.api.app.downloadUpdate()
      if (!download.success) throw new Error('Download failed. Try again later.')
      if (
        !window.confirm(
          'Save your work before restarting. Install the update and restart VersAI now?'
        )
      )
        return
      if (!exit.canRestart())
        throw new Error('Save your plan and editor changes before restarting.')
      const install = await window.api.app.installUpdate()
      if (!install.success)
        throw new Error(install.error?.message || 'Could not install this update.')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not check for updates.', 'danger')
    } finally {
      checkingUpdate.current = false
    }
  }

  useAppMenuActions({
    closeDecisionOpen,
    onCheckUpdates: checkUpdates,
    onOpenHelp: () => setHelpOpen(true),
    onOpenSettings: (row) => {
      setSettingsRow(row)
      setIsSettingsModalOpen(true)
    },
    onNewProject: () => setIsNewProjectModalOpen(true),
    onOpenProject: handleOpenPlan,
    onSaveProject: handleSavePlan
  })

  const agendaItemIds = useMemo(() => items.map((item) => item.id), [items])
  const slideIdsByItem = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(slidesByItemId).map(([itemId, itemSlides]) => [
          itemId,
          itemSlides.map((s) => s.id)
        ])
      ),
    [slidesByItemId]
  )
  const effectiveOutputMode = isBlackout
    ? 'blackout'
    : isLogoOnly
      ? 'logo'
      : isClear
        ? 'clear'
        : 'live'

  useOperatorBusBridge({
    presentPreview,
    nextSlide,
    prevSlide,
    setBlackout,
    setLogoOnly,
    setClear: handleClearLive,
    setOutputMode,
    toggleFreeze: handleToggleFreeze,
    isBlackout,
    isLogoOnly,
    isClear,
    undo,
    redo,
    liveItemId: liveId ?? null,
    liveSlideId: liveSlideId || null,
    previewItemId: activeServiceId ?? null,
    previewSlideId: activeSlideId || null,
    outputMode: effectiveOutputMode,
    agendaItemIds,
    slideIdsByItem
  })

  // Reconcile preview selection when agenda slides change (no slide copy between stores)
  useEffect(() => {
    if (!activeServiceId) return
    if (transientPreviewSlides.length > 0) return

    const agendaSlides = slidesByItemId[activeServiceId] ?? []
    const currentActiveId = usePresentationStore.getState().activeSlideId
    const firstSlideId = agendaSlides[0]?.id || ''
    if (agendaSlides.length === 0) {
      if (currentActiveId) setActiveSlideId('')
      return
    }
    if (!agendaSlides.some((s) => s.id === currentActiveId)) {
      setActiveSlideId(firstSlideId)
    }
  }, [activeServiceId, slidesByItemId, transientPreviewSlides.length, setActiveSlideId])

  function selectLibrary(tab: 'songs' | 'scriptures'): void {
    setActiveLibraryTab(tab)
    if (tab === 'scriptures') {
      revealViewerTab()
      setCenterPaneTab('scriptures')
    } else if (centerPaneTab === 'scriptures') setCenterPaneTab('slides')
  }

  function browseLibrary(tab: 'songs' | 'scriptures'): void {
    setFocusSongAction(tab === 'songs' ? 'search' : null)
    selectLibrary(tab)
    handleSelectWorkspacePanel('library-browser')
  }

  function navigateHelp(action: HelpAction): void {
    setHelpOpen(false)
    if (action === 'camera' || action === 'notices') {
      usePublicControls.getState().open(action)
      return
    }
    const page = helpSettings.find((id) => id === action)
    if (page) {
      setSettingsSection(page)
      setIsSettingsModalOpen(true)
      return
    }
    if (
      action === 'service-review' ||
      action === 'media-browser' ||
      action === 'output-preview' ||
      action === 'live-transcript'
    ) {
      handleSelectWorkspacePanel(action)
      return
    }
    browseLibrary(action === 'scriptures' ? 'scriptures' : 'songs')
    if (action === 'new-song' || action === 'import-song') setFocusSongAction(action)
  }

  function runSongAction(action: SongAction): void {
    if (action === 'new-song') handleNewSongAction()
    else void handleImportSongAction()
  }

  const projectName = activeProject?.name || ''
  useEffect(() => {
    document.title = projectName ? projectName + ' — VersAI' : 'VersAI'
  }, [projectName])
  const temporaryPlanHasWork = !activeProject && (items.length > 0 || hasUnsavedChanges)

  return (
    <>
      <div className="w-full min-w-0 min-h-0 h-screen bg-background text-text-primary flex flex-col overflow-hidden relative">
        {textEntry && <TextEntryDialog request={textEntry} onClose={() => setTextEntry(null)} />}
        {held && !recovery && (
          <Button
            className="fixed bottom-8 left-1/2 z-50 -translate-x-1/2"
            onClick={() => showRecovery(true)}
          >
            Displays on standby · Review
          </Button>
        )}
        {recovery && (
          <Recovery
            screens={screens}
            held={held}
            setHeld={setHeld}
            close={() => showRecovery(false)}
            exportService={() => {
              if (activeProject) {
                showRecovery(false)
                setExportOpen(true)
              } else toast('Save your plan before exporting.', 'info')
            }}
          />
        )}
        <Production />
        {guide && <VolunteerGuide close={() => setGuide(false)} />}
        {helpOpen && (
          <OperatorHelp
            context={
              workspaceActivePanelId === 'library-browser'
                ? activeLibraryTab
                : (workspaceActivePanelId ?? 'workspace')
            }
            onClose={() => setHelpOpen(false)}
            onNavigate={navigateHelp}
          />
        )}
        <TitleBar
          onThemes={() => setThemesOpen(true)}
          onNewDeck={handleNewDeckAction}
          onSongAction={runSongAction}
          onRecovery={() => showRecovery(true)}
          onProduction={usePublicControls.getState().open}
          onGuide={() => setGuide(true)}
          onOpenHelp={() => setHelpOpen(true)}
          projectName={projectName}
          onNewPlan={() => setIsNewProjectModalOpen(true)}
          onOpenPlan={handleOpenPlan}
          onSavePlan={handleSavePlan}
          onCheckPlan={() => setCheckingPlan(true)}
          onOpenService={() => {
            if (hasUnsavedChanges || temporaryPlanHasWork) {
              toast('Save your current plan before opening a portable service.', 'info')
              return
            }
            void window.api.fs
              .selectFile([{ name: 'VersAI service', extensions: ['versai'] }])
              .then((r) => {
                if (r.success && r.data) setPackageFile(r.data)
              })
          }}
          onExportService={() => {
            if (activeProject) setExportOpen(true)
            else toast('Save your plan before exporting.', 'info')
          }}
          onPlanHistory={(mode) => {
            if (!activeProject) {
              toast('Save the plan first using File → Save Plan.', 'info')
              return
            }
            if (savingPlan.current) {
              toast('Wait for the plan to finish saving.', 'info')
              return
            }
            setHistoryMode(mode)
          }}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo()}
          canRedo={canRedo()}
          workspaceMenu={
            <WorkspaceMenu
              presentIds={workspacePresentPanelIds}
              activePanelId={workspaceActivePanelId}
              activeWorkflowPresetId={activeWorkflowPresetId}
              editorFocusActive={editorFocusActive}
              userPresets={workspaceUserPresets}
              outputPreviewVisible={outputPreviewVisible}
              onSelectPanel={handleSelectWorkspacePanel}
              onMaximizeActive={handleMaximizeActiveWorkspacePanel}
              onFloatActive={handleFloatActiveWorkspacePanel}
              onHideActive={handleHideActiveWorkspacePanel}
              onResetLayout={handleResetWorkspaceLayout}
              onApplyBuiltinWorkflowPreset={handleApplyBuiltinWorkflowPreset}
              onToggleEditorFocus={handleToggleEditorFocus}
              onApplyUserWorkflowPreset={handleApplyUserWorkflowPreset}
              onSaveWorkflowPreset={handleSaveWorkflowPreset}
              onToggleOutputPreview={handleToggleOutput}
              shortcuts={shortcuts}
              menuTriggerClassName={TITLE_BAR_MENU_TRIGGER_CLASS}
            />
          }
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          layoutLocked={workspaceLayoutLocked}
          onToggleLayoutLock={() =>
            void updateSettings({ workspaceLayoutLocked: !workspaceLayoutLocked })
          }
          presetName={userBaseline?.name ?? builtinBaseline.title}
          onRestorePreset={handleRestorePreset}
          onToggleTranscript={() => {
            if (!liveTranscriptVisible) void updateSettings({ liveTranscriptVisible: true })
            dockviewControllerRef.current?.toggleTranscript()
          }}
          onOpenAbout={() => {
            setSettingsSection('about')
            setIsSettingsModalOpen(true)
          }}
          onCheckUpdates={checkUpdates}
        />
        <WorkspaceHeader
          hasActiveProject={!!activeProject}
          autosaveStatus={autosaveStatus}
          hasUnsavedChanges={hasUnsavedChanges}
          searchInputRef={searchInputRef}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onSearchFocusChange={setIsSearchFocused}
          onSearch={runWorkspaceSearch}
          onSelectResult={onSearchSelect}
          onResultAction={handleGlobalSearchAction}
          activeLibraryTab={activeLibraryTab}
          onOpenScriptureStyle={() => setIsScriptureStyleModalOpen(true)}
          defaultTransition={defaultTransition}
          defaultTransitionDuration={defaultTransitionDuration}
          onTransitionChange={(t) => updateSettings({ defaultTransition: t })}
          onDurationChange={(ms) => updateSettings({ defaultTransitionDuration: ms })}
          isOutputVisible={outputPreviewVisible}
          onToggleOutput={handleToggleOutput}
          isEditorFocused={editorFocusActive}
          onToggleEditorFocus={handleToggleEditorFocus}
          layoutViewControlsEnabled
          activeWorkflowPresetId={activeWorkflowPresetId}
          workspaceUserPresets={workspaceUserPresets}
          onApplyBuiltinWorkflowPreset={handleApplyBuiltinWorkflowPreset}
          onApplyUserWorkflowPreset={handleApplyUserWorkflowPreset}
          onSaveWorkflowPreset={handleSaveWorkflowPreset}
          onRenameWorkflowPreset={handleRenameWorkflowPreset}
          onReplaceWorkflowPreset={handleReplaceWorkflowPreset}
          onDeleteWorkflowPreset={handleDeleteWorkflowPreset}
          workspacePresentPanelIds={workspacePresentPanelIds}
          workspaceActivePanelId={workspaceActivePanelId}
          onSelectWorkspacePanel={handleSelectWorkspacePanel}
          onMaximizeActiveWorkspacePanel={handleMaximizeActiveWorkspacePanel}
          onFloatActiveWorkspacePanel={handleFloatActiveWorkspacePanel}
          onHideActiveWorkspacePanel={handleHideActiveWorkspacePanel}
          onResetWorkspaceLayout={handleResetWorkspaceLayout}
          isTimerActive={isTimerActive}
          countdownTimeLeft={countdownTimeLeft}
          countdownDurationSec={countdownDurationSec}
          countdownState={countdownState}
          timerPresets={timerPresets}
          onStartTimer={startTimer}
          onStopTimer={stopTimer}
          onResumeTimer={resumeTimer}
          onAddTimerSeconds={addTimerSeconds}
          onSubtractTimerSeconds={subtractTimerSeconds}
          onResetTimer={resetTimer}
          onClearTimer={clearTimer}
          onRemoveTimerPreset={removeTimerPreset}
          onAddTimerPreset={addTimerPreset}
          onNotify={toast}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          theme={theme}
          onThemeChange={setTheme}
          serviceRunStatus={serviceOpenRun?.status ?? null}
          serviceElapsedLabel={formatServiceElapsed(serviceElapsedMs)}
          serviceFallbackNotice={serviceFallbackNotice}
          entitlementRunDeferredNotice={entitlementRunDeferred?.detail ?? null}
          onStartService={handleStartService}
          onOpenProductionPreflight={handleOpenProductionPreflight}
          onEndService={handleEndService}
          onOpenServiceReview={handleOpenServiceReview}
          serviceReviewAvailable={Boolean(
            lastEndedRunId || lastReviewableRun || serviceOpenRun?.status === 'INTERRUPTED'
          )}
          onOpenArchive={handleOpenArchive}
          onDiscardService={handleDiscardService}
          onDismissServiceFallbackNotice={() =>
            useServiceEventStore.getState().clearFallbackNotice()
          }
          onDismissEntitlementRunDeferredNotice={() =>
            useEntitlementStore.getState().setRunDeferred(null)
          }
          recordingActive={recordingActive}
          onOpenRecordingPreflight={handleOpenRecordingPreflight}
          onStopRecording={handleStopRecording}
        />

        {liveDiagnosticsEnabled && audioCaptureEnabled ? <LiveDiagnosticsFeedBridge /> : null}
        <ServiceStartDialog />
        <ProductionPreflightDialog onCheckPlan={() => setCheckingPlan(true)} />
        {checkingPlan && (
          <PlanCheck
            onClose={() => setCheckingPlan(false)}
            onChange={() => {
              setHasUnsavedChanges(true)
              toast('Draft updated. Live unchanged.', 'success')
            }}
          />
        )}

        {/* 2. Main Workspace Layout */}
        <div className="flex flex-1 min-h-0">
          <WorkspaceNavigation
            current={editorFocusActive ? 'editor-focus' : activeWorkflowPresetId}
            onMode={(mode) => {
              if (mode === 'editor-focus') handleToggleEditorFocus()
              else if (editorFocusActive || mode !== activeWorkflowPresetId)
                handleApplyBuiltinWorkflowPreset(mode)
              else if (mode === 'media') handleSelectWorkspacePanel('media-browser')
            }}
            onHelp={() => setHelpOpen(true)}
          />
          <main className="isolate flex-1 min-w-0 min-h-0 flex flex-col p-1 overflow-hidden relative">
            {temporaryPlanHasWork && (
              <Banner
                variant="warning"
                title="Temporary plan"
                data-testid="no-plan-banner"
                className="mb-xs rounded-md border"
                action={
                  <Button type="button" variant="secondary" size="xs" onClick={handleSavePlan}>
                    Save Plan
                  </Button>
                }
              >
                Agenda changes will be lost when you close this workspace.
              </Banner>
            )}
            {settingsHydrated ? (
              <EditorActionsContext.Provider
                value={{
                  song: handleNewSongAction,
                  previewSong: handlePreviewLibrarySong,
                  themes: () => setThemesOpen(true),
                  deck: handleNewDeckAction,
                  focus: handleToggleEditorFocus,
                  focused: editorFocusActive
                }}
              >
                <DockviewWorkspace
                  locked={workspaceLayoutLocked}
                  liveTranscriptVisible={liveTranscriptVisible}
                  layoutSnapshot={workspaceLayout}
                  onLayoutSnapshotChange={handleWorkspaceLayoutSnapshotChange}
                  onControllerReady={handleDockviewControllerReady}
                  onPresenceChange={handleWorkspacePresenceChange}
                  onActivePanelChange={handleWorkspaceActivePanelChange}
                  onBeforeDocumentPanelRemove={requestDocumentPanelRemoval}
                  panels={{
                    'service-flow': (
                      <PanelErrorBoundary
                        area="service"
                        onError={logPanelError}
                        onRemoveItem={
                          activeServiceId
                            ? () => {
                                handleRemoveItem(activeServiceId)
                              }
                            : undefined
                        }
                      >
                        <ServiceFlow
                          onTiming={() => setTimingOpen(true)}
                          onBrowseLibrary={browseLibrary}
                          items={items}
                          activeId={activeServiceId}
                          liveId={liveId}
                          onSelect={handleSelectService}
                          onDoubleClickItem={handleDoubleClickItem}
                          onUndo={undo}
                          onRedo={redo}
                          canUndo={canUndo()}
                          canRedo={canRedo()}
                          onAddItem={addFromToolbar}
                          onDropFiles={addDroppedFiles}
                          onDropUnresolved={() =>
                            toast(
                              'Could not resolve dropped file paths. Try Add Media File… or Add Presentation / Document… instead.',
                              'warning'
                            )
                          }
                          onRemoveItem={handleRemoveItem}
                          onReorder={setItems}
                          onDuplicateItem={handleDuplicateItem}
                          onRenameItem={handleRenameItem}
                          onMoveUp={handleMoveUp}
                          onMoveDown={handleMoveDown}
                          onEditSong={(id) =>
                            setEditingSong(items.find((item) => item.id === id) ?? null)
                          }
                          onEditNotes={handleOpenEditNotes}
                          onClearAll={() => setIsClearAllModalOpen(true)}
                          onApplyTemplate={() => setIsTemplateModalOpen(true)}
                          onSaveTemplate={() => {
                            setNewTemplateName('')
                            setNewTemplateDesc('')
                            setIsSaveTemplateModalOpen(true)
                          }}
                          suggestedSongs={mostUsedSongs.map((s) => ({ id: s.id, title: s.title }))}
                          onAddSuggestedSong={(id) => {
                            const song = useSongStore.getState().songs.find((s) => s.id === id)
                            if (song) handleAddSongToFlow(song)
                          }}
                          isOpeningProject={isOpeningProject}
                        />
                      </PanelErrorBoundary>
                    ),
                    'library-browser': (
                      <PanelErrorBoundary
                        area={activeLibraryTab === 'scriptures' ? 'scripture' : 'database'}
                        onError={logPanelError}
                      >
                        <SongLibraryBrowser
                          capturePlanGuard={capturePlanGuard}
                          onSongAction={runSongAction}
                          focusSongAction={focusSongAction}
                          onActionFocused={clearSongFocus}
                          onSelectSong={handlePreviewLibrarySong}
                          onDoubleClickSong={handleAddSongToFlow}
                          onAddSelectedToFlow={() =>
                            previewSong && handleAddSongToFlow(previewSong)
                          }
                          onAddSongToFlow={handleAddSongToFlow}
                          onDeleteSong={handleDeleteSong}
                          onEditSong={(song) => {
                            void openSongDocumentFromLibrary(song)
                          }}
                          onExportSong={handleExportSong}
                          activeTab={activeLibraryTab}
                          onTabChange={selectLibrary}
                          selectedSongId={previewSong?.id}
                          onPreviewScripture={handlePreviewScripture}
                          onAddScriptureToFlow={handleAddScriptureToFlow}
                          projectId={activeProject?.id}
                        />
                      </PanelErrorBoundary>
                    ),
                    'live-transcript': (
                      <PanelErrorBoundary area="transcription" onError={logPanelError}>
                        <LiveTranscriptPanel
                          separateSuggestions={workspacePresentPanelIds.includes(
                            'scripture-suggestions'
                          )}
                          onShowSuggestions={() =>
                            handleSelectWorkspacePanel('scripture-suggestions')
                          }
                          onAcceptSuggestion={handleAcceptSuggestion}
                          onAddSuggestionToAgenda={handleAddSuggestionToAgenda}
                        />
                      </PanelErrorBoundary>
                    ),
                    'scripture-suggestions': (
                      <PanelErrorBoundary area="transcription" onError={logPanelError}>
                        <ScriptureSuggestionsPanel
                          onShowTranscript={() => handleSelectWorkspacePanel('live-transcript')}
                          onAcceptSuggestion={handleAcceptSuggestion}
                          onAddSuggestionToAgenda={handleAddSuggestionToAgenda}
                        />
                      </PanelErrorBoundary>
                    ),
                    'service-review': (
                      <PanelErrorBoundary area="service" onError={logPanelError}>
                        <ArchiveWorkspace
                          onOpenSettings={(section) => {
                            setSettingsSection(section)
                            setIsSettingsModalOpen(true)
                          }}
                        />
                      </PanelErrorBoundary>
                    ),
                    diagnostics: (
                      <PanelErrorBoundary area="transcription" onError={logPanelError}>
                        <DiagnosticsWorkspacePanel />
                      </PanelErrorBoundary>
                    ),
                    'output-preview': (
                      <PanelErrorBoundary area="displays" onError={logPanelError}>
                        <OutputPreviewColumn onAcceptSuggestion={handleAcceptSuggestion} />
                      </PanelErrorBoundary>
                    ),
                    'editor-viewer': (
                      <PanelErrorBoundary area="editors" onError={logPanelError}>
                        {activeLibraryTab === 'scriptures' ? (
                          <ScriptureViewer
                            key={`${primaryTranslationId ?? ''}-${activeBook?.bookNumber ?? ''}`}
                            onPreviewScripture={handlePreviewScripture}
                            onDoubleClickVerse={(slides, slideId) =>
                              presentClickedSlide(slides, slideId, activeServiceId)
                            }
                            onAddScriptureToFlow={handleAddScriptureToFlow}
                            projectId={activeProject?.id}
                          />
                        ) : isPlayableMediaPath(previewBackgroundMedia) &&
                          isForegroundMediaPath(
                            previewBackgroundMedia,
                            resolveMediaTypeForBackgroundPath(previewBackgroundMedia)
                          ) &&
                          !previewSong &&
                          !previewSlideDeck ? (
                          <MediaPreview
                            mediaPath={previewBackgroundMedia}
                            slideText={
                              previewSlides.find((s) => s.id === activeSlideId)?.text || ''
                            }
                            activeSlide={previewSlides.find((s) => s.id === activeSlideId)}
                            isScripture={activeServiceItem?.type === 'scripture'}
                            contentType={
                              activeServiceItem?.type === 'media'
                                ? 'media'
                                : activeServiceItem?.type
                            }
                            onGoLive={() => {
                              presentPreview()
                              toast('Sent media live!', 'success')
                            }}
                            onClose={() => {
                              setPreviewBackgroundMedia('')
                              const activeItem = items.find((it) => it.id === activeServiceId)
                              if (!activeItem || activeItem.type !== 'media') {
                                clearTransientPreviewSlides()
                                setActiveSlideId('')
                              }
                            }}
                            mediaTitle={
                              previewBackgroundMedia
                                .replace(/\\/g, '/')
                                .split('/')
                                .pop()
                                ?.split('.')
                                .shift() || 'Media File'
                            }
                          />
                        ) : isSongActive || previewSong || previewSlideDeck ? (
                          <SlideEditor
                            lyricBinding={lyricBinding}
                            slides={previewSlides}
                            activeSlideId={activeSlideId}
                            liveSlideId={liveSlideId}
                            onSelectSlide={setActiveSlideId}
                            onDoubleClickSlide={handleDoubleClickSlide}
                            serviceTitle={
                              previewTitle ||
                              (previewSong
                                ? `Preview: ${previewSong.title}`
                                : previewSlideDeck
                                  ? `Preview: ${previewSlideDeck.title}`
                                  : activeServiceItem.title)
                            }
                            onEditSlideDeck={
                              previewSlideDeck && !isImportedSlideDeck(previewSlideDeck)
                                ? () => handleEditSlideDeck(previewSlideDeck)
                                : undefined
                            }
                            isImported={
                              previewSlideDeck ? isImportedSlideDeck(previewSlideDeck) : false
                            }
                            isPdf={previewSlideDeck ? isPdfSlideDeck(previewSlideDeck) : false}
                            onConvertToNative={
                              previewSlideDeck &&
                              isImportedSlideDeck(previewSlideDeck) &&
                              !isPdfSlideDeck(previewSlideDeck)
                                ? () => handleConvertToNative(previewSlideDeck)
                                : undefined
                            }
                          />
                        ) : (
                          <section
                            aria-labelledby="plan-start-heading"
                            className="preparation-desk"
                          >
                            <div>
                              <h2 id="plan-start-heading">
                                {activeProject || temporaryPlanHasWork
                                  ? 'Select an item to preview'
                                  : 'Start a service plan'}
                              </h2>
                              {!activeProject && !temporaryPlanHasWork && (
                                <div className="flex gap-2 flex-wrap mt-4">
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() => setIsNewProjectModalOpen(true)}
                                  >
                                    <FilePlus />
                                    Create Plan
                                  </Button>
                                  <Button size="sm" variant="secondary" onClick={handleOpenPlan}>
                                    <FolderOpen />
                                    Open Plan
                                  </Button>
                                </div>
                              )}
                              <div className="mt-5 border-t border-border-subtle pt-2">
                                <Button
                                  variant="ghost"
                                  className="desk-link justify-start"
                                  onClick={() => browseLibrary('songs')}
                                >
                                  <MusicNotes size={18} />
                                  Browse songs
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="desk-link justify-start"
                                  onClick={() => browseLibrary('scriptures')}
                                >
                                  <BookOpen size={18} />
                                  Find scripture
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="desk-link justify-start"
                                  onClick={() => handleSelectWorkspacePanel('media-browser')}
                                >
                                  <FilmStrip size={18} />
                                  Browse media
                                </Button>
                              </div>
                            </div>
                          </section>
                        )}
                      </PanelErrorBoundary>
                    ),
                    'media-browser': (
                      <PanelErrorBoundary area="media" onError={logPanelError}>
                        <MediaBrowser
                          onSelectMedia={(selection, options) => {
                            const asBackground =
                              !!options?.asBackground ||
                              options?.mediaType === 'background' ||
                              isNeatConfigName(selection) ||
                              !isPlayableMediaPath(selection)

                            // Motion loops + Background Media tab — Output Preview BG only
                            if (asBackground) {
                              setPreviewBackgroundMedia(selection)
                              // The preview and selection ring confirm the change. A toast here can intercept the second click.
                              return
                            }

                            // Foreground file media — Media Preview without inventing overlay text
                            setActiveLibraryTab('songs')
                            setPreviewSong(null)
                            setPreviewSlideDeck(null)
                            setPreviewTitle('')
                            setPreviewBackgroundMedia(selection)
                            clearTransientPreviewSlides()
                            setActiveSlideId('')
                            setActiveServiceId('')
                            setCenterPaneTab('slides')
                            const label =
                              options?.title ||
                              selection.replace(/\\/g, '/').split('/').pop()?.split('.').shift() ||
                              'Media File'
                            toast(`Previewing media "${label}"`, 'success')
                          }}
                          onDoubleClickMedia={handleDoubleClickMedia}
                          onAddMediaToFlow={handleAddMediaToFlow}
                          onPreviewSlideDeck={handlePreviewSlideDeck}
                          onAddSlideDeckToFlow={handleAddSlideDeckToFlow}
                          onEditSlideDeck={handleEditSlideDeck}
                          onConvertToNative={handleConvertToNative}
                        />
                      </PanelErrorBoundary>
                    )
                  }}
                />
              </EditorActionsContext.Provider>
            ) : (
              <div
                className="h-full w-full min-h-0 min-w-0 flex-1"
                data-testid="dockview-workspace-pending"
                aria-hidden
              />
            )}
          </main>
        </div>

        <WorkspaceFooter
          onOpenShortcuts={() => {
            setSettingsSection('shortcuts')
            setIsSettingsModalOpen(true)
          }}
          outputs={outputs}
          ndiPhase={ndiPhase}
          shortcuts={shortcuts}
          isClear={isClear}
          canClear={hasLiveTextToClear({ liveSlides, liveSlideId, liveOutputText })}
          isLogoOnly={isLogoOnly}
          isBlackout={isBlackout}
          isFrozen={isFrozen}
          onToggleClear={handleClearLive}
          onToggleLogo={() => setLogoOnly(!isLogoOnly)}
          onToggleBlackout={() => setBlackout(!isBlackout)}
          onToggleFreeze={handleToggleFreeze}
        />
      </div>

      <NewProjectDialog
        isOpen={isNewProjectModalOpen}
        onClose={handleCloseNewProjectDialog}
        name={newProjectName}
        path={newProjectPath}
        error={newProjectError}
        templateId={newProjectTemplateId}
        templates={[...PRESET_TEMPLATES, ...customTemplates]}
        onNameChange={handleNewProjectNameChange}
        onTemplateChange={setNewProjectTemplateId}
        onBrowseDirectory={handleBrowseProjectDirectory}
        onCreate={handleCreateProject}
      />

      <SettingsHub
        onResetWorkspaceLayout={handleResetWorkspaceLayout}
        isOpen={isSettingsModalOpen}
        onClose={() => {
          setIsSettingsModalOpen(false)
          setSettingsRow(undefined)
          setSettingsSection('general')
        }}
        initialRow={settingsRow}
        initialSection={settingsSection}
        screens={screens}
        onOpenRecent={handleOpenRecent}
      />

      <LaunchDialog
        isOpen={isLaunchModalOpen}
        onClose={() => setIsLaunchModalOpen(false)}
        showDashboardOnStartup={startupBehavior === 'dashboard'}
        onShowDashboardChange={(show) => {
          void updateSettings({
            startupBehavior: show ? 'dashboard' : 'last-project'
          })
        }}
        recentProjects={recentProjects || []}
        onNewPlan={() => {
          setIsLaunchModalOpen(false)
          setIsNewProjectModalOpen(true)
        }}
        onOpenPlan={handleOpenPlan}
        onOpenRecent={handleOpenRecent}
      />

      {packageFile && (
        <OpenService
          file={packageFile}
          planGeneration={planGeneration}
          onClose={() => setPackageFile('')}
          onOpen={(data, unchanged) => {
            if (!unchanged) {
              addRecentProject(data.metadata)
              toast('Local copy ready in recent plans. Your current draft changed.', 'info')
              return
            }
            handleProjectOpenSuccess(data)
            toast('Opened local copy. Live unchanged.', 'success')
          }}
        />
      )}
      {timingOpen && (
        <RunningOrder
          key={activeProject?.id}
          items={items}
          close={() => setTimingOpen(false)}
          save={(next) => {
            setItems(next)
            setHasUnsavedChanges(true)
          }}
          take={handleDoubleClickItem}
        />
      )}
      {exportOpen && activeProject && (
        <ServiceExport
          project={activeProject}
          onClose={() => setExportOpen(false)}
          onSaved={() => toast('Portable service exported.', 'success')}
        />
      )}
      {historyMode && activeProject && (
        <PlanHistoryDialog
          planGeneration={planGeneration}
          mode={historyMode}
          project={activeProject}
          isCurrent={() =>
            !decidingClose.current && currentPlan.current === activeProject && !savingPlan.current
          }
          onClose={() => setHistoryMode(null)}
          onCopy={(copy) => {
            addRecentProject(copy.metadata)
            toast('Created ' + copy.metadata.name + '. Original plan still open.', 'success')
          }}
          onSaved={(id, revision) => {
            setActiveProject({ ...activeProject, checkpointId: id })
            if (revision) {
              const activeId = revision.items[0]?.id ?? ''
              commitDraft(
                { items: revision.items, slidesByItemId: revision.slidesData, activeId },
                true
              )
              clearTransientPreviewSlides()
              setActiveSlideId(revision.slidesData[activeId]?.[0]?.id ?? '')
              setHasUnsavedChanges(true)
              toast('Draft restored. Live unchanged.', 'success')
            } else toast('Checkpoint saved.', 'success')
          }}
        />
      )}
      {editingSong && (
        <AgendaSongDialog
          item={editingSong}
          onClose={() => setEditingSong(null)}
          onSaved={() => {
            setEditingSong(null)
            setHasUnsavedChanges(true)
            toast('Service updated. Live unchanged.', 'success')
          }}
        />
      )}
      <EditNotesDialog
        isOpen={noteEditingItemId !== null}
        onClose={() => setNoteEditingItemId(null)}
        itemTitle={items.find((i) => i.id === noteEditingItemId)?.title || 'Selected Item'}
        noteText={noteText}
        onNoteTextChange={setNoteText}
        onSave={handleSaveNotes}
      />

      <ClearAgendaDialog
        isOpen={isClearAllModalOpen}
        onClose={() => setIsClearAllModalOpen(false)}
        onConfirm={handleConfirmClearAll}
      />

      <ApplyTemplateDialog
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        templates={[...PRESET_TEMPLATES, ...customTemplates]}
        onSelectTemplate={handleApplyTemplate}
      />

      <SaveTemplateDialog
        isOpen={isSaveTemplateModalOpen}
        onClose={() => setIsSaveTemplateModalOpen(false)}
        name={newTemplateName}
        description={newTemplateDesc}
        onNameChange={setNewTemplateName}
        onDescriptionChange={setNewTemplateDesc}
        onSave={handleSaveTemplateSubmit}
      />

      <UnsavedChangesDialog {...exit.dialog} />
      <UnsavedChangesDialog
        isOpen={unsavedChangesDialog.isOpen}
        title={unsavedChangesDialog.title}
        onClose={() => {
          if (documentCloseResolverRef.current) {
            documentCloseResolverRef.current('cancelled')
            documentCloseResolverRef.current = null
          }
          setUnsavedChangesDialog({ isOpen: false })
        }}
        onDiscard={unsavedChangesDialog.onConfirm}
        onSave={unsavedChangesDialog.onSaveAndConfirm}
      />

      <CrashRecoveryDialog
        isOpen={crashRecoveryDialog.isOpen}
        projectName={crashRecoveryDialog.summary?.projectName || 'Untitled session'}
        savedAtLabel={formatAutosaveSavedAt(crashRecoveryDialog.summary?.savedAt)}
        itemCount={
          typeof crashRecoveryDialog.summary?.itemCount === 'number'
            ? crashRecoveryDialog.summary.itemCount
            : undefined
        }
        draftCount={crashRecoveryDialog.draftCount}
        onDiscard={crashRecoveryDialog.onDiscard}
        onRestore={crashRecoveryDialog.onRestore}
      />

      <DisplayTemplateEditor isOpen={themesOpen} onClose={() => setThemesOpen(false)} />
      <ScriptureStyleDialog
        isOpen={isScriptureStyleModalOpen}
        onClose={() => setIsScriptureStyleModalOpen(false)}
      />

      <SongImportReviewDialog {...reviewProps} />
      <SongExportDegradationDialog
        isOpen={exportDegradationDialog.isOpen}
        onClose={() => setExportDegradationDialog({ isOpen: false, report: null, targetName: '' })}
        report={exportDegradationDialog.report}
        targetName={exportDegradationDialog.targetName}
        onConfirm={() => {
          if (exportDegradationDialog.onConfirm) void exportDegradationDialog.onConfirm()
        }}
      />
    </>
  )
}

export default App
