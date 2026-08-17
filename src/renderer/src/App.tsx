import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { parseImportedSong, serializeSongToTxt, serializeSongToJson } from './utils/songIO'
import { lyricsToSlides } from './utils/lyricsToSlides'
import { parseSlideDeckContent } from './utils/parseSlideDeckContent'
import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from './utils/outputPayloads'
import { usePresentLive } from './live/usePresentLive'
import { useAddToAgenda } from './agenda/useAddToAgenda'
import { useTheme } from './hooks/useTheme'
import { useToast, WorkspaceLayout, Tabs, PanelErrorBoundary } from './components/ui'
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
import { ScriptureStyleDialog } from './components/workspace/dialogs/ScriptureStyleDialog'
import { PRESET_TEMPLATES, expandServiceTemplate } from './templates/presetTemplates'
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
import { diagLog, logPanelError, logPerfMs, sampleMemoryUsage } from './diagnostics/log'
import { createStartupTiming } from './boot/startupTiming'
import { startPerfTimer, formatMemorySample, readJsHeapMemory } from './boot/perfMetrics'
import { mergeAudienceDisplayId, openEnabledOutputWindows } from './outputs/openEnabledOutputs'
import { OutputPreview } from './components/workspace/OutputPreview'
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
import { LeftPanelStack } from './components/workspace/LeftPanelStack'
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
  useSlideStore
} from './stores'
import {
  AutosaveEngine,
  buildAutosaveSnapshot,
  classifyItemsChange,
  applySessionRestore,
  formatAutosaveSavedAt
} from './autosave'
import type { AutosaveStatus, AutosaveProbeSummary, AutosaveSnapshot } from '../../shared/types'
import {
  JUMP_SLIDE_ACTIONS,
  matchShortcut,
  mergeWithDefaults,
  resolveJumpSlideIndex,
  jumpSlideIndex
} from '../../shared/keyboardShortcuts'

/** Shared boot clock for VRS-067 timing diagnostics (signalReady vs last-project). */
const startupTiming = createStartupTiming()

let deferredOutputsScheduled = false

