import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import {
  exportSong,
  formatFromExtension,
  importSongs,
  reportRequiresReview,
  type ExportDegradationReport,
  type ImportCapabilityReport,
  type ImportedSong,
  type InterchangeFormat
} from '../../shared/songModel'
import { lyricsToSlidesWithDisplayFit } from './utils/lyricsSlidesWithDisplayFit'
import { parseSlideDeckContent } from './utils/parseSlideDeckContent'
import { migrateNativeDeckDocument, serializeNativeDeckEnvelope } from '../../shared/slideDocuments'
import { usePresentLive } from './live/usePresentLive'
import { useAddToAgenda } from './agenda/useAddToAgenda'
import { useTheme } from './hooks/useTheme'
import { useLiveAudioCapture } from './hooks/useLiveAudioCapture'
import { useLiveTranscription } from './hooks/useLiveTranscription'
import { useTimeCodeIngest } from './hooks/useTimeCodeIngest'
import { useLiveSuggestions } from './hooks/useLiveSuggestions'
import { useTranscriptionContext } from './hooks/useTranscriptionContext'
import { usePrimaryTranslationId } from './hooks/useTranslationSelection'
import { useGlobalKeyboardShortcuts } from './hooks/useGlobalKeyboardShortcuts'
import { useAppMenuActions } from './hooks/useAppMenuActions'
import { useUnsavedChangesGuard } from './hooks/useUnsavedChangesGuard'
import { useToast, Tabs, PanelErrorBoundary, Button } from './components/ui'
import { SettingsHub } from './components/settings/SettingsHub'
import { ServiceFlow } from './components/workspace/ServiceFlow'
import { WorkspaceHeader } from './components/workspace/WorkspaceHeader'
import { WorkspaceFooter } from './components/workspace/WorkspaceFooter'
import { LaunchBackdrop, LaunchDialog } from './components/workspace/dialogs/LaunchDialog'
import { NewProjectDialog } from './components/workspace/dialogs/NewProjectDialog'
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
import { TextT } from '@phosphor-icons/react'
import {
  ProjectData,
  ProjectItem,
  ProjectMetadata,
  ServiceTemplate,
  SongWithTags,
  SlideInfo,
  ProjectSlide,
  MediaInfo,
  DisplayInfo,
  SlideElement
} from '../../shared/types'
import { logPanelError, logPerfMs } from './diagnostics/log'
import { startPerfTimer } from './boot/perfMetrics'
import { useAppBoot } from './boot/useAppBoot'
import { useOutputPayloadSync } from './outputs/useOutputPayloadSync'
import { useDisplayHotplug } from './outputs/useDisplayHotplug'
import { useStageRuntime, useStageTimerControls } from './hooks/useStageRuntime'
import { OutputPreviewColumn } from './components/workspace/OutputPreviewColumn'
import { MediaBrowser } from './components/workspace/MediaBrowser'
import { SlideEditor } from './components/workspace/SlideEditor'
import { SlideDeckEditor } from './components/workspace/SlideDeckEditor'
import { MediaPreview } from './components/workspace/MediaPreview'
import {
  isForegroundMediaPath,
  isNeatConfigName,
  isPlayableMediaPath
} from './components/workspace/neatConfigs'
import { GlobalSearchResult, runGlobalSearch, buildUsageSignals } from './search/globalSearch'
import { SearchResultAction } from './search/insertServiceItem'
import { TitleBar } from './components/workspace/TitleBar'
import { WorkspaceMenu } from './components/workspace/WorkspaceMenu'
import { LiveTranscriptPanel } from './components/workspace/LiveTranscriptPanel'
import { DockviewWorkspace, type DockviewWorkspaceController } from './workspace/DockviewWorkspace'
import { useWorkspacePopoutSync } from './workspace/useWorkspacePopoutSync'
import type { WorkspacePopoutPersistedMeta } from '../../shared/workspacePopoutBounds'
import type { WorkspacePanelId } from '../../shared/workspacePanels'
import { WORKSPACE_PANEL_IDS } from '../../shared/workspacePanels'
import type { WorkspaceLayoutSnapshot } from '../../shared/workspaceLayoutSnapshot'
import {
  createBuiltinWorkflowLayoutSnapshot,
  type BuiltinWorkflowPresetId
} from '../../shared/workspaceLayoutPresets'
import { SongLibraryBrowser } from './components/workspace/SongLibraryBrowser'
import { SongEditor, SongEditorRef } from './components/workspace/SongEditor'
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
import type { HydratedSuggestion } from '../../shared/liveSuggestions/types'
import { RecordingPreflightDialog } from './components/recording/RecordingPreflightDialog'
import { ProductionPreflightDialog } from './components/preflight/ProductionPreflightDialog'
import { formatAutosaveSavedAt } from './autosave'
import { selectPreviewSlides } from './stores/previewSlides'
import {
  scriptureSelectionsMatch,
  migrateScriptureProjectItems
} from '../../shared/scriptureReference'
import { useAutosaveSession } from './autosave/useAutosaveSession'
import type { AutosaveStatus, AutosaveProbeSummary } from '../../shared/types'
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
  const { theme, isDark, setTheme } = useTheme()
  const { toast } = useToast()
  useLiveAudioCapture()
  useLiveTranscription()
  useTimeCodeIngest()
  const { phase: ndiPhase } = useNdiStatus()
  useAudioRoutingHydrate()
  useLiveSuggestions()
  useTranscriptionContext()

  const { fetchInstalled } = useBibleStore()

  // --- UI Preferences Modal States ---
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [screens, setScreens] = useState<DisplayInfo[]>([])

  useDisplayHotplug({
    isSettingsOpen: isSettingsModalOpen,
    onScreens: setScreens,
    toast
  })

  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false)
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false)
  const [isScriptureStyleModalOpen, setIsScriptureStyleModalOpen] = useState(false)
  const [activeProject, setActiveProject] = useState<ProjectMetadata | null>(null)

  // Template Modal States
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false)
  const [isSaveTemplateModalOpen, setIsSaveTemplateModalOpen] = useState(false)
  const [newTemplateName, setNewTemplateName] = useState('')
  const [newTemplateDesc, setNewTemplateDesc] = useState('')
  const [newProjectTemplateId, setNewProjectTemplateId] = useState('blank')

  // Notes Modal, Clear All
  const [noteEditingItemId, setNoteEditingItemId] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  const [isClearAllModalOpen, setIsClearAllModalOpen] = useState(false)
  const [previewSong, setPreviewSong] = useState<SongWithTags | null>(null)
  const [previewSlideDeck, setPreviewSlideDeck] = useState<SlideInfo | null>(null)
  const [previewTitle, setPreviewTitle] = useState<string>('')

  // Song Editing States
  const [editingSong, setEditingSong] = useState<SongWithTags | null>(null)
  const [isNewSong, setIsNewSong] = useState<boolean>(false)
  const [isImportingSong, setIsImportingSong] = useState<boolean>(false)
  const [activeLibraryTab, setActiveLibraryTab] = useState<'songs' | 'scriptures'>('songs')
  const [centerPaneTab, setCenterPaneTab] = useState<
    'slides' | 'editor' | 'scriptures' | 'deck-editor'
  >('slides')

  // Slide Deck Editing States
  const [editingSlideDeck, setEditingSlideDeck] = useState<SlideInfo | null>(null)
  const [isSlideEditorDirty, setIsSlideEditorDirty] = useState(false)

  // Song ref and dirty/confirmation dialog states
  const songEditorRef = useRef<SongEditorRef | null>(null)
  const [isSongEditorDirty, setIsSongEditorDirty] = useState(false)
  const [unsavedChangesDialog, setUnsavedChangesDialog] = useState<{
    isOpen: boolean
    title?: string
    onConfirm?: () => void
    onSaveAndConfirm?: () => Promise<void>
  }>({ isOpen: false })
  const [crashRecoveryDialog, setCrashRecoveryDialog] = useState<{
    isOpen: boolean
    summary?: AutosaveProbeSummary
    onRestore?: () => void
    onDiscard?: () => void
  }>({ isOpen: false })
  const [importReviewDialog, setImportReviewDialog] = useState<{
    isOpen: boolean
    reports: ImportCapabilityReport[]
    songs: ImportedSong[]
    onConfirm?: () => void | Promise<void>
  }>({ isOpen: false, reports: [], songs: [] })
  const [exportDegradationDialog, setExportDegradationDialog] = useState<{
    isOpen: boolean
    report: ExportDegradationReport | null
    targetName: string
    onConfirm?: () => void | Promise<void>
  }>({ isOpen: false, report: null, targetName: '' })
  /** VRS-067: last-project open in flight — shell stays interactive */
  const [isOpeningProject, setIsOpeningProject] = useState(false)

  const checkUnsavedChanges = useCallback(
    (action: () => void | Promise<void>) => {
      if (isSongEditorDirty) {
        setUnsavedChangesDialog({
          isOpen: true,
          title: 'Unsaved Changes',
          onConfirm: () => {
            setUnsavedChangesDialog({ isOpen: false })
            setIsSongEditorDirty(false)
            action()
          },
          onSaveAndConfirm: async () => {
            if (songEditorRef.current) {
              const saved = await songEditorRef.current.save()
              if (saved) {
                setUnsavedChangesDialog({ isOpen: false })
                setIsSongEditorDirty(false)
                action()
              }
            }
          }
        })
      } else if (isSlideEditorDirty) {
        const confirm = window.confirm('You have unsaved slide changes. Discard them?')
        if (confirm) {
          setIsSlideEditorDirty(false)
          action()
        }
      } else {
        action()
      }
    },
    [isSongEditorDirty, isSlideEditorDirty]
  )

  useUnsavedChangesGuard(isSongEditorDirty)

  // Auto-switch center pane tab is handled directly in onTabChange

  // New Project Form States
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectPath, setNewProjectPath] = useState('')
  const [newProjectError, setNewProjectError] = useState('')

  // Save State and Search States
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('idle')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const dockviewControllerRef = useRef<DockviewWorkspaceController | null>(null)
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
      setWorkspaceActivePanelId(controller?.getActivePanelId() ?? null)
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
    setSlidesForItem,
    replaceAllSlides,
    clearAllSlides,
    undo,
    redo,
    canUndo,
    canRedo,
    clearHistory
  } = useServiceFlowStore()
  const mostUsedSongs = useSongStore((s) => s.mostUsedSongs)
  const {
    transientPreviewSlides,
    activeSlideId,
    liveSlideId,
    setLoop,
    setTransientPreviewSlides,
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
  const { isBlackout, isLogoOnly, isClear, setBlackout, setLogoOnly, setClear, setOutputMode } =
    useOutputStore()
  const { previewBackgroundMedia, setPreviewBackgroundMedia } = useMediaStore()
  const {
    recentProjects,
    startupBehavior,
    updateSettings,
    updateWorkspaceLayout,
    resetWorkspaceLayout,
    workspaceLayout,
    workspaceUserPresets,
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

  const handleResetWorkspaceLayout = useCallback(() => {
    const confirmed = window.confirm(
      'Reset workspace layout to the default arrangement? Your project, Preview, Live, and other settings are not changed.'
    )
    if (!confirmed) return
    if (dockviewControllerRef.current) {
      dockviewControllerRef.current.resetLayout()
      void setActiveWorkflowPresetId('default-live')
      setEditorFocusActive(false)
      return
    }
    void resetWorkspaceLayout()
    setEditorFocusActive(false)
  }, [resetWorkspaceLayout, setActiveWorkflowPresetId])
  const handleWorkspaceLayoutSnapshotChange = useCallback(
    (snapshot: WorkspaceLayoutSnapshot) => {
      if (snapshot.presetOrigin === 'custom') {
        void setActiveWorkflowPresetId(null)
      }
      void updateWorkspaceLayout(snapshot)
    },
    [updateWorkspaceLayout, setActiveWorkflowPresetId]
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
      const snapshot = createBuiltinWorkflowLayoutSnapshot(presetId)
      dockviewControllerRef.current?.applyLayoutSnapshot(snapshot)
      void updateWorkspaceLayout(snapshot)
      void setActiveWorkflowPresetId(presetId)
      setEditorFocusActive(false)
    },
    [updateWorkspaceLayout, setActiveWorkflowPresetId]
  )
  const handleApplyUserWorkflowPreset = useCallback(
    (presetId: string) => {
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
    [workspaceUserPresets, updateWorkspaceLayout, setActiveWorkflowPresetId]
  )
  const handleSaveWorkflowPreset = useCallback(async () => {
    const name = window.prompt('Save current layout as preset:')
    if (!name) return
    const snapshot = dockviewControllerRef.current?.captureWorkingLayoutSnapshot()
    if (!snapshot) {
      toast('Workspace is not ready to save a layout.', 'warning')
      return
    }
    const result = await saveWorkspaceUserPreset(name, snapshot)
    if (!result.ok) {
      toast(result.error, 'warning')
      return
    }
    toast(`Saved layout preset “${result.preset.name}”.`, 'success')
  }, [saveWorkspaceUserPreset, toast])
  const handleRenameWorkflowPreset = useCallback(
    async (presetId: string) => {
      const preset = workspaceUserPresets.find((p) => p.id === presetId)
      if (!preset) return
      const name = window.prompt('Rename preset:', preset.name)
      if (!name) return
      const result = await renameWorkspaceUserPreset(presetId, name)
      if (!result.ok) {
        toast(result.error, 'warning')
        return
      }
      toast('Preset renamed.', 'success')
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
    setOutputPreviewVisible(controller.toggleOutputPreview())
    setEditorFocusActive(false)
    void setActiveWorkflowPresetId(null)
  }, [setActiveWorkflowPresetId])
  const handleToggleEditorFocus = useCallback(() => {
    const controller = dockviewControllerRef.current
    if (!controller) return
    const active = controller.toggleEditorFocus()
    setEditorFocusActive(active)
  }, [])

  const serviceOpenRun = useServiceEventStore((s) => s.openRun)
  const serviceElapsedMs = useServiceEventStore((s) => s.elapsedMs)
  const serviceFallbackNotice = useServiceEventStore((s) => s.fallbackNotice)
  const serviceLastError = useServiceEventStore((s) => s.lastError)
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

  const formatServiceElapsed = (ms: number): string => {
    const totalSec = Math.floor(ms / 1000)
    const hours = Math.floor(totalSec / 3600)
    const mins = Math.floor((totalSec % 3600) / 60)
    const secs = totalSec % 60
    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const handleStartService = useCallback(() => {
    const title =
      activeProject?.name?.trim() ||
      window.prompt('Enter a title for this service:', 'Untitled service')?.trim()
    if (!title) return
    useProductionPreflightStore.getState().openForStart(title, activeProject?.id ?? null)
  }, [activeProject?.id, activeProject?.name])

  const handleOpenProductionPreflight = useCallback(() => {
    useProductionPreflightStore.getState().openAnytime()
  }, [])

  const handleEndService = useCallback(() => {
    void useServiceEventStore.getState().endRun()
  }, [])

  const handleDiscardService = useCallback(() => {
    const ok = window.confirm(
      'Discard this interrupted service run and permanently delete its events? This cannot be undone.'
    )
    if (!ok) return
    void useServiceEventStore.getState().discardRun()
  }, [])

  const handleOpenRecordingPreflight = useCallback(() => {
    useServiceRecordingStore.getState().openPreflight()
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

  const previewSlides = useMemo(
    () => selectPreviewSlides(transientPreviewSlides, activeServiceId, slidesByItemId),
    [transientPreviewSlides, activeServiceId, slidesByItemId]
  )

  // Scripture viewer reactive hooks
  const activeBook = useScriptureStore((state) => state.activeBook)
  const selectedScripture = useScriptureStore((state) => state.selection)
  const primaryTranslationId = usePrimaryTranslationId()
  const {
    presentPreview,
    presentClickedSlide,
    presentAgendaItem,
    presentAgendaMedia,
    presentMediaHotTake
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
    activeProject,
    onStatus: setAutosaveStatus
  })
  useOutputPayloadSync()

  const activeServiceItem = items.find((item) => item.id === activeServiceId) ||
    items[0] || { title: '' }

  const handleSelectService = useCallback(
    (id: string): void => {
      const item = items.find((it) => it.id === id)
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
        checkUnsavedChanges(() => {
          setEditingSong(null)
          setIsNewSong(false)
          setActiveLibraryTab('scriptures')
          setCenterPaneTab('scriptures')
          clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)

          const selection = item.scriptureSelection
          if (selection) {
            void useScriptureStore.getState().applyScriptureSelection(selection)
          }

          setPreviewSong(null)
          setPreviewSlideDeck(null)
          setPreviewTitle('')
          clearTransientPreviewSlides()
          setActiveServiceId(id)
          const firstSlideId = getSlidesForItem(id)[0]?.id || ''
          setActiveSlideId(firstSlideId)
          setLoop(
            item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true
          )
        })
      } else {
        setActiveLibraryTab('songs')
        if (editingSong !== null || isNewSong) {
          setCenterPaneTab('slides')
        } else {
          setEditingSong(null)
          setIsNewSong(false)
          setCenterPaneTab('slides')
        }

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
      items,
      editingSong,
      isNewSong,
      checkUnsavedChanges,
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

  const {
    addScripture: handleAddScriptureToFlow,
    addSong,
    addDeck: handleAddSlideDeckToFlow,
    addMedia: handleAddMediaToFlow,
    addFromToolbar
  } = useAddToAgenda({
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
        checkUnsavedChanges(() => {
          setEditingSong(null)
          setIsNewSong(false)
          setActiveLibraryTab('scriptures')
          setCenterPaneTab('scriptures')

          const selection = item.scriptureSelection
          if (selection) {
            void useScriptureStore.getState().applyScriptureSelection(selection)
          }

          setPreviewSong(null)
          setPreviewTitle('')
          const itemSlides = getSlidesForItem(itemId)
          const firstSlide = itemSlides[0]

          // Set preview selection (slides live in serviceFlowStore)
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
          setLoop(
            item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true
          )
          setPreviewBackgroundMedia('')
          toast('Sent item live instantly!', 'success')
        })
      } else {
        setActiveLibraryTab('songs')
        if (editingSong !== null || isNewSong) {
          setCenterPaneTab('slides')
        } else {
          setEditingSong(null)
          setIsNewSong(false)
          setCenterPaneTab('slides')
        }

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
        setPreviewBackgroundMedia('')
        toast('Sent item live instantly!', 'success')
      }
    },
    [
      items,
      editingSong,
      isNewSong,
      checkUnsavedChanges,
      setActiveLibraryTab,
      setCenterPaneTab,
      clearTransientPreviewSlides,
      setActiveSlideId,
      setActiveServiceId,
      setLoop,
      setPreviewBackgroundMedia,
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
    (song: SongWithTags): void => {
      void (async () => {
        const full = await loadFullSong(song)
        setActiveLibraryTab('songs')
        if (editingSong !== null || isNewSong) {
          setCenterPaneTab('slides')
        } else {
          setEditingSong(null)
          setIsNewSong(false)
          setCenterPaneTab('slides')
        }

        clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
        setPreviewSong(full)
        setPreviewSlideDeck(null)
        setPreviewTitle('')
        void window.api.songs.logRecentUsage(full.id)
        const settings = useSettingsStore.getState()
        const parsedSlides = await lyricsToSlidesWithDisplayFit(full.lyrics, `${full.id}-preview`, {
          templates: settings.displayTemplates,
          assignments: settings.displayTemplateAssignments,
          defaultPresentationFont: settings.defaultPresentationFont,
          roleContent: { title: full.title },
          songId: full.id,
          songUpdatedAt: full.updatedAt
        })

        setTransientPreviewSlides(parsedSlides)
        setActiveSlideId(parsedSlides[0]?.id || '')
        setActiveServiceId('')
      })()
    },
    [
      loadFullSong,
      editingSong,
      isNewSong,
      setTransientPreviewSlides,
      setActiveSlideId,
      setActiveServiceId,
      setCenterPaneTab,
      setPreviewBackgroundMedia,
      setActiveLibraryTab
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
          setTransientPreviewSlides(scriptureSlides)
        }
        setPreviewTitle(title)
        return
      }

      // Scripture viewer owns the center pane — clear foreground media overlay
      clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewTitle(title)
      setTransientPreviewSlides(scriptureSlides)
      const currentActiveId = presentation.activeSlideId
      const isAlreadyPreviewed = scriptureSlides.some((slide) => slide.id === currentActiveId)
      if (!isAlreadyPreviewed) {
        setActiveSlideId(scriptureSlides[0]?.id || '')
      }

      const activeItem = items.find((it) => it.id === activeServiceId)
      const storeSelection = {
        translationId: primaryTranslationId || selectedScripture.translationId || '',
        segments: selectedScripture.segments
      }
      const isViewingActiveServiceScripture =
        activeItem &&
        activeItem.type === 'scripture' &&
        activeItem.scriptureSelection &&
        storeSelection.segments.length > 0 &&
        scriptureSelectionsMatch(activeItem.scriptureSelection, storeSelection)

      if (!isViewingActiveServiceScripture) {
        setActiveServiceId('')
      }
    },
    [
      items,
      activeServiceId,
      selectedScripture,
      primaryTranslationId,
      setTransientPreviewSlides,
      setActiveSlideId,
      setActiveServiceId,
      setPreviewBackgroundMedia
    ]
  )

  const handleAcceptSuggestion = useCallback(
    (card: HydratedSuggestion) => {
      void useLiveSuggestionStore
        .getState()
        .acceptCard(card, (title, slides) => handlePreviewScripture(title, slides))
    },
    [handlePreviewScripture]
  )

  const isImportedDeck = useCallback((deck: SlideInfo | null): boolean => {
    if (!deck || !deck.content) return false
    try {
      const data = JSON.parse(deck.content)
      return data && typeof data === 'object' && !Array.isArray(data) && data.type === 'powerpoint'
    } catch {
      return false
    }
  }, [])

  const isPdfDeck = useCallback((deck: SlideInfo | null): boolean => {
    if (!deck || !deck.content) return false
    try {
      const data = JSON.parse(deck.content)
      return data && typeof data === 'object' && !Array.isArray(data) && data.importType === 'pdf'
    } catch {
      return false
    }
  }, [])

  const handlePreviewSlideDeck = useCallback(
    (deck: SlideInfo): void => {
      clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      setPreviewSong(null)
      setPreviewSlideDeck(deck)
      setPreviewTitle('')

      const parsed = parseSlideDeckContent(deck.content, {
        emptyFallback: { id: `${deck.id}-preview-1`, text: deck.title }
      })

      setTransientPreviewSlides(parsed.slides)
      setLoop(parsed.loop)
      setActiveSlideId(parsed.slides[0]?.id || '')
      setActiveServiceId('')
      setActiveLibraryTab('songs')
      setCenterPaneTab('slides')
    },
    [
      setTransientPreviewSlides,
      setLoop,
      setActiveSlideId,
      setActiveServiceId,
      setCenterPaneTab,
      setPreviewBackgroundMedia,
      setActiveLibraryTab
    ]
  )

  const handleDoubleClickMedia = useCallback(
    (filePath: string): void => {
      // Align preview + live so one shared clock drives program (no dual playback)
      setActiveLibraryTab('songs')
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      presentMediaHotTake(filePath)
      toast(`Presenting media live`, 'success')
    },
    [setActiveLibraryTab, toast, presentMediaHotTake]
  )

  const handleEditSlideDeck = useCallback(
    (deck: SlideInfo): void => {
      checkUnsavedChanges(() => {
        setEditingSong(null)
        setIsNewSong(false)
        setEditingSlideDeck(deck)
      })
    },
    [checkUnsavedChanges]
  )

  const handleConvertToNative = useCallback(
    async (deck: SlideInfo): Promise<void> => {
      if (
        window.confirm(
          `This slide deck will be converted into a native VersAI slide deck. Slide visuals are kept as backgrounds so you can edit text. Continue?`
        )
      ) {
        try {
          const parsed = JSON.parse(deck.content || '{}')

          let nativeSlides: ProjectSlide[] = []
          if (parsed.slides) {
            nativeSlides = parsed.slides.map((s: ProjectSlide) => {
              const { elements, ...rest } = s
              const textFromElements = elements
                ? elements
                    .map((e: SlideElement) => e.text || '')
                    .filter(Boolean)
                    .join('\n')
                : ''
              const visualPath = s.backgroundImage || s.imagePath
              return {
                ...rest,
                text: textFromElements || s.text || '',
                // Keep designed slide as background; editable text sits on top
                layout: 'text-only' as const,
                backgroundType: visualPath ? ('image' as const) : rest.backgroundType || 'color',
                backgroundImage: visualPath || rest.backgroundImage,
                backgroundColor: rest.backgroundColor || '#000000',
                imagePath: undefined,
                textColor: rest.textColor || '#ffffff',
                elements: undefined
              }
            })
          } else if (Array.isArray(parsed)) {
            nativeSlides = parsed
          }

          const payload = serializeNativeDeckEnvelope(
            migrateNativeDeckDocument(nativeSlides),
            parsed.loop !== undefined ? parsed.loop : true
          )
          await window.api.slides.update(deck.id, { content: payload })
          toast(`Converted "${deck.title}" to a native editable deck`, 'success')

          const { fetchSlides } = useSlideStore.getState()
          await fetchSlides()

          const updatedDeck = await window.api.slides.getById(deck.id)
          if (updatedDeck && updatedDeck.success && updatedDeck.data) {
            handlePreviewSlideDeck(updatedDeck.data)
          }
        } catch (e) {
          console.error(e)
          toast('Failed to convert slide deck', 'danger')
        }
      }
    },
    [handlePreviewSlideDeck, toast]
  )

  const handleSaveSlideDeck = useCallback(
    async (deckId: string, deckTitle: string, deckContent: string): Promise<void> => {
      try {
        const res = await window.api.slides.update(deckId, {
          title: deckTitle,
          content: deckContent
        })
        if (res.success) {
          toast(`Saved slide deck "${deckTitle}"`, 'success')

          const { fetchSlides } = useSlideStore.getState()
          await fetchSlides()

          if (previewSlideDeck && previewSlideDeck.id === deckId) {
            const parsed = parseSlideDeckContent(deckContent)
            setTransientPreviewSlides(parsed.slides)
            setLoop(parsed.loop)
            setActiveSlideId(parsed.slides[0]?.id || '')
          }

          setEditingSlideDeck((prev) => {
            if (prev && prev.id === deckId) {
              return { ...prev, title: deckTitle, content: deckContent, updatedAt: new Date() }
            }
            return prev
          })
          setIsSlideEditorDirty(false)
        } else {
          toast(res.error?.message || 'Failed to save slide deck', 'danger')
        }
      } catch (err) {
        console.error('Failed to save slide deck:', err)
        toast('An error occurred while saving', 'danger')
      }
    },
    [previewSlideDeck, setTransientPreviewSlides, setLoop, setActiveSlideId, toast]
  )

  const handleSaveSong = useCallback(
    async (
      songData: {
        title: string
        artist: string | null
        composer: string | null
        lyrics?: string | null
        verseArrangement?: string | null
        isFavorite: boolean
      },
      tags: string[],
      options?: { songId: string; usedContentVersion: boolean }
    ): Promise<void> => {
      const { createSong, updateSong, fetchSongs } = useSongStore.getState()

      // Structure-aware path: SongEditor already persisted via saveContentVersion.
      if (options?.usedContentVersion) {
        await fetchSongs()
        toast(
          isNewSong ? `Created song "${songData.title}"` : `Updated song "${songData.title}"`,
          'success'
        )
        const tipSong: SongWithTags = {
          id: options.songId,
          title: songData.title,
          artist: songData.artist,
          composer: songData.composer,
          lyrics: songData.lyrics ?? null,
          verseArrangement: songData.verseArrangement ?? null,
          isFavorite: songData.isFavorite,
          createdAt: editingSong?.createdAt ?? new Date(),
          updatedAt: new Date(),
          tags: tags.map((t, idx) => ({
            id: `tag-${idx}-${Date.now()}`,
            name: t,
            createdAt: new Date()
          })),
          latestVersionId: null
        }
        setEditingSong(null)
        setIsNewSong(false)
        handlePreviewLibrarySong(tipSong)
        return
      }

      if (isNewSong) {
        const newId = options?.songId ?? `song-${Date.now()}`
        const newSongData = {
          title: songData.title,
          artist: songData.artist,
          composer: songData.composer,
          lyrics: songData.lyrics ?? null,
          verseArrangement: songData.verseArrangement ?? null,
          isFavorite: songData.isFavorite,
          id: newId,
          createdAt: new Date(),
          updatedAt: new Date()
        }
        const success = await createSong(newSongData, tags)
        if (success) {
          toast(`Created song "${songData.title}"`, 'success')
          setEditingSong(null)
          setIsNewSong(false)
          const createdSong: SongWithTags = {
            ...newSongData,
            tags: tags.map((t, idx) => ({
              id: `tag-${idx}-${Date.now()}`,
              name: t,
              createdAt: new Date()
            }))
          }
          handlePreviewLibrarySong(createdSong)
        } else {
          toast('Failed to create song', 'danger')
        }
      } else if (editingSong) {
        const metadataOnly: Partial<{
          title: string
          artist: string | null
          composer: string | null
          lyrics: string | null
          verseArrangement: string | null
          isFavorite: boolean
        }> = {
          title: songData.title,
          artist: songData.artist,
          composer: songData.composer,
          isFavorite: songData.isFavorite
        }
        // Only include lyrics/arrangement when explicitly provided (content path).
        if (songData.lyrics !== undefined) metadataOnly.lyrics = songData.lyrics
        if (songData.verseArrangement !== undefined) {
          metadataOnly.verseArrangement = songData.verseArrangement
        }
        const success = await updateSong(editingSong.id, metadataOnly, tags)
        if (success) {
          toast(`Updated song "${songData.title}"`, 'success')
          setEditingSong(null)
          setIsNewSong(false)
          const updatedSong: SongWithTags = {
            ...editingSong,
            ...songData,
            lyrics: songData.lyrics !== undefined ? songData.lyrics : editingSong.lyrics,
            verseArrangement:
              songData.verseArrangement !== undefined
                ? songData.verseArrangement
                : editingSong.verseArrangement,
            tags: tags.map((t, idx) => ({
              id: `tag-${idx}-${Date.now()}`,
              name: t,
              createdAt: new Date()
            }))
          }
          handlePreviewLibrarySong(updatedSong)
        } else {
          toast('Failed to update song', 'danger')
        }
      }
    },
    [isNewSong, editingSong, handlePreviewLibrarySong, toast]
  )

  const handleDeleteSong = useCallback(
    async (id: string): Promise<void> => {
      const { deleteSong } = useSongStore.getState()
      const success = await deleteSong(id)
      if (success) {
        toast('Song deleted successfully', 'success')
        setEditingSong(null)
        setIsNewSong(false)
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

  const handleNewSongAction = useCallback((): void => {
    checkUnsavedChanges(() => {
      setIsNewSong(true)
      setEditingSong(null)
      setIsImportingSong(false)
      setCenterPaneTab('editor')
    })
  }, [checkUnsavedChanges])

  const persistImportedSong = useCallback(
    async (imported: ImportedSong): Promise<{ songId: string; success: boolean }> => {
      const songId = `song-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
      const res = await window.api.songs.saveContentVersion({
        songId,
        title: imported.title,
        artist: imported.artist,
        composer: imported.composer,
        isFavorite: imported.isFavorite,
        tags: imported.tagNames,
        structure: imported.structure,
        projectedLyrics: imported.projectedLyrics,
        projectedVerseArrangement: imported.projectedVerseArrangement,
        createIfMissing: true
      })
      return { songId, success: Boolean(res.success) }
    },
    []
  )

  const handleImportSongAction = useCallback(async (): Promise<void> => {
    checkUnsavedChanges(async () => {
      const filters = [
        {
          name: 'All Supported Formats',
          extensions: ['json', 'txt', 'chordpro', 'pro', 'chopro', 'cho', 'crd', 'xml']
        },
        { name: 'JSON Song Files', extensions: ['json'] },
        { name: 'Text Lyrics Files', extensions: ['txt'] },
        { name: 'ChordPro Files', extensions: ['chordpro', 'pro', 'chopro', 'cho', 'crd'] },
        { name: 'OpenSong/OpenLyrics XML Files', extensions: ['xml'] }
      ]

      const selectRes = await window.api.fs.selectFile(filters)
      if (!selectRes.success || !selectRes.data) {
        return
      }

      const filePath = selectRes.data
      const readRes = await window.api.fs.readFile(filePath)
      if (!readRes.success || !readRes.data) {
        toast(`Failed to read file: ${readRes.error?.message || 'Unknown error'}`, 'danger')
        return
      }

      const parts = filePath.split(/[/\\]/)
      const fileName = parts[parts.length - 1]

      let result
      try {
        result = importSongs(readRes.data, fileName)
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        toast(`Failed to parse file: ${message}`, 'danger')
        return
      }

      if (result.songs.length === 0) {
        toast('No songs found in the selected file.', 'warning')
        return
      }

      const commit = async (): Promise<void> => {
        setImportReviewDialog({ isOpen: false, reports: [], songs: [] })
        if (result.songs.length === 1) {
          const imported = result.songs[0]
          const { songId, success } = await persistImportedSong(imported)
          if (!success) {
            toast('Failed to import song', 'danger')
            return
          }
          const { fetchSongs } = useSongStore.getState()
          await fetchSongs()
          void window.api.songs.rebuildFts()
          const persisted = (await window.api.songs.getById(songId)).data
          if (persisted) {
            handlePreviewLibrarySong(persisted)
          }
          toast(`Imported song "${imported.title}".`, 'success')
        } else {
          const { fetchSongs } = useSongStore.getState()
          let successCount = 0
          for (const imported of result.songs) {
            const { success } = await persistImportedSong(imported)
            if (success) successCount++
          }
          await fetchSongs()
          void window.api.songs.rebuildFts()
          toast(`Bulk imported ${successCount} songs to library.`, 'success')
        }
      }

      const chordfulFormats: InterchangeFormat[] = ['chordpro', 'opensong', 'openlyrics']
      const forceReview =
        chordfulFormats.includes(result.report.format) ||
        result.songs.some(
          (s) =>
            s.structure.chords.length > 0 ||
            s.meta.originalKey !== null ||
            s.meta.defaultKey !== null ||
            s.meta.tempoBpm !== null ||
            s.meta.timeSignature !== null
        )
      if (reportRequiresReview(result.report) || forceReview) {
        setImportReviewDialog({
          isOpen: true,
          reports: [result.report],
          songs: result.songs,
          onConfirm: commit
        })
      } else {
        await commit()
      }
    })
  }, [checkUnsavedChanges, toast, persistImportedSong, handlePreviewLibrarySong])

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
    setSlidesForItem(
      newId,
      targetSlides.map((slide, index) => ({
        id: `${newId}-${index + 1}`,
        text: slide.text
      }))
    )

    const index = items.findIndex((item) => item.id === id)
    const newItems = [...items]
    newItems.splice(index + 1, 0, newItem)

    setItems(newItems)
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
    setItems([])
    setActiveServiceId('')
    clearTransientPreviewSlides()
    setActiveSlideId('')
    setIsClearAllModalOpen(false)
    setHasUnsavedChanges(true)
    toast('Cleared all items from the Agenda', 'info')
  }

  const handleProjectOpenSuccess = useCallback(
    (projectData: ProjectData): void => {
      setActiveProject(projectData.metadata)
      addRecentProject(projectData.metadata)
      clearHistory()

      replaceAllSlides(projectData.slidesData)

      setItems(migrateScriptureProjectItems(projectData.items), true)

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

      setHasUnsavedChanges(false)
    },
    [
      addRecentProject,
      clearHistory,
      replaceAllSlides,
      setItems,
      setActiveServiceId,
      clearTransientPreviewSlides,
      setActiveSlideId
    ]
  )

  const handleOpenPlan = useCallback((): void => {
    window.api.fs.selectFile([{ name: 'VersAI Plan', extensions: ['json'] }]).then((res) => {
      if (res.success && res.data) {
        window.api.project.open(res.data).then((pRes) => {
          if (pRes.success && pRes.data) {
            handleProjectOpenSuccess(pRes.data)
            toast(`Opened project: ${pRes.data.metadata.name}`, 'success')
            setIsLaunchModalOpen(false)
          } else {
            toast(pRes.error?.message || 'Failed to open project', 'danger')
          }
        })
      }
    })
  }, [handleProjectOpenSuccess, toast])

  const handleNewProjectNameChange = useCallback(
    (name: string): void => {
      setNewProjectName(name)
      if (name.trim()) {
        setNewProjectError('')
        if (defaultLocation) {
          const separator = defaultLocation.includes('\\') ? '\\' : '/'
          setNewProjectPath(`${defaultLocation}${separator}${name}`)
        }
      } else if (defaultLocation) {
        setNewProjectPath('')
      }
    },
    [defaultLocation]
  )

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
    void (async () => {
      if (!newProjectName.trim()) {
        setNewProjectError('Project name is required')
        return
      }
      if (!newProjectPath.trim()) {
        setNewProjectError('Project directory path is required')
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

      const res = await window.api.project.create(
        newProjectName,
        newProjectPath,
        initialItems,
        initialSlidesData
      )
      if (res.success && res.data) {
        handleProjectOpenSuccess(res.data)
        toast(`Project "${res.data.metadata.name}" created successfully!`, 'success')
        setIsNewProjectModalOpen(false)
        setIsLaunchModalOpen(false)
        setNewProjectName('')
        setNewProjectPath('')
        setNewProjectError('')
        setNewProjectTemplateId('blank')
      } else {
        setNewProjectError(res.error?.message || 'Failed to create project')
      }
    })()
  }, [
    newProjectName,
    newProjectPath,
    newProjectTemplateId,
    customTemplates,
    handleProjectOpenSuccess,
    toast
  ])

  const handleCloseNewProjectDialog = useCallback((): void => {
    setIsNewProjectModalOpen(false)
    setNewProjectName('')
    setNewProjectPath('')
    setNewProjectError('')
  }, [])

  const handleOpenRecentFromLaunch = useCallback(
    (project: ProjectMetadata): void => {
      void (async () => {
        const res = await window.api.project.open(project.path)
        if (res.success && res.data) {
          handleProjectOpenSuccess(res.data)
          toast(`Opened project: ${res.data.metadata.name}`, 'success')
          setIsLaunchModalOpen(false)
        } else {
          toast(res.error?.message || 'Failed to open project', 'danger')
          const updated = recentProjects.filter((p) => p.path !== project.path)
          void updateSettings({ recentProjects: updated })
        }
      })()
    },
    [handleProjectOpenSuccess, toast, recentProjects, updateSettings]
  )

  const handleSavePlan = useCallback((): void => {
    const currentSlides = useServiceFlowStore.getState().slidesByItemId
    window.api.project.save(activeProject, items, currentSlides).then((res) => {
      if (res.success && res.data) {
        setActiveProject(res.data)
        addRecentProject(res.data)
        setHasUnsavedChanges(false)
        toast('Project saved successfully!', 'success')
      } else if (res.error?.message !== 'Save canceled') {
        toast(res.error?.message || 'Failed to save project', 'danger')
      }
    })
  }, [activeProject, items, addRecentProject, toast])

  const handleApplyTemplate = useCallback(
    (templateId: string): void => {
      void (async () => {
        const selectedTemplate = [...PRESET_TEMPLATES, ...customTemplates].find(
          (t) => t.id === templateId
        )
        if (!selectedTemplate) return

        // 1. Wipe existing timeline items and slide contents
        clearAllSlides()

        // 2. Generate template items and slides (fit+paginate generated plain text)
        const settings = useSettingsStore.getState()
        const { items: newItems, slidesByItemId: newSlidesByItemId } =
          await expandServiceTemplateWithDisplayFit(selectedTemplate, {
            templates: settings.displayTemplates,
            assignments: settings.displayTemplateAssignments,
            defaultPresentationFont: settings.defaultPresentationFont
          })
        replaceAllSlides(newSlidesByItemId)

        // 3. Update store timeline
        setItems(newItems, true)
        clearHistory()

        // 4. Update selections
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
      clearAllSlides,
      replaceAllSlides,
      setItems,
      clearHistory,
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
      const songState = useSongStore.getState()
      const slideState = useSlideStore.getState()
      const mediaState = useMediaStore.getState()

      // Warm caches if empty (non-blocking best-effort)
      if (songState.songs.length === 0) void songState.fetchSongs()
      if (slideState.slidesList.length === 0) void slideState.fetchSlides()
      if (mediaState.recentUploads.length === 0) void mediaState.fetchRecentUploads(20)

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

  const openSongFromSearch = useCallback(
    (songId: string) => {
      const song = useSongStore.getState().songs.find((s) => s.id === songId)
      if (!song) {
        toast('Song not found in library', 'warning')
        return
      }
      handlePreviewLibrarySong(song)
    },
    [handlePreviewLibrarySong, toast]
  )

  const resolveMediaTypeForPath = useCallback(
    (filePath: string): string | null => {
      const norm = filePath.replace(/\\/g, '/').toLowerCase()
      const { mediaList, recentUploads } = useMediaStore.getState()
      const fromLibrary = [...mediaList, ...recentUploads].find(
        (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
      )
      if (fromLibrary) return fromLibrary.mediaType
      const fromService = items.find(
        (it) => it.filePath && it.filePath.replace(/\\/g, '/').toLowerCase() === norm
      )
      return fromService?.mediaType || null
    },
    [items]
  )

  const openMediaFromSearch = useCallback(
    (filePath: string) => {
      const mediaType = resolveMediaTypeForPath(filePath)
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
      resolveMediaTypeForPath,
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
        return useSongStore.getState().songs.find((s) => s.id === id) || null
      }

      const resolveMedia = (): MediaInfo | null => {
        if (result.mediaId) {
          const { mediaList, recentUploads } = useMediaStore.getState()
          return [...mediaList, ...recentUploads].find((m) => m.id === result.mediaId) || null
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

      const previewContent = (): void => {
        if (result.type === 'song' && result.songId) openSongFromSearch(result.songId)
        else if (result.type === 'media' && result.mediaPath) openMediaFromSearch(result.mediaPath)
        else if (result.type === 'slideDeck') {
          const deck = resolveDeck()
          if (deck) handlePreviewSlideDeck(deck)
          else toast('Slide deck not found', 'warning')
        } else if (result.type === 'agenda' || result.type === 'agendaSlide') {
          if (result.itemId) {
            handleSelectService(result.itemId)
            if (result.slideId) setActiveSlideId(result.slideId)
          }
        } else if (result.type === 'recent') {
          if (result.recentKind === 'song' && result.songId) openSongFromSearch(result.songId)
          else if (result.recentKind === 'media' && result.mediaPath)
            openMediaFromSearch(result.mediaPath)
        }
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
          checkUnsavedChanges(() => {
            void (async () => {
              const full = await loadFullSong(song)
              setEditingSong(full)
              setIsNewSong(false)
              setIsImportingSong(false)
              setCenterPaneTab('editor')
              clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
              setPreviewSong(full)
              setPreviewTitle('')
              const settings = useSettingsStore.getState()
              const parsedSlides = await lyricsToSlidesWithDisplayFit(
                full.lyrics,
                `${full.id}-preview`,
                {
                  templates: settings.displayTemplates,
                  assignments: settings.displayTemplateAssignments,
                  defaultPresentationFont: settings.defaultPresentationFont,
                  roleContent: { title: full.title },
                  songId: full.id,
                  songUpdatedAt: full.updatedAt
                }
              )
              setTransientPreviewSlides(parsedSlides)
              setActiveSlideId(parsedSlides[0]?.id || '')
              setActiveServiceId('')
            })()
          })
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
          toast('Presentation decks are import-only — edit outside VersAI, then re-import.', 'info')
          return
        }
        toast('Nothing to edit for this result', 'info')
      }

      const goLiveNow = (): void => {
        presentPreview()
        toast('Went live with current preview!', 'success')
      }

      // Standalone action: rows from `action:` prefix
      if (result.type === 'action') {
        const id = result.actionId
        if (id === 'preview' || action === 'preview') {
          toast('Select a content result to preview', 'info')
          return
        }
        if (id === 'go-live' || action === 'goLive') {
          goLiveNow()
          return
        }
        if (id === 'add-to-flow' || action === 'add') {
          toast('Select a song, media, or slide result to add', 'info')
          return
        }
        if (id === 'edit' || action === 'edit') {
          toast('Select a song result to edit', 'info')
          return
        }
        return
      }

      switch (action) {
        case 'preview':
          previewContent()
          break
        case 'goLive':
          previewContent()
          // Zustand preview updates are sync — go live immediately after
          goLiveNow()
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
      openSongFromSearch,
      openMediaFromSearch,
      handlePreviewSlideDeck,
      handleSelectService,
      handleAddSongToFlow,
      handleAddMediaToFlow,
      handleAddSlideDeckToFlow,
      loadFullSong,
      setActiveSlideId,
      setTransientPreviewSlides,
      setActiveServiceId,
      setPreviewBackgroundMedia,
      checkUnsavedChanges,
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
    undo,
    redo,
    nextSlide,
    prevSlide,
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear,
    setOutputMode,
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
    setItems,
    setHasUnsavedChanges,
    setActiveProject,
    setCrashRecoveryDialog,
    setIsLaunchModalOpen,
    setIsNewProjectModalOpen,
    setIsOpeningProject,
    toast
  })

  useAppMenuActions({
    onOpenSettings: () => setIsSettingsModalOpen(true),
    onNewProject: () => setIsNewProjectModalOpen(true),
    onOpenProject: handleOpenPlan,
    onSaveProject: handleSavePlan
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

  const projectName = activeProject?.name || 'No Active Plan'

  return (
    <>
      <div className="w-full min-w-0 min-h-0 h-screen bg-background text-text-primary flex flex-col overflow-hidden relative">
        <TitleBar
          projectName={projectName}
          onNewPlan={() => setIsNewProjectModalOpen(true)}
          onOpenPlan={handleOpenPlan}
          onSavePlan={handleSavePlan}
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
              menuTriggerClassName="px-2xs py-[4px] h-auto rounded-sm text-[11px] font-medium text-text-secondary hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default"
            />
          }
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onCheckUpdates={() => toast('Checking for updates...', 'info')}
        />
        {isLaunchModalOpen && <LaunchBackdrop isDark={isDark} />}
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
          isNewSong={isNewSong}
          isImportingSong={isImportingSong}
          onNewSong={handleNewSongAction}
          onImportSong={handleImportSongAction}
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

        <RecordingPreflightDialog />
        <ProductionPreflightDialog />

        {/* 2. Main Workspace Layout */}
        <main className="flex-1 min-h-0 flex flex-col p-sm overflow-hidden relative">
          {!activeProject && (
            <div className="bg-action-warning/10 border border-action-warning/20 rounded-md px-md py-xs flex justify-between items-center gap-md text-[11px] text-action-warning select-none shrink-0 min-w-0 mb-xs">
              <div className="flex items-center gap-xs font-semibold min-w-0">
                <span className="h-1.5 w-1.5 rounded-full bg-action-warning animate-pulse shrink-0" />
                <span className="min-w-0 truncate">
                  No Active Plan: You are working in a temporary workspace. Changes will not be
                  saved.
                </span>
              </div>
              <div className="flex items-center gap-md font-bold shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsNewProjectModalOpen(true)}
                  className="h-auto p-0 text-action-warning hover:underline hover:bg-transparent hover:text-action-warning"
                >
                  Create Plan
                </Button>
                <span className="text-action-warning/30">|</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleOpenPlan}
                  className="h-auto p-0 text-action-warning hover:underline hover:bg-transparent hover:text-action-warning"
                >
                  Open Plan
                </Button>
              </div>
            </div>
          )}
          {settingsHydrated ? (
            <DockviewWorkspace
              liveTranscriptVisible={liveTranscriptVisible}
              layoutSnapshot={workspaceLayout}
              onLayoutSnapshotChange={handleWorkspaceLayoutSnapshotChange}
              onControllerReady={handleDockviewControllerReady}
              onPresenceChange={handleWorkspacePresenceChange}
              onActivePanelChange={handleWorkspaceActivePanelChange}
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
                      onRemoveItem={handleRemoveItem}
                      onReorder={setItems}
                      onDuplicateItem={handleDuplicateItem}
                      onRenameItem={handleRenameItem}
                      onMoveUp={handleMoveUp}
                      onMoveDown={handleMoveDown}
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
                      onSelectSong={handlePreviewLibrarySong}
                      onDoubleClickSong={handleAddSongToFlow}
                      onAddSelectedToFlow={() => previewSong && handleAddSongToFlow(previewSong)}
                      onAddSongToFlow={handleAddSongToFlow}
                      onDeleteSong={handleDeleteSong}
                      onEditSong={(song) => {
                        if (editingSong?.id === song.id) {
                          setCenterPaneTab('editor')
                          return
                        }
                        checkUnsavedChanges(() => {
                          void (async () => {
                            const full = await loadFullSong(song)
                            setEditingSong(full)
                            setIsNewSong(false)
                            setIsImportingSong(false)
                            setCenterPaneTab('editor')
                            clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)

                            setPreviewSong(full)
                            setPreviewTitle('')
                            const settings = useSettingsStore.getState()
                            const parsedSlides = await lyricsToSlidesWithDisplayFit(
                              full.lyrics,
                              `${full.id}-preview`,
                              {
                                templates: settings.displayTemplates,
                                assignments: settings.displayTemplateAssignments,
                                defaultPresentationFont: settings.defaultPresentationFont,
                                roleContent: { title: full.title },
                                songId: full.id,
                                songUpdatedAt: full.updatedAt
                              }
                            )
                            setTransientPreviewSlides(parsedSlides)
                            setActiveSlideId(parsedSlides[0]?.id || '')
                            setActiveServiceId('')
                          })()
                        })
                      }}
                      onExportSong={handleExportSong}
                      activeTab={activeLibraryTab}
                      onTabChange={(tab) => {
                        if (tab === 'scriptures') {
                          checkUnsavedChanges(() => {
                            setActiveLibraryTab(tab)
                            setCenterPaneTab('scriptures')
                            setEditingSong(null)
                            setIsNewSong(false)
                          })
                        } else {
                          setActiveLibraryTab(tab)
                          if (centerPaneTab === 'scriptures') {
                            setCenterPaneTab('slides')
                          }
                        }
                      }}
                      selectedSongId={previewSong?.id}
                      onPreviewScripture={handlePreviewScripture}
                      onAddScriptureToFlow={handleAddScriptureToFlow}
                      projectId={activeProject?.id}
                    />
                  </PanelErrorBoundary>
                ),
                'live-transcript': (
                  <PanelErrorBoundary area="transcription" onError={logPanelError}>
                    <LiveTranscriptPanel />
                  </PanelErrorBoundary>
                ),
                'output-preview': (
                  <PanelErrorBoundary area="displays" onError={logPanelError}>
                    <OutputPreviewColumn onAcceptSuggestion={handleAcceptSuggestion} />
                  </PanelErrorBoundary>
                ),
                'editor-viewer': (
                  <PanelErrorBoundary
                    area="editors"
                    onError={logPanelError}
                    onRemoveItem={
                      editingSlideDeck !== null || editingSong !== null || isNewSong
                        ? () => {
                            checkUnsavedChanges(() => {
                              setEditingSlideDeck(null)
                              setIsSlideEditorDirty(false)
                              setEditingSong(null)
                              setIsNewSong(false)
                              setIsSongEditorDirty(false)
                            })
                          }
                        : undefined
                    }
                  >
                    {editingSlideDeck !== null ? (
                      <SlideDeckEditor
                        key={editingSlideDeck.id}
                        deck={editingSlideDeck}
                        onSave={handleSaveSlideDeck}
                        onClose={() => {
                          setEditingSlideDeck(null)
                          setIsSlideEditorDirty(false)
                        }}
                        onDirtyChange={setIsSlideEditorDirty}
                      />
                    ) : editingSong !== null || isNewSong ? (
                      <div className="flex flex-col h-full bg-background overflow-hidden">
                        <div className="border-b border-border-subtle bg-background-secondary/30 flex justify-between items-center shrink-0">
                          <div className="flex-1">
                            <Tabs
                              variant="underline"
                              className="border-none w-auto"
                              activeId={centerPaneTab}
                              onChange={(id) =>
                                setCenterPaneTab(
                                  id as 'slides' | 'editor' | 'scriptures' | 'deck-editor'
                                )
                              }
                              items={[
                                {
                                  id: 'editor',
                                  label: (
                                    <span className="uppercase tracking-wider text-xs font-bold">
                                      Song Editor: {editingSong ? editingSong.title : 'New Song'}
                                    </span>
                                  )
                                },
                                {
                                  id: 'slides',
                                  label: (
                                    <span className="uppercase tracking-wider text-xs font-bold">
                                      Slide Viewer
                                    </span>
                                  )
                                }
                              ]}
                            />
                          </div>
                        </div>
                        <div className="flex-1 min-h-0 relative">
                          {centerPaneTab === 'editor' ? (
                            <SongEditor
                              ref={songEditorRef}
                              key={editingSong ? editingSong.id : 'new-song'}
                              song={editingSong}
                              onSave={handleSaveSong}
                              onCancel={() => {
                                checkUnsavedChanges(() => {
                                  setEditingSong(null)
                                  setIsNewSong(false)
                                })
                              }}
                              onDelete={handleDeleteSong}
                              onDirtyChange={setIsSongEditorDirty}
                            />
                          ) : (
                            <SlideEditor
                              slides={previewSlides}
                              activeSlideId={activeSlideId}
                              liveSlideId={liveSlideId}
                              onSelectSlide={setActiveSlideId}
                              onDoubleClickSlide={handleDoubleClickSlide}
                              serviceTitle={
                                previewTitle ||
                                (previewSong
                                  ? `Preview: ${previewSong.title}`
                                  : activeServiceItem.title)
                              }
                              isImported={
                                previewSlideDeck ? isImportedDeck(previewSlideDeck) : false
                              }
                              isPdf={previewSlideDeck ? isPdfDeck(previewSlideDeck) : false}
                              onConvertToNative={
                                previewSlideDeck &&
                                isImportedDeck(previewSlideDeck) &&
                                !isPdfDeck(previewSlideDeck)
                                  ? () => handleConvertToNative(previewSlideDeck)
                                  : undefined
                              }
                            />
                          )}
                        </div>
                      </div>
                    ) : activeLibraryTab === 'scriptures' ? (
                      <ScriptureViewer
                        key={`${primaryTranslationId ?? ''}-${activeBook?.bookNumber ?? ''}`}
                        onPreviewScripture={handlePreviewScripture}
                        onAddScriptureToFlow={handleAddScriptureToFlow}
                        projectId={activeProject?.id}
                      />
                    ) : isPlayableMediaPath(previewBackgroundMedia) &&
                      isForegroundMediaPath(
                        previewBackgroundMedia,
                        resolveMediaTypeForPath(previewBackgroundMedia)
                      ) &&
                      !previewSong &&
                      !previewSlideDeck ? (
                      <MediaPreview
                        mediaPath={previewBackgroundMedia}
                        slideText={previewSlides.find((s) => s.id === activeSlideId)?.text || ''}
                        activeSlide={previewSlides.find((s) => s.id === activeSlideId)}
                        isScripture={activeServiceItem?.type === 'scripture'}
                        contentType={
                          activeServiceItem?.type === 'media' ? 'media' : activeServiceItem?.type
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
                          previewSlideDeck && !isImportedDeck(previewSlideDeck)
                            ? () => handleEditSlideDeck(previewSlideDeck)
                            : undefined
                        }
                        isImported={previewSlideDeck ? isImportedDeck(previewSlideDeck) : false}
                        isPdf={previewSlideDeck ? isPdfDeck(previewSlideDeck) : false}
                        onConvertToNative={
                          previewSlideDeck &&
                          isImportedDeck(previewSlideDeck) &&
                          !isPdfDeck(previewSlideDeck)
                            ? () => handleConvertToNative(previewSlideDeck)
                            : undefined
                        }
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center bg-background text-text-muted select-none p-lg text-center gap-xs">
                        <TextT size={32} className="text-text-muted/40 mb-xs" />
                        <span className="text-xs font-semibold text-text-primary">
                          No Song Selected
                        </span>
                        <span className="text-[10px] text-text-muted max-w-[280px]">
                          Select a song or slide deck, or an item in the Agenda to view its slides.
                        </span>
                      </div>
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
                          const label =
                            options?.title ||
                            selection.replace(/\\/g, '/').split('/').pop()?.split('.').shift() ||
                            selection
                          toast(`Background set to "${label}"`, 'success')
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
          ) : (
            <div
              className="h-full w-full min-h-0 min-w-0 flex-1"
              data-testid="dockview-workspace-pending"
              aria-hidden
            />
          )}
        </main>

        <WorkspaceFooter
          outputs={outputs}
          ndiPhase={ndiPhase}
          shortcuts={shortcuts}
          isClear={isClear}
          isLogoOnly={isLogoOnly}
          isBlackout={isBlackout}
          onToggleClear={() => {
            if (isClear) {
              setOutputMode('live')
            } else {
              setClear()
            }
          }}
          onToggleLogo={() => setLogoOnly(!isLogoOnly)}
          onToggleBlackout={() => setBlackout(!isBlackout)}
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
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        screens={screens}
        onProjectOpenSuccess={handleProjectOpenSuccess}
        onDismissLaunch={() => setIsLaunchModalOpen(false)}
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
        onOpenRecent={handleOpenRecentFromLaunch}
      />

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

      <UnsavedChangesDialog
        isOpen={unsavedChangesDialog.isOpen}
        title={unsavedChangesDialog.title}
        onClose={() => setUnsavedChangesDialog({ isOpen: false })}
        onDiscard={unsavedChangesDialog.onConfirm}
        onSave={unsavedChangesDialog.onSaveAndConfirm}
      />

      <CrashRecoveryDialog
        isOpen={crashRecoveryDialog.isOpen}
        onClose={() => {
          if (crashRecoveryDialog.onDiscard) {
            crashRecoveryDialog.onDiscard()
          } else {
            setCrashRecoveryDialog({ isOpen: false })
          }
        }}
        projectName={crashRecoveryDialog.summary?.projectName || 'Untitled session'}
        savedAtLabel={formatAutosaveSavedAt(crashRecoveryDialog.summary?.savedAt)}
        itemCount={
          typeof crashRecoveryDialog.summary?.itemCount === 'number'
            ? crashRecoveryDialog.summary.itemCount
            : undefined
        }
        onDiscard={crashRecoveryDialog.onDiscard}
        onRestore={crashRecoveryDialog.onRestore}
      />

      <ScriptureStyleDialog
        isOpen={isScriptureStyleModalOpen}
        onClose={() => setIsScriptureStyleModalOpen(false)}
      />

      <SongImportReviewDialog
        isOpen={importReviewDialog.isOpen}
        onClose={() => setImportReviewDialog({ isOpen: false, reports: [], songs: [] })}
        reports={importReviewDialog.reports}
        songCount={importReviewDialog.songs.length}
        onConfirm={() => {
          if (importReviewDialog.onConfirm) void importReviewDialog.onConfirm()
        }}
      />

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