/** Open enabled output windows once after operator-ready (idle), not on settings hydrate. */
function scheduleDeferredEnabledOutputs(): void {
  if (deferredOutputsScheduled) return
  deferredOutputsScheduled = true

  const run = (): void => {
    const current = useSettingsStore.getState()
    void openEnabledOutputWindows(current.outputs, {
      updateAudienceDisplayId: async (displayId) => {
        const outs = useSettingsStore.getState().outputs
        if (!outs) return
        await useSettingsStore.getState().updateSettings({
          outputs: mergeAudienceDisplayId(outs, displayId)
        })
      }
    })
  }

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 5000 })
  } else {
    setTimeout(run, 2500)
  }
}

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

  const { fetchInstalled } = useBibleStore()

  // --- UI Preferences Modal States ---
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [screens, setScreens] = useState<DisplayInfo[]>([])
  const knownDisplayIdsRef = useRef<Set<number> | null>(null)

  useEffect(() => {
    window.api.display?.getScreens().then((res) => {
      if (res.success && res.data) {
        setScreens(res.data)
        if (knownDisplayIdsRef.current === null) {
          knownDisplayIdsRef.current = new Set(res.data.map((d) => d.id))
        }
      }
    })
  }, [])

  useEffect(() => {
    if (isSettingsModalOpen) {
      window.api.display.getScreens().then((res) => {
        if (res.success && res.data) {
          setScreens(res.data)
        }
      })
    }
  }, [isSettingsModalOpen])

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

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (isSongEditorDirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isSongEditorDirty])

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
  const activeProjectRef = useRef<ProjectMetadata | null>(null)
  const autosaveEngineRef = useRef<AutosaveEngine | null>(null)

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
    slides,
    activeSlideId,
    liveSlideId,
    countdownTimeLeft,
    isTimerActive,
    setLoop,
    setSlides,
    setActiveSlideId,
    nextSlide,
    prevSlide,
    nextPreviewSlide,
    prevPreviewSlide,
    startTimer,
    stopTimer,
    resetTimer,
    timerPresets,
    addTimerPreset,
    removeTimerPreset
  } = usePresentationStore()
  const {
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear,
    setOutputMode,
    setLiveOutputText
  } = useOutputStore()
  const { previewBackgroundMedia, setPreviewBackgroundMedia } = useMediaStore()
  const {
    panelStates,
    recentProjects,
    startupBehavior,
    updateSettings,
    updatePanelStates,
    addRecentProject,
    shortcuts,
    defaultLocation,
    customTemplates,
    defaultTransition,
    defaultTransitionDuration,
    outputs
  } = useSettingsStore()

  // Scripture viewer reactive hooks
  const activeBook = useScriptureStore((state) => state.activeBook)
  const activeChapter = useScriptureStore((state) => state.activeChapter)
  const selectedVerseStart = useScriptureStore((state) => state.selectedVerseStart)
  const selectedVerseEnd = useScriptureStore((state) => state.selectedVerseEnd)
  const activeTranslationId = useBibleStore((state) => state.activeTranslationId)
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

  useEffect(() => {
    fetchInstalled()
    const timer = setTimeout(() => {
      const signalReadyMs = startupTiming.mark('signal_ready_ms')
      diagLog.info('system', 'signal_ready_ms', { signal_ready_ms: signalReadyMs })
      window.api.app.signalReady()
    }, 500)
    return () => clearTimeout(timer)
  }, [fetchInstalled])

  // Active Service / Slide resolution helpers
  // Load scripture recents when active project changes
  useEffect(() => {
    if (activeProject?.id) {
      useScriptureStore.getState().loadRecentsForProject(activeProject.id)
    }
  }, [activeProject?.id])

  useEffect(() => {
    activeProjectRef.current = activeProject
  }, [activeProject])
  // Tiered autosave (VRS-062): structure/selection → immediate; editor text → debounced
  useEffect(() => {
    const engine = new AutosaveEngine({
      getSnapshot: () => {
        const flow = useServiceFlowStore.getState()
        const presentation = usePresentationStore.getState()
        const settings = useSettingsStore.getState()
        return buildAutosaveSnapshot({
          project: activeProjectRef.current,
          items: flow.items,
          slidesByItemId: flow.slidesByItemId,
          session: {
            activeId: flow.activeId,
            liveId: flow.liveId,
            activeSlideId: presentation.activeSlideId,
            liveSlideId: presentation.liveSlideId,
            selectedTab: settings.selectedTab,
            panelStates: settings.panelStates
          }
        })
      },
      write: (snapshot) => window.api.project.autosave(snapshot),
      onStatus: (status) => setAutosaveStatus(status),
      isEnabled: () => true
    })
    autosaveEngineRef.current = engine

    let prevFlow = useServiceFlowStore.getState()
    const unsubFlow = useServiceFlowStore.subscribe((state) => {
      if (state.items !== prevFlow.items) {
        engine.schedule(classifyItemsChange(prevFlow.items, state.items))
      } else if (state.slidesByItemId !== prevFlow.slidesByItemId) {
        engine.schedule('debounced')
      } else if (state.activeId !== prevFlow.activeId || state.liveId !== prevFlow.liveId) {
        engine.schedule('immediate')
      }
      prevFlow = state
    })

    let prevPresentation = usePresentationStore.getState()
    const unsubPresentation = usePresentationStore.subscribe((state) => {
      if (
        state.activeSlideId !== prevPresentation.activeSlideId ||
        state.liveSlideId !== prevPresentation.liveSlideId
      ) {
        engine.schedule('immediate')
      }
      prevPresentation = state
    })

    let prevSettings = useSettingsStore.getState()
    const unsubSettings = useSettingsStore.subscribe((state) => {
      if (
        state.panelStates !== prevSettings.panelStates ||
        state.selectedTab !== prevSettings.selectedTab
      ) {
        engine.schedule('debounced')
      }
      prevSettings = state
    })

    const flushOnHide = (): void => {
      void autosaveEngineRef.current?.flush()
    }
    window.addEventListener('beforeunload', flushOnHide)

    return () => {
      window.removeEventListener('beforeunload', flushOnHide)
      unsubFlow()
      unsubPresentation()
      unsubSettings()
      engine.dispose()
      autosaveEngineRef.current = null
    }
  }, [])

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
          setSlides([])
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

          if (item.scriptureRef) {
            const { bookNumber, bookName, chapter, verseStart, verseEnd, translationId } =
              item.scriptureRef
            const book = {
              bookNumber,
              bookName,
              bookAbbreviation: bookName.substring(0, 3)
            }
            const { selectBook, selectChapter, setVerseRange } = useScriptureStore.getState()
            selectBook(translationId, book)
            selectChapter(translationId, chapter)
            setVerseRange(verseStart || null, verseEnd || null)
          }

          setPreviewSong(null)
          setPreviewSlideDeck(null)
          setPreviewTitle('')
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
      setSlides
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
      presentClickedSlide(slides, slideId, activeServiceId)
    },
    [slides, activeServiceId, presentClickedSlide]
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

          if (item.scriptureRef) {
            const { bookNumber, bookName, chapter, verseStart, verseEnd, translationId } =
              item.scriptureRef
            const book = {
              bookNumber,
              bookName,
              bookAbbreviation: bookName.substring(0, 3)
            }
            const { selectBook, selectChapter, setVerseRange } = useScriptureStore.getState()
            selectBook(translationId, book)
            selectChapter(translationId, chapter)
            setVerseRange(verseStart || null, verseEnd || null)
          }

          setPreviewSong(null)
          setPreviewTitle('')
          const itemSlides = getSlidesForItem(itemId)
          const firstSlide = itemSlides[0]

          // Set preview state
          setActiveServiceId(itemId)
          setSlides(itemSlides)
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

        // Set preview state
        setActiveServiceId(itemId)
        setSlides(itemSlides)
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
      setSlides,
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
        const parsedSlides = lyricsToSlides(full.lyrics, `${full.id}-preview`)

        setSlides(parsedSlides)
        setActiveSlideId(parsedSlides[0]?.id || '')
        setActiveServiceId('')
      })()
    },
    [
      loadFullSong,
      editingSong,
      isNewSong,
      setSlides,
      setActiveSlideId,
      setActiveServiceId,
      setCenterPaneTab,
      setPreviewBackgroundMedia,
      setActiveLibraryTab
    ]
  )

  const handlePreviewScripture = useCallback(
    (title: string, scriptureSlides: ProjectSlide[]): void => {
      // Scripture viewer owns the center pane — clear foreground media overlay
      clearForegroundPreviewBackgroundIfNeeded(setPreviewBackgroundMedia)
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewTitle(title)
      setSlides(scriptureSlides)
      setActiveSlideId(scriptureSlides[0]?.id || '')

      const activeItem = items.find((it) => it.id === activeServiceId)
      const isViewingActiveServiceScripture =
        activeItem &&
        activeItem.type === 'scripture' &&
        activeItem.scriptureRef &&
        activeBook &&
        activeItem.scriptureRef.bookNumber === activeBook.bookNumber &&
        activeItem.scriptureRef.chapter === activeChapter &&
        activeItem.scriptureRef.verseStart === selectedVerseStart &&
        activeItem.scriptureRef.verseEnd === selectedVerseEnd &&
        activeItem.scriptureRef.translationId === activeTranslationId

      if (!isViewingActiveServiceScripture) {
        setActiveServiceId('')
      }
    },
    [
      items,
      activeServiceId,
      activeBook,
      activeChapter,
      selectedVerseStart,
      selectedVerseEnd,
      activeTranslationId,
      setSlides,
      setActiveSlideId,
      setActiveServiceId,
      setPreviewBackgroundMedia
    ]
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

      setSlides(parsed.slides)
      setLoop(parsed.loop)
      setActiveSlideId(parsed.slides[0]?.id || '')
      setActiveServiceId('')
      setActiveLibraryTab('songs')
      setCenterPaneTab('slides')
    },
    [
      setSlides,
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

          const payload = JSON.stringify({
            type: 'native',
            loop: parsed.loop !== undefined ? parsed.loop : true,
            slides: nativeSlides
          })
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
            setSlides(parsed.slides)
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
    [previewSlideDeck, setSlides, setLoop, setActiveSlideId, toast]
  )

  const handleSaveSong = useCallback(
    async (
      songData: {
        title: string
        artist: string | null
        composer: string | null
        lyrics: string | null
        verseArrangement: string | null
        isFavorite: boolean
      },
      tags: string[]
    ): Promise<void> => {
      const { createSong, updateSong } = useSongStore.getState()

      if (isNewSong) {
        const newId = `song-${Date.now()}`
        const newSongData = {
          ...songData,
          id: newId,
          createdAt: new Date(),
          updatedAt: new Date()
        }
        const success = await createSong(newSongData, tags)
        if (success) {
          toast(`Created song "${songData.title}"`, 'success')
          setEditingSong(null)
          setIsNewSong(false)
          // Preview the newly created song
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
        const success = await updateSong(editingSong.id, songData, tags)
        if (success) {
          toast(`Updated song "${songData.title}"`, 'success')
          setEditingSong(null)
          setIsNewSong(false)
          // Preview the updated song
          const updatedSong: SongWithTags = {
            ...editingSong,
            ...songData,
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
          setSlides([])
          setActiveSlideId('')
        }
      } else {
        toast('Failed to delete song', 'danger')
      }
    },
    [previewSong, setSlides, setActiveSlideId, toast]
  )

  const handleNewSongAction = useCallback((): void => {
    checkUnsavedChanges(() => {
      setIsNewSong(true)
      setEditingSong(null)
      setIsImportingSong(false)
      setCenterPaneTab('editor')
    })
  }, [checkUnsavedChanges])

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

      try {
        const parsedSongs = parseImportedSong(readRes.data, fileName)
        if (parsedSongs.length === 0) {
          toast('No songs found in the selected file.', 'warning')
          return
        }

        if (parsedSongs.length === 1) {
          const imported = parsedSongs[0]
          const tempSong: SongWithTags = {
            id: `imported-${Date.now()}`,
            title: imported.title,
            artist: imported.artist,
            composer: imported.composer,
            lyrics: imported.lyrics,
            verseArrangement: imported.verseArrangement,
            isFavorite: false,
            createdAt: new Date(),
            updatedAt: new Date(),
            tags: imported.tagNames.map((t, idx) => ({
              id: `tag-temp-${idx}-${Date.now()}`,
              name: t,
              createdAt: new Date()
            }))
          }
          setIsNewSong(true)
          setEditingSong(tempSong)
          setIsImportingSong(false)
          setCenterPaneTab('editor')
          toast(`Loaded imported song "${tempSong.title}" for review.`, 'success')
        } else {
          const { createSong, fetchSongs } = useSongStore.getState()
          let successCount = 0
          for (const imported of parsedSongs) {
            const newId = `song-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
            const success = await createSong(
              {
                id: newId,
                title: imported.title,
                artist: imported.artist,
                composer: imported.composer,
                lyrics: imported.lyrics,
                verseArrangement: imported.verseArrangement,
                isFavorite: imported.isFavorite,
                createdAt: new Date(),
                updatedAt: new Date()
              },
              imported.tagNames,
              { skipRefresh: true }
            )
            if (success) {
              successCount++
            }
          }
          await fetchSongs()
          void window.api.songs.rebuildFts()
          toast(`Successfully bulk imported ${successCount} songs to library.`, 'success')
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        toast(`Failed to parse file: ${message}`, 'danger')
      }
    })
  }, [checkUnsavedChanges, toast])

  const handleExportSong = useCallback(
    async (song: SongWithTags): Promise<void> => {
      const full =
        song.lyrics != null ? song : (await window.api.songs.getById(song.id)).data || song
      const filters = [
        { name: 'JSON Song File', extensions: ['json'] },
        { name: 'Text Lyrics File', extensions: ['txt'] }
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
      const isJson = savePath.endsWith('.json')
      const content = isJson ? serializeSongToJson(full) : serializeSongToTxt(full)

      const writeRes = await window.api.fs.writeFile(savePath, content)
      if (writeRes.success) {
        toast(`Song exported successfully to ${savePath.split(/[/\\]/).pop()}`, 'success')
      } else {
        toast(`Export failed: ${writeRes.error?.message || 'Unknown error'}`, 'danger')
      }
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
        setSlides([])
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
    setSlides([])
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

      setItems(projectData.items, true)

      if (projectData.items.length > 0) {
        const firstItemId = projectData.items[0].id
        setActiveServiceId(firstItemId)

        const firstItemSlides = projectData.slidesData[firstItemId] || []
        const firstSlideId = firstItemSlides[0]?.id || ''
        setSlides(firstItemSlides)
        setActiveSlideId(firstSlideId)
      } else {
        setActiveServiceId('')
        setSlides([])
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
      setSlides,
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
        const expanded = expandServiceTemplate(selectedTemplate)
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
      const selectedTemplate = [...PRESET_TEMPLATES, ...customTemplates].find(
        (t) => t.id === templateId
      )
      if (!selectedTemplate) return

      // 1. Wipe existing timeline items and slide contents
      clearAllSlides()

      // 2. Generate template items and slides
      const { items: newItems, slidesByItemId: newSlidesByItemId } =
        expandServiceTemplate(selectedTemplate)
      replaceAllSlides(newSlidesByItemId)

      // 3. Update store timeline
      setItems(newItems, true)
      clearHistory()

      // 4. Update selections
      if (newItems.length > 0) {
        const firstItemId = newItems[0].id
        setActiveServiceId(firstItemId)
        const firstItemSlides = newSlidesByItemId[firstItemId] || []
        setSlides(firstItemSlides)
        setActiveSlideId(firstItemSlides[0]?.id || '')
      } else {
        setActiveServiceId('')
        setSlides([])
        setActiveSlideId('')
      }

      setHasUnsavedChanges(true)
      setIsTemplateModalOpen(false)
      toast(`Applied template: ${selectedTemplate.name}`, 'success')
    },
    [
      customTemplates,
      clearAllSlides,
      replaceAllSlides,
      setItems,
      clearHistory,
      setActiveServiceId,
      setSlides,
      setActiveSlideId,
      setHasUnsavedChanges,
      setIsTemplateModalOpen,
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
      setSlides([])
      setActiveSlideId('')
      setActiveServiceId('')
      setCenterPaneTab('slides')
    },
    [
      resolveMediaTypeForPath,
      setActiveLibraryTab,
      setPreviewBackgroundMedia,
      setSlides,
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
              const parsedSlides = lyricsToSlides(full.lyrics, `${full.id}-preview`)
              setSlides(parsedSlides)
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
      setSlides,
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

  // Handle global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      const activeShortcuts = mergeWithDefaults(shortcuts)

      // Helper to check if typing
      const isTyping = (): boolean => {
        const activeEl = document.activeElement
        return !!(
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.getAttribute('contenteditable') === 'true')
        )
      }

      // 1. Save Plan
      if (matchShortcut(e, activeShortcuts.save)) {
        e.preventDefault()
        handleSavePlan()
        return
      }

      // 2. Focus Search (binding + reserved Ctrl+K alias)
      const focusSearch = matchShortcut(e, activeShortcuts.search) || matchShortcut(e, 'Ctrl+K')
      if (focusSearch) {
        e.preventDefault()
        if (searchInputRef.current) {
          searchInputRef.current.focus()
          setIsSearchFocused(true)
        }
        return
      }

      // 3. Clear Projection
      if (matchShortcut(e, activeShortcuts.clear)) {
        if (isSearchFocused || searchQuery) {
          setSearchQuery('')
          if (searchInputRef.current) {
            searchInputRef.current.blur()
          }
          setIsSearchFocused(false)
          e.preventDefault()
        } else {
          if (isTyping()) return
          e.preventDefault()
          // Toggle: if already clear, return to live; otherwise activate clear
          if (isClear) {
            setOutputMode('live')
            toast('Resumed live output', 'info')
          } else {
            setClear()
            toast('Cleared live output display', 'warning')
          }
        }
        return
      }

      // 4. Blackout Toggle
      if (matchShortcut(e, activeShortcuts.blackout)) {
        e.preventDefault()
        const nextActive = !isBlackout
        setBlackout(nextActive)
        toast(nextActive ? 'Blackout Activated' : 'Blackout Deactivated', 'info')
        return
      }

      // 5. Logo Toggle
      if (matchShortcut(e, activeShortcuts.logo)) {
        e.preventDefault()
        const nextActive = !isLogoOnly
        setLogoOnly(nextActive)
        toast(nextActive ? 'Logo Activated' : 'Logo Deactivated', 'info')
        return
      }

      // Typing check for single-key / arrow navigation shortcuts
      if (isTyping()) return

      // Preview slide navigation (remappable)
      if (matchShortcut(e, activeShortcuts.previewNextSlide)) {
        e.preventDefault()
        nextPreviewSlide()
        return
      }

      if (matchShortcut(e, activeShortcuts.previewPrevSlide)) {
        e.preventDefault()
        prevPreviewSlide()
        return
      }

      // Digit jump 1–9 in current preview deck
      for (const jumpAction of JUMP_SLIDE_ACTIONS) {
        if (!matchShortcut(e, activeShortcuts[jumpAction])) continue
        const oneBased = jumpSlideIndex(jumpAction)
        if (oneBased === null) continue
        const idx = resolveJumpSlideIndex(oneBased, slides.length)
        e.preventDefault()
        if (idx === null) return
        setActiveSlideId(slides[idx]?.id || '')
        return
      }

      // 6. Go Live
      if (matchShortcut(e, activeShortcuts.goLive)) {
        e.preventDefault()
        presentPreview()
        toast('Went live with current preview slide!', 'success')
        return
      }

      // 7. Next Slide
      if (matchShortcut(e, activeShortcuts.nextSlide)) {
        e.preventDefault()
        nextSlide()
        return
      }

      // 8. Previous Slide
      if (matchShortcut(e, activeShortcuts.prevSlide)) {
        e.preventDefault()
        prevSlide()
        return
      }

      // 9. Standard OS Undo/Redo (non-customized)
      const isCmdOrCtrl = e.metaKey || e.ctrlKey
      if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          redo()
        } else {
          undo()
        }
        setHasUnsavedChanges(true)
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        setHasUnsavedChanges(true)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    undo,
    redo,
    nextSlide,
    prevSlide,
    setLiveOutputText,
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
    toast,
    handleSavePlan,
    presentPreview,
    nextPreviewSlide,
    prevPreviewSlide,
    slides,
    setActiveSlideId
  ])

  // Load and apply startup settings exactly once on mount
  const hasInitialized = useRef(false)
  useEffect(() => {
    if (hasInitialized.current) return
    hasInitialized.current = true

    const promptCrashRecovery = (summary?: AutosaveProbeSummary): Promise<'restore' | 'discard'> =>
      new Promise((resolve) => {
        setCrashRecoveryDialog({
          isOpen: true,
          summary,
          onRestore: () => {
            setCrashRecoveryDialog({ isOpen: false })
            resolve('restore')
          },
          onDiscard: () => {
            setCrashRecoveryDialog({ isOpen: false })
            resolve('discard')
          }
        })
      })

    const initializeApp = async (): Promise<void> => {
      // 1. Fetch configurations from backend
      await useSettingsStore.getState().loadSettings()
      const currentSettings = useSettingsStore.getState()
      const settingsMs = startupTiming.mark('boot_settings_ms')
      const operatorReadyMs = startupTiming.mark('operator_ready_ms')
      const mem = await sampleMemoryUsage()
      diagLog.info('system', 'operator_ready_ms', {
        operator_ready_ms: operatorReadyMs,
        boot_settings_ms: settingsMs,
        ...(mem ? formatMemorySample({ ...mem, ...readJsHeapMemory() }) : {})
      })

      // Defer enabled output windows until after operator-ready (idle) — not on critical path.
      scheduleDeferredEnabledOutputs()

      // 2. Crash recovery gate (VRS-063) — before last-project / dashboard / new-project
      const probeRes = await window.api.project.probeAutosave()
      if (probeRes.success && probeRes.data?.needsRecovery && probeRes.data.snapshot) {
        const snapshot: AutosaveSnapshot = probeRes.data.snapshot
        const choice = await promptCrashRecovery(probeRes.data.summary)
        if (choice === 'restore') {
          setItems([], true)
          await applySessionRestore(snapshot, {
            setActiveProject,
            addRecentProject: (project) => {
              void useSettingsStore.getState().addRecentProject(project)
            },
            clearHistory: () => useServiceFlowStore.getState().clearHistory(),
            replaceAllSlides: (record) => useServiceFlowStore.getState().replaceAllSlides(record),
            setItems: (nextItems, skipHistory) =>
              useServiceFlowStore.getState().setItems(nextItems as ProjectItem[], skipHistory),
            setActiveId: (id) => useServiceFlowStore.getState().setActiveId(id),
            setLiveId: (id) => useServiceFlowStore.getState().setLiveId(id),
            setSlides: (next) => usePresentationStore.getState().setSlides(next),
            setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id),
            setLiveSlides: (next) => usePresentationStore.getState().setLiveSlides(next),
            setLiveSlideId: (id) => usePresentationStore.getState().setLiveSlideId(id),
            setLiveOutputText: (text) => useOutputStore.getState().setLiveOutputText(text),
            updateSettings: (partial) => useSettingsStore.getState().updateSettings(partial),
            setHasUnsavedChanges
          })
          await window.api.project.discardAutosave()
          toast(
            `Restored session${probeRes.data.summary?.projectName ? `: ${probeRes.data.summary.projectName}` : ''}`,
            'success'
          )
          return
        }
        await window.api.project.discardAutosave()
      }

      // 3. Initialize timeline service list to empty
      setItems([], true)

      // 4. Handle preferred startup behavior
      if (currentSettings.startupBehavior === 'last-project') {
        const lastProject = currentSettings.recentProjects?.[0]
        if (lastProject) {
          setIsOpeningProject(true)
          toast('Opening project…', 'info')
          // Yield so chrome / Opening state can paint before heavy project.open
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          })
          const openStarted = performance.now()
          try {
            const res = await window.api.project.open(lastProject.path)
            const lastProjectMs = Math.round(performance.now() - openStarted)
            diagLog.info('system', 'last_project_ms', { last_project_ms: lastProjectMs })
            if (res.success && res.data) {
              handleProjectOpenSuccess(res.data)
              toast(`Auto-loaded last project: ${res.data.metadata.name}`, 'success')
            } else {
              toast(res.error?.message || 'Failed to auto-load last project', 'danger')
              setIsLaunchModalOpen(true)
            }
          } finally {
            setIsOpeningProject(false)
          }
        } else {
          toast('No recent project found. Showing Launch Dashboard.', 'info')
          setIsLaunchModalOpen(true)
        }
      } else if (currentSettings.startupBehavior === 'new-project') {
        setIsNewProjectModalOpen(true)
      } else {
        // 'dashboard' or undefined/default
        setIsLaunchModalOpen(true)
      }
    }

    initializeApp()
  }, [handleProjectOpenSuccess, setItems, toast])

  // Setup app IPC menu action subscriptions
  useEffect(() => {
    const unsubscribe = window.api.app.onMenuAction((action) => {
      if (action === 'open-settings') {
        setIsSettingsModalOpen(true)
      } else if (action === 'new-project') {
        setIsNewProjectModalOpen(true)
      } else if (action === 'open-project') {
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
      } else if (action === 'save-project') {
        handleSavePlan()
      }
    })

    return () => {
      unsubscribe()
    }
  }, [handleProjectOpenSuccess, handleSavePlan, toast])

  // Synchronize slides whenever activeServiceId or stored slides for that item change
  useEffect(() => {
    if (activeServiceId) {
      const currentSlidesForActive = slidesByItemId[activeServiceId] || []
      setSlides(currentSlidesForActive)

      const currentActiveId = usePresentationStore.getState().activeSlideId
      const firstSlideId = currentSlidesForActive[0]?.id || ''
      if (!currentSlidesForActive.some((s) => s.id === currentActiveId)) {
        setActiveSlideId(firstSlideId)
      }
    }
  }, [activeServiceId, slidesByItemId, setSlides, setActiveSlideId])

  // Synchronize Audience / Stage / Stream windows via Zustand subscriptions
  useEffect(() => {
    const syncAudience = (): void => {
      const { isBlackout, isLogoOnly, isClear, liveOutputText } = useOutputStore.getState()
      const { liveBackgroundMedia, playback } = useMediaStore.getState()
      const { liveSlideId, liveSlides, isTimerActive, countdownTimeLeft } =
        usePresentationStore.getState()
      const {
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs
      } = useSettingsStore.getState()

      const snapshot: OutputSnapshot = {
        isBlackout,
        isLogoOnly,
        isClear,
        liveOutputText,
        liveBackgroundMedia,
        playback,
        liveSlideId,
        liveSlides,
        isTimerActive,
        countdownTimeLeft,
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs,
        currentTime: new Date()
      }

      window.api.audience.sendSyncPayload(buildAudiencePayload(snapshot))
      window.api.stage?.sendSyncPayload(buildStagePayload(snapshot))
      window.api.stream?.sendSyncPayload(buildStreamPayload(snapshot))
    }

    const unsubOutput = useOutputStore.subscribe(syncAudience)
    const unsubMedia = useMediaStore.subscribe(syncAudience)
    const unsubPres = usePresentationStore.subscribe(syncAudience)
    const unsubSettings = useSettingsStore.subscribe(syncAudience)
    const unsubFlow = useServiceFlowStore.subscribe(syncAudience)

    // Initial sync
    syncAudience()

    return () => {
      unsubOutput()
      unsubMedia()
      unsubPres()
      unsubSettings()
      unsubFlow()
    }
  }, [])

  // Audience auto-external on newly connected monitors; stage/stream clear dead assignments
  useEffect(() => {
    if (!window.api.display?.onDisplaysChanged) return

    return window.api.display.onDisplaysChanged((displays) => {
      setScreens(displays)
      const ids = new Set(displays.map((d) => d.id))
      const primary = displays.find((d) => d.isPrimary)
      const externals = displays.filter((d) => !d.isPrimary)
      const prev = knownDisplayIdsRef.current
      const newlyAddedExternals = prev === null ? [] : externals.filter((d) => !prev.has(d.id))
      knownDisplayIdsRef.current = ids

      const current = useSettingsStore.getState().outputs
      if (!current) return

      let next = { ...current }
      let changed = false
      let audienceReopen: number | undefined | 'primary-windowed' | null = null

      ;(['stage', 'stream'] as const).forEach((role) => {
        const profile = next[role]
        if (profile?.displayId !== undefined && !ids.has(profile.displayId)) {
          next = {
            ...next,
            [role]: { ...profile, displayId: undefined, enabled: false }
          }
          changed = true
          if (role === 'stage') void window.api.stage?.closeWindow()
          if (role === 'stream') void window.api.stream?.closeWindow()
        }
      })

      const audience = next.audience
      if (audience) {
        const lostAssignment = audience.displayId !== undefined && !ids.has(audience.displayId)
        const onPrimaryOrUnset =
          audience.displayId === undefined || audience.displayId === primary?.id
        const alreadyOnExternal =
          audience.displayId !== undefined && externals.some((e) => e.id === audience.displayId)

        if (
          audience.enabled &&
          newlyAddedExternals.length > 0 &&
          !alreadyOnExternal &&
          (onPrimaryOrUnset || lostAssignment)
        ) {
          const target = newlyAddedExternals[0]
          next = {
            ...next,
            audience: { ...audience, displayId: target.id, enabled: true }
          }
          changed = true
          audienceReopen = target.id
          toast(`Audience moved to ${target.label}`, 'success')
        } else if (lostAssignment) {
          next = {
            ...next,
            audience: { ...audience, displayId: undefined }
          }
          changed = true
          if (audience.enabled) {
            audienceReopen = 'primary-windowed'
            toast(
              'External display disconnected — Audience is windowed on this screen. Reassign a display in Settings when ready.',
              'warning'
            )
          }
        }
      }

      if (changed) {
        void updateSettings({ outputs: next }).then(() => {
          if (audienceReopen === 'primary-windowed') {
            void window.api.audience.openWindow(undefined)
          } else if (typeof audienceReopen === 'number') {
            void window.api.audience.openWindow(audienceReopen)
          }
        })
      }
    })
  }, [toast, updateSettings])

  const projectName = activeProject?.name || 'No Active Plan'

  const isOutputVisible = !panelStates?.topCenterCollapsed
  const handleToggleOutput = (): void => {
    // Panel collapse only — never opens/closes external output windows
    updatePanelStates({ topCenterCollapsed: isOutputVisible })
  }

  const isEditorFocused = panelStates?.leftCollapsed && panelStates?.bottomCollapsed
  const handleToggleEditorFocus = (): void => {
    if (isEditorFocused) {
      updatePanelStates({ leftCollapsed: false, bottomCollapsed: false })
    } else {
      updatePanelStates({ leftCollapsed: true, bottomCollapsed: true })
    }
  }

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
          onToggleMonitor={handleToggleOutput}
          isMonitorActive={isOutputVisible}
          onToggleTextTool={handleToggleEditorFocus}
          isTextToolActive={isEditorFocused}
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
          isOutputVisible={isOutputVisible}
          onToggleOutput={handleToggleOutput}
          isEditorFocused={isEditorFocused}
          onToggleEditorFocus={handleToggleEditorFocus}
          isTimerActive={isTimerActive}
          countdownTimeLeft={countdownTimeLeft}
          timerPresets={timerPresets}
          onStartTimer={startTimer}
          onStopTimer={stopTimer}
          onResetTimer={resetTimer}
          onRemoveTimerPreset={removeTimerPreset}
          onAddTimerPreset={addTimerPreset}
          onNotify={toast}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          theme={theme}
          onThemeChange={setTheme}
        />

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
                <button
                  onClick={() => setIsNewProjectModalOpen(true)}
                  className="hover:underline cursor-pointer bg-transparent border-0 p-0 text-action-warning"
                >
                  Create Plan
                </button>
                <span className="text-action-warning/30">|</span>
                <button
                  onClick={handleOpenPlan}
                  className="hover:underline cursor-pointer bg-transparent border-0 p-0 text-action-warning"
                >
                  Open Plan
                </button>
              </div>
            </div>
          )}
          <WorkspaceLayout
            left={
              <LeftPanelStack
                renderServiceFlow={(dragHandle) => (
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
                      dragHandle={dragHandle}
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
                )}
                renderLibraryBrowser={(dragHandle) => (
                  <PanelErrorBoundary
                    area={activeLibraryTab === 'scriptures' ? 'scripture' : 'database'}
                    onError={logPanelError}
                  >
                    <SongLibraryBrowser
                      dragHandle={dragHandle}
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
                            const parsedSlides = lyricsToSlides(full.lyrics, `${full.id}-preview`)
                            setSlides(parsedSlides)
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
                )}
              />
            }
            leftCollapsed={panelStates?.leftCollapsed}
            onLeftCollapseChange={(collapsed) => updatePanelStates({ leftCollapsed: collapsed })}
            topCenter={
              <PanelErrorBoundary area="displays" onError={logPanelError}>
                <OutputPreview />
              </PanelErrorBoundary>
            }
            topCenterCollapsed={panelStates?.topCenterCollapsed}
            onTopCenterCollapseChange={(collapsed) =>
              updatePanelStates({ topCenterCollapsed: collapsed })
            }
            bottomCenter={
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
                          slides={slides}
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
                      )}
                    </div>
                  </div>
                ) : activeLibraryTab === 'scriptures' ? (
                  <ScriptureViewer
                    key={`${activeBook?.bookNumber ?? ''}-${activeChapter ?? ''}`}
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
                    slideText={slides.find((s) => s.id === activeSlideId)?.text || ''}
                    activeSlide={slides.find((s) => s.id === activeSlideId)}
                    isScripture={activeServiceItem?.type === 'scripture'}
                    onGoLive={() => {
                      presentPreview()
                      toast('Sent media live!', 'success')
                    }}
                    onClose={() => {
                      setPreviewBackgroundMedia('')
                      const activeItem = items.find((it) => it.id === activeServiceId)
                      if (!activeItem || activeItem.type !== 'media') {
                        setSlides([])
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
                    slides={slides}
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
            }
            bottom={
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
                    setSlides([])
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
            }
            bottomCollapsed={panelStates?.bottomCollapsed}
            onBottomCollapseChange={(collapsed) =>
              updatePanelStates({ bottomCollapsed: collapsed })
            }
          />
        </main>

        <WorkspaceFooter
          outputs={outputs}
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
    </>
  )
}

export default App
