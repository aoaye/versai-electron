import { useEffect, useState, useRef, useCallback, useMemo } from 'react'
import { stripSectionMarkers } from './utils/lyricsParser'
import { parseImportedSong, serializeSongToTxt, serializeSongToJson } from './utils/songIO'
import { useTheme } from './hooks/useTheme'
import {
  Button,
  Input,
  useToast,
  Dialog,
  WorkspaceLayout,
  Tabs,
  PanelErrorBoundary
} from './components/ui'
import {
  Monitor,
  TextT,
  Gear,
  Trash,
  Timer,
  Plus,
  UploadSimple,
  Sliders
} from '@phosphor-icons/react'
import { ServiceFlow, ServiceItem } from './components/workspace/ServiceFlow'
import {
  ProjectData,
  ProjectMetadata,
  ServiceTemplate,
  SongWithTags,
  SlideInfo,
  ProjectSlide,
  MediaInfo,
  DisplayInfo,
  OutputProfile,
  SlideElement
} from '../../shared/types'
import type { DiagnosticStatus, DiagnosticCheckLevel } from '../../shared/diagnostics'
import {
  diagLog,
  logPanelError,
  exportDiagnostics,
  openLogsFolder,
  logPerfMs,
  sampleMemoryUsage
} from './diagnostics/log'
import { createStartupTiming } from './boot/startupTiming'
import { startPerfTimer, formatMemorySample, readJsHeapMemory } from './boot/perfMetrics'
import { mergeAudienceDisplayId, openEnabledOutputWindows } from './outputs/openEnabledOutputs'
import { OutputPreview } from './components/workspace/OutputPreview'
import { MediaBrowser } from './components/workspace/MediaBrowser'
import { SlideEditor, Slide } from './components/workspace/SlideEditor'
import { SlideDeckEditor } from './components/workspace/SlideDeckEditor'
import { MediaPreview } from './components/workspace/MediaPreview'
import {
  isForegroundMediaPath,
  isNeatConfigName,
  isPlayableMediaPath
} from './components/workspace/neatConfigs'
import { GlobalSearchBar } from './components/workspace/GlobalSearchBar'
import { GlobalSearchResult, runGlobalSearch, buildUsageSignals } from './search/globalSearch'
import { insertAfterActive, SearchResultAction } from './search/insertServiceItem'
import { TitleBar } from './components/workspace/TitleBar'
import { LeftPanelStack } from './components/workspace/LeftPanelStack'
import { SongLibraryBrowser } from './components/workspace/SongLibraryBrowser'
import { SongEditor, SongEditorRef } from './components/workspace/SongEditor'
import { ScriptureViewer } from './components/workspace/ScriptureViewer'
import versaiLogoWhite from './assets/logos/versai-white.png'
import versaiLogoBlack from './assets/logos/versai-black.png'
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

// Mock Workspace Data

const PRESET_TEMPLATES: ServiceTemplate[] = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Create a clean, empty presentation agenda.',
    items: []
  },
  {
    id: 'full-church-service',
    name: 'Full Church Service',
    description:
      'Standard liturgical template with worship sets, scripture, announcements, and sermon.',
    items: [
      {
        title: 'Welcome / Call to Worship',
        type: 'other',
        slides: ['Welcome to Worship\n\nWe are glad you are here!']
      },
      {
        title: 'Opening Hymn',
        type: 'song',
        slides: ['Opening Hymn\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nLet us prepare our hearts for worship.']
      },
      {
        title: 'Worship Set',
        type: 'song',
        slides: ['Worship Song\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Announcements',
        type: 'presentation',
        slides: ['Weekly Announcements\n\n- Upcoming Events\n- Community News']
      },
      {
        title: 'Scripture Reading',
        type: 'scripture',
        slides: ['Scripture Reading\n\n[Book Chapter:Verse]\n\n"Enter passage text here..."']
      },
      {
        title: 'Sermon',
        type: 'presentation',
        slides: ['Sermon Title\n\nSermon Notes and Key Points']
      },
      {
        title: 'Response Song',
        type: 'song',
        slides: ['Closing Hymn\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Closing Prayer & Benediction',
        type: 'other',
        slides: ['Benediction\n\nGo in peace to love and serve the Lord.']
      }
    ]
  },
  {
    id: 'worship-session',
    name: 'Worship Session',
    description: 'A template focused entirely on music worship sets.',
    items: [
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nPreparing our hearts for worship.']
      },
      {
        title: 'Praise Song 1',
        type: 'song',
        slides: ['Praise Song 1\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Praise Song 2',
        type: 'song',
        slides: ['Praise Song 2\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Worship Song 3',
        type: 'song',
        slides: ['Worship Song 3\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Worship Song 4',
        type: 'song',
        slides: ['Worship Song 4\n\nVerse 1 text...', 'Chorus\n\nChorus text...']
      },
      {
        title: 'Closing Prayer',
        type: 'other',
        slides: ['Closing Prayer\n\nDismissal and final blessings.']
      }
    ]
  },
  {
    id: 'sermon-teaching',
    name: 'Sermon/Teaching',
    description: 'Designed for teaching sessions, classes, or sermon-only presentations.',
    items: [
      {
        title: 'Welcome & Scripture',
        type: 'scripture',
        slides: ["Scripture Reading\n\nRead and reflect on God's word."]
      },
      {
        title: 'Opening Prayer',
        type: 'other',
        slides: ['Opening Prayer\n\nInviting wisdom and guidance.']
      },
      {
        title: 'Sermon / Presentation',
        type: 'presentation',
        slides: ['Presentation Title\n\nKey details and teachings...']
      },
      {
        title: 'Closing Prayer',
        type: 'other',
        slides: ['Closing Prayer\n\nFinal thoughts and dismissal.']
      }
    ]
  },
  {
    id: 'media-announcement',
    name: 'Media/Announcement',
    description: 'Ideal for announcement loops and media preshows.',
    items: [
      {
        title: 'Welcome Slide',
        type: 'presentation',
        slides: ['Welcome to VersAI\n\nPreshow slides starting soon.']
      },
      {
        title: 'Announcement Loop',
        type: 'presentation',
        slides: ['Weekly Announcements\n\nSlide 1 details...', 'Slide 2 details...']
      },
      {
        title: 'Media Presentation',
        type: 'presentation',
        slides: ['Special Presentation\n\nFeaturing media showcase.']
      },
      { title: 'Outro Slide', type: 'other', slides: ['Thank You\n\nHave a blessed week!'] }
    ]
  }
]

const defaultShortcuts = {
  nextSlide: 'ArrowRight',
  prevSlide: 'ArrowLeft',
  goLive: 'Space',
  blackout: 'Ctrl+B',
  logo: 'Ctrl+L',
  clear: 'Escape',
  save: 'Ctrl+S',
  search: 'Ctrl+F'
}

const matchShortcut = (e: KeyboardEvent, binding: string): boolean => {
  const parts = binding.split('+')
  const baseKey = parts[parts.length - 1]

  const needCtrl = parts.includes('Ctrl')
  const needAlt = parts.includes('Alt')
  const needShift = parts.includes('Shift')

  const hasCtrl = e.ctrlKey || e.metaKey
  const hasAlt = e.altKey
  const hasShift = e.shiftKey

  if (needCtrl !== hasCtrl) return false
  if (needAlt !== hasAlt) return false
  if (needShift !== hasShift) return false

  let eventKey = e.key
  if (eventKey === ' ') eventKey = 'Space'

  if (eventKey.toLowerCase() === baseKey.toLowerCase()) return true
  if (e.code.toLowerCase() === baseKey.toLowerCase()) return true

  return false
}

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

const getPresetLabel = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (secs === 0) return `${mins} Min`
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

function App(): React.JSX.Element {
  const { theme, isDark, setTheme } = useTheme()
  const { toast, updateToast } = useToast()

  const { installedBibles, fetchInstalled, installTranslation, uninstallTranslation } =
    useBibleStore()

  // --- UI Preferences Modal States ---
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [screens, setScreens] = useState<DisplayInfo[]>([])
  const knownDisplayIdsRef = useRef<Set<number> | null>(null)
  const [diagnosticStatus, setDiagnosticStatus] = useState<DiagnosticStatus | null>(null)
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false)

  const refreshDiagnostics = useCallback(async () => {
    setDiagnosticsBusy(true)
    try {
      const res = await window.api.diagnostics.status()
      if (res.success && res.data) {
        setDiagnosticStatus(res.data)
      } else if (res.error?.message) {
        toast(`Status check failed: ${res.error.message}`, 'danger')
      }
    } finally {
      setDiagnosticsBusy(false)
    }
  }, [toast])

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
      // Defer so refreshDiagnostics setState is not synchronous in the effect body
      void Promise.resolve().then(() => refreshDiagnostics())
    }
  }, [isSettingsModalOpen, refreshDiagnostics])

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

  // Notes Modal, Clear All,  // Pre-service Countdown Timer
  const [isTimerDropdownOpen, setIsTimerDropdownOpen] = useState(false)
  const [customMin, setCustomMin] = useState<string>('5')
  const [customSec, setCustomSec] = useState<string>('0')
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

  // Shortcut Recording State
  const [activeRecordingShortcut, setActiveRecordingShortcut] = useState<string | null>(null)

  // --- Global Zustand Stores ---
  const {
    items,
    activeId: activeServiceId,
    liveId,
    slidesByItemId,
    setActiveId: setActiveServiceId,
    setLiveId,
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
    setLiveSlides,
    setLiveSlideId,
    goLive,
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
    language,
    autoUpdate,
    updateSettings,
    updatePanelStates,
    addRecentProject,
    clearRecentProjects,
    shortcuts,
    defaultLocation,
    customTemplates,
    defaultTransition,
    defaultTransitionDuration,
    performanceMode,
    bibleVersionDisplay,
    scriptureFont,
    scriptureLayout,
    scriptureBackground,
    scriptureBackgroundCustomColor,
    scriptureVerseLayout,
    outputs
  } = useSettingsStore()

  // Scripture viewer reactive hooks
  const activeBook = useScriptureStore((state) => state.activeBook)
  const activeChapter = useScriptureStore((state) => state.activeChapter)
  const selectedVerseStart = useScriptureStore((state) => state.selectedVerseStart)
  const selectedVerseEnd = useScriptureStore((state) => state.selectedVerseEnd)
  const activeTranslationId = useBibleStore((state) => state.activeTranslationId)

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

  const handleDoubleClickSlide = useCallback(
    (slideId: string): void => {
      const targetSlide = slides.find((s) => s.id === slideId)
      if (!targetSlide) return

      setLiveSlides(slides)
      setLiveSlideId(slideId)
      setLiveOutputText(targetSlide.text)
      if (activeServiceId) {
        setLiveId(activeServiceId)
      }
      useMediaStore.getState().goLiveBackgroundMedia()
    },
    [slides, setLiveSlides, setLiveSlideId, setLiveOutputText, activeServiceId, setLiveId]
  )

  const handleDoubleClickItem = useCallback(
    (itemId: string): void => {
      const item = items.find((it) => it.id === itemId)
      if (item && item.type === 'media') {
        if (item.filePath) {
          setPreviewBackgroundMedia(item.filePath)
          useMediaStore.getState().goLiveBackgroundMedia()
          setLiveId(itemId)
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

          // Set live state
          setLiveSlides(itemSlides)
          setLiveId(itemId)
          if (firstSlide) {
            setLiveSlideId(firstSlide.id)
            setLiveOutputText(firstSlide.text)
          } else {
            setLiveSlideId('')
            setLiveOutputText('')
          }
          setLoop(
            item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true
          )
          if (useMediaStore.getState().previewBackgroundMedia) {
            useMediaStore.getState().goLiveBackgroundMedia()
          }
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

        // Set live state
        setLiveSlides(itemSlides)
        setLiveId(itemId)
        if (firstSlide) {
          setLiveSlideId(firstSlide.id)
          setLiveOutputText(firstSlide.text)
        } else {
          setLiveSlideId('')
          setLiveOutputText('')
        }
        setLoop(item && item.type === 'presentation' && item.loop !== undefined ? item.loop : true)
        if (useMediaStore.getState().previewBackgroundMedia) {
          useMediaStore.getState().goLiveBackgroundMedia()
        }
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
      setLiveSlides,
      setLiveId,
      setLiveSlideId,
      setLiveOutputText,
      setLoop,
      setPreviewBackgroundMedia,
      toast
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
        const cleanLyrics = full.lyrics ? stripSectionMarkers(full.lyrics) : ''
        const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
        const parsedSlides = verses.map((verse, index) => ({
          id: `${full.id}-preview-${index + 1}`,
          text: verse.trim()
        }))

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
    (title: string, scriptureSlides: { id: string; text: string }[]): void => {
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

  const handleAddScriptureToFlow = useCallback(
    (title: string, scriptureSlides: { id: string; text: string }[]): void => {
      const newItemId = `scripture-${Date.now()}`
      const scriptureStore = useScriptureStore.getState()
      const bibleStore = useBibleStore.getState()

      const newItem: ServiceItem = {
        id: newItemId,
        title,
        type: 'scripture',
        scriptureRef:
          scriptureStore.activeBook && scriptureStore.activeChapter
            ? {
                bookNumber: scriptureStore.activeBook.bookNumber,
                bookName: scriptureStore.activeBook.bookName,
                chapter: scriptureStore.activeChapter,
                verseStart: scriptureStore.selectedVerseStart,
                verseEnd: scriptureStore.selectedVerseEnd,
                translationId: bibleStore.activeTranslationId || ''
              }
            : undefined
      }

      setSlidesForItem(newItemId, scriptureSlides)
      setItems(insertAfterActive(items, activeServiceId, newItem))
      setHasUnsavedChanges(true)
      toast(`Added "${title}" to service flow`, 'success')

      handleSelectService(newItemId)
    },
    [items, activeServiceId, setItems, setSlidesForItem, handleSelectService, toast]
  )

  const handleAddSongToFlow = useCallback(
    (song: SongWithTags): void => {
      void (async () => {
        const full = await loadFullSong(song)
        const newItemId = `song-${full.id}-${Date.now()}`
        const cleanLyrics = full.lyrics ? stripSectionMarkers(full.lyrics) : ''
        const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
        const initialSlides = verses.map((verse, index) => ({
          id: `${newItemId}-${index + 1}`,
          text: verse.trim()
        }))

        const newItem: ServiceItem = {
          id: newItemId,
          title: full.title,
          type: 'song'
        }

        setSlidesForItem(newItemId, initialSlides)
        setItems(insertAfterActive(items, activeServiceId, newItem))
        setHasUnsavedChanges(true)

        window.api.songs.logRecentUsage(full.id).then((res) => {
          if (!res.success) {
            console.error('Failed to log song usage:', res.error)
          }
        })

        toast(`Added "${full.title}" to service flow`, 'success')

        if (items.length === 0) {
          handleSelectService(newItemId)
        }
      })()
    },
    [loadFullSong, items, activeServiceId, setItems, setSlidesForItem, handleSelectService, toast]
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

      let parsedSlides: ProjectSlide[] = []
      let loopVal = true
      if (deck.content) {
        try {
          const data = JSON.parse(deck.content)
          if (data && typeof data === 'object' && !Array.isArray(data)) {
            parsedSlides = data.slides || []
            loopVal = data.loop !== undefined ? data.loop : true
          } else if (Array.isArray(data)) {
            parsedSlides = data
          }
        } catch (e) {
          console.error('Failed to parse slide deck content:', e)
        }
      }

      if (parsedSlides.length === 0) {
        parsedSlides = [{ id: `${deck.id}-preview-1`, text: deck.title }]
      }

      setSlides(parsedSlides)
      setLoop(loopVal)
      setActiveSlideId(parsedSlides[0]?.id || '')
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

  const handleAddSlideDeckToFlow = useCallback(
    (deck: SlideInfo): void => {
      const newItemId = `presentation-${Date.now()}`
      let parsedSlides: ProjectSlide[] = []
      let loopVal = true
      if (deck.content) {
        try {
          const data = JSON.parse(deck.content)
          if (data && typeof data === 'object' && !Array.isArray(data)) {
            parsedSlides = data.slides || []
            loopVal = data.loop !== undefined ? data.loop : true
          } else if (Array.isArray(data)) {
            parsedSlides = data
          }
        } catch (e) {
          console.error('Failed to parse slide deck content:', e)
        }
      }

      if (parsedSlides.length === 0) {
        parsedSlides = [{ id: `${newItemId}-1`, text: deck.title }]
      }

      const newItem: ServiceItem = {
        id: newItemId,
        title: deck.title,
        type: 'presentation',
        loop: loopVal
      }

      setSlidesForItem(newItemId, parsedSlides)
      setItems(insertAfterActive(items, activeServiceId, newItem))
      setHasUnsavedChanges(true)
      toast(`Added "${deck.title}" to service flow`, 'success')

      handleSelectService(newItemId)
    },
    [items, activeServiceId, setItems, setSlidesForItem, handleSelectService, toast]
  )

  const handleDoubleClickMedia = useCallback(
    (filePath: string): void => {
      // Align preview + live so one shared clock drives program (no dual playback)
      setActiveLibraryTab('songs')
      setPreviewSong(null)
      setPreviewSlideDeck(null)
      setPreviewBackgroundMedia(filePath)
      useMediaStore.getState().goLiveBackgroundMedia()
      toast(`Presenting media live`, 'success')
    },
    [setPreviewBackgroundMedia, setActiveLibraryTab, toast]
  )

  const handleAddMediaToFlow = useCallback(
    (media: MediaInfo): void => {
      const newItemId = `media-${Date.now()}`
      const newItem: ServiceItem = {
        id: newItemId,
        title: media.title,
        type: 'media',
        filePath: media.filePath,
        mediaType: media.mediaType,
        loop: media.loop !== null ? !!media.loop : media.mediaType === 'background',
        preload: media.preload || 'auto'
      }

      setSlidesForItem(newItemId, [])
      setItems(insertAfterActive(items, activeServiceId, newItem))
      setHasUnsavedChanges(true)
      toast(`Added "${media.title}" to Agenda`, 'success')

      handleSelectService(newItemId)
    },
    [items, activeServiceId, setItems, setSlidesForItem, handleSelectService, toast]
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
          `This slide deck will be converted into a native VersAI slide deck. Some PowerPoint/ODP-specific formatting may be lost. Continue?`
        )
      ) {
        try {
          const parsed = JSON.parse(deck.content || '{}')

          let nativeSlides: ProjectSlide[] = []
          if (parsed.slides) {
            nativeSlides = parsed.slides.map((s: ProjectSlide) => {
              const { elements, ...rest } = s
              return {
                ...rest,
                text: elements
                  ? elements
                      .map((e: SlideElement) => e.text || '')
                      .filter(Boolean)
                      .join('\n')
                  : s.text || '',
                layout: s.layout || 'text-only'
              }
            })
          } else if (Array.isArray(parsed)) {
            nativeSlides = parsed
          }

          const payload = JSON.stringify(nativeSlides)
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
            let parsedSlides: ProjectSlide[] = []
            let loopVal = true
            try {
              const data = JSON.parse(deckContent)
              if (data && typeof data === 'object' && !Array.isArray(data)) {
                parsedSlides = data.slides || []
                loopVal = data.loop !== undefined ? data.loop : true
              } else if (Array.isArray(data)) {
                parsedSlides = data
              }
            } catch (e) {
              console.error(e)
            }
            setSlides(parsedSlides)
            setLoop(loopVal)
            setActiveSlideId(parsedSlides[0]?.id || '')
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

  const handleBulkImportSongs = useCallback(async (): Promise<void> => {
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

    const selectRes = await window.api.fs.selectFiles(filters)
    if (!selectRes.success || !selectRes.data || selectRes.data.length === 0) {
      return
    }

    const filePaths = selectRes.data
    const { createSong, fetchSongs } = useSongStore.getState()
    let successCount = 0
    let failedCount = 0
    const CHUNK = 20

    type PendingSong = {
      data: {
        id: string
        title: string
        artist: string | null
        composer: string | null
        lyrics: string | null
        verseArrangement: string | null
        isFavorite: boolean
        createdAt: Date
        updatedAt: Date
      }
      tags: string[]
    }

    const pending: PendingSong[] = []

    for (const filePath of filePaths) {
      try {
        const readRes = await window.api.fs.readFile(filePath)
        if (!readRes.success || !readRes.data) {
          failedCount++
          continue
        }

        const parts = filePath.split(/[/\\]/)
        const fileName = parts[parts.length - 1]
        const parsedSongs = parseImportedSong(readRes.data, fileName)

        for (const imported of parsedSongs) {
          pending.push({
            data: {
              id: `song-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
              title: imported.title,
              artist: imported.artist,
              composer: imported.composer,
              lyrics: imported.lyrics,
              verseArrangement: imported.verseArrangement,
              isFavorite: imported.isFavorite,
              createdAt: new Date(),
              updatedAt: new Date()
            },
            tags: imported.tagNames || []
          })
        }
      } catch {
        failedCount++
      }
    }

    const total = pending.length
    if (total === 0) {
      toast('No songs found to import.', 'warning')
      return
    }

    const toastId = toast(`Importing songs (0/${total})…`, 'info', 0)

    for (let i = 0; i < pending.length; i += CHUNK) {
      const chunk = pending.slice(i, i + CHUNK)
      for (const item of chunk) {
        const success = await createSong(item.data, item.tags, { skipRefresh: true })
        if (success) successCount++
        else failedCount++
      }
      const done = Math.min(i + CHUNK, total)
      updateToast(toastId, {
        message: `Importing songs (${done}/${total})…`,
        progress: Math.round((done / total) * 100)
      })
      await new Promise((r) => setTimeout(r, 0))
    }

    await fetchSongs()
    void window.api.songs.rebuildFts()

    if (failedCount === 0) {
      updateToast(toastId, {
        message: `Successfully imported ${successCount} songs to library.`,
        type: 'success',
        progress: 100,
        duration: 3500
      })
    } else {
      updateToast(toastId, {
        message: `Imported ${successCount} songs. ${failedCount} failed.`,
        type: 'warning',
        progress: 100,
        duration: 4500
      })
    }
  }, [toast, updateToast])

  const handleExportLibrary = useCallback(async (): Promise<void> => {
    const { songs } = useSongStore.getState()
    if (songs.length === 0) {
      toast('No songs in library to export.', 'warning')
      return
    }

    const selectRes = await window.api.fs.selectSavePath({
      title: 'Export Song Library',
      defaultPath: 'versai-song-library.json',
      filters: [{ name: 'JSON Document', extensions: ['json'] }]
    })

    if (!selectRes.success || !selectRes.data) {
      return
    }

    const savePath = selectRes.data
    const exportData = songs.map((song) => ({
      title: song.title,
      artist: song.artist,
      composer: song.composer,
      lyrics: song.lyrics,
      verseArrangement: song.verseArrangement,
      isFavorite: song.isFavorite,
      tagNames: song.tags.map((t) => t.name)
    }))

    const content = JSON.stringify(exportData, null, 2)
    const writeRes = await window.api.fs.writeFile(savePath, content)
    if (writeRes.success) {
      toast(
        `Exported ${songs.length} songs successfully to ${savePath.split(/[/\\]/).pop()}`,
        'success'
      )
    } else {
      toast(`Export failed: ${writeRes.error?.message || 'Unknown error'}`, 'danger')
    }
  }, [toast])

  const handleAddItem = (
    type: 'song' | 'scripture' | 'presentation' | 'other' | 'media-file' | 'document-file'
  ): void => {
    if (type === 'media-file') {
      window.api.fs
        .selectFile([
          {
            name: 'Media Files',
            extensions: ['mp4', 'webm', 'mov', 'png', 'jpg', 'jpeg', 'mp3', 'wav', 'ogg', 'm4a']
          }
        ])
        .then((res) => {
          if (!res.success || !res.data) return
          const filePath = res.data
          const ext = filePath.split('.').pop()?.toLowerCase() || ''
          const baseName =
            filePath.replace(/\\/g, '/').split('/').pop()?.split('.').shift() || 'Media File'

          let mediaType: 'image' | 'video' | 'audio' | 'background' = 'video'
          if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
            mediaType = 'audio'
          } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
            mediaType = 'image'
          }

          const newItemId = `media-${Date.now()}`
          const newItem: ServiceItem = {
            id: newItemId,
            title: baseName,
            type: 'media',
            filePath,
            mediaType,
            loop: false,
            preload: 'auto'
          }

          setSlidesForItem(newItemId, [])

          setItems([...items, newItem])
          setHasUnsavedChanges(true)
          toast(`Added media "${baseName}" to Agenda`, 'success')

          if (items.length === 0) {
            handleSelectService(newItemId)
          }
        })
      return
    }

    if (type === 'document-file') {
      window.api.fs
        .selectFile([
          { name: 'Document Files', extensions: ['txt', 'json', 'chordpro', 'cho', 'pro'] }
        ])
        .then(async (res) => {
          if (!res.success || !res.data) return
          const filePath = res.data
          const ext = filePath.split('.').pop()?.toLowerCase() || ''
          const baseName =
            filePath.replace(/\\/g, '/').split('/').pop()?.split('.').shift() || 'Document File'

          const readRes = await window.api.fs.readFile(filePath)
          if (!readRes.success || !readRes.data) {
            toast(`Failed to read file: ${readRes.error?.message || 'Unknown error'}`, 'danger')
            return
          }

          const contentStr = readRes.data as string
          const newItemId = `doc-${Date.now()}`

          let initialSlides: Slide[] = []
          let docType: 'song' | 'presentation' = 'presentation'
          let title = baseName

          if (ext === 'json') {
            try {
              const data = JSON.parse(contentStr) as Record<string, unknown>
              if (Array.isArray(data)) {
                initialSlides = (data as unknown[]).map((text: unknown, index: number) => {
                  const textStr =
                    typeof text === 'string'
                      ? text
                      : text &&
                          typeof text === 'object' &&
                          'text' in text &&
                          typeof (text as Record<string, unknown>).text === 'string'
                        ? String((text as Record<string, unknown>).text)
                        : JSON.stringify(text)
                  return {
                    id: `${newItemId}-${index}`,
                    text: textStr
                  }
                })
              } else if (data && typeof data === 'object') {
                if (data.type === 'song' || data.verses || data.lyrics) {
                  docType = 'song'
                  title = typeof data.title === 'string' ? data.title : baseName
                  const verses = (data.verses || data.lyrics || []) as unknown[]
                  initialSlides = verses.map((v: unknown, index: number) => {
                    if (typeof v === 'string') {
                      return { id: `${newItemId}-${index}`, text: v }
                    }
                    const vObj = v as Record<string, unknown>
                    const name =
                      typeof vObj?.name === 'string'
                        ? vObj.name
                        : typeof vObj?.label === 'string'
                          ? vObj.label
                          : ''
                    const text = typeof vObj?.text === 'string' ? vObj.text : ''
                    return {
                      id: `${newItemId}-${index}`,
                      text: name ? `${name}\n${text}` : text
                    }
                  })
                } else {
                  title = typeof data.title === 'string' ? data.title : baseName
                  const slides = (data.slides || []) as unknown[]
                  initialSlides = slides.map((s: unknown, index: number) => {
                    if (typeof s === 'string') {
                      return { id: `${newItemId}-${index}`, text: s }
                    }
                    const sObj = s as Record<string, unknown>
                    const layoutVal =
                      typeof sObj?.layout === 'string' &&
                      [
                        'text-only',
                        'image-only',
                        'split-horizontal',
                        'split-vertical',
                        'lower-third'
                      ].includes(sObj.layout)
                        ? (sObj.layout as Slide['layout'])
                        : undefined
                    return {
                      id: `${newItemId}-${index}`,
                      text: typeof sObj?.text === 'string' ? sObj.text : '',
                      layout: layoutVal,
                      imagePath: typeof sObj?.imagePath === 'string' ? sObj.imagePath : undefined
                    }
                  })
                }
              }
            } catch {
              initialSlides = [{ id: `${newItemId}-1`, text: contentStr }]
            }
          } else {
            const lines = contentStr.split('\n')
            const hasChords = lines.some((l) => l.includes('[') && l.includes(']'))

            if (hasChords || ext === 'chordpro' || ext === 'cho' || ext === 'pro') {
              docType = 'song'
              const parsedText = contentStr.replace(/\[[^\]]+\]/g, '').replace(/\{[^|}]+\}/g, '')
              const blocks = parsedText.split(/\r?\n\r?\n/).filter((b) => b.trim().length > 0)
              initialSlides = blocks.map((block, index) => ({
                id: `${newItemId}-${index}`,
                text: block.trim()
              }))
            } else {
              const blocks = contentStr.split(/\r?\n\r?\n/).filter((b) => b.trim().length > 0)
              initialSlides = blocks.map((block, index) => ({
                id: `${newItemId}-${index}`,
                text: block.trim()
              }))
            }
          }

          if (initialSlides.length === 0) {
            initialSlides = [{ id: `${newItemId}-1`, text: contentStr || 'Empty Document' }]
          }

          const newItem: ServiceItem = {
            id: newItemId,
            title,
            type: docType
          }

          setSlidesForItem(newItemId, initialSlides)
          setItems([...items, newItem])
          setHasUnsavedChanges(true)
          toast(
            `Imported document "${title}" as ${docType === 'song' ? 'Song' : 'Slides'}`,
            'success'
          )

          if (items.length === 0) {
            handleSelectService(newItemId)
          }
        })
      return
    }

    const count = items.length + 1
    const newItemId = `${type}-${Date.now()}`

    let title = ''
    let initialSlides: Slide[] = []

    switch (type) {
      case 'song':
        title = `New Worship Song ${count}`
        initialSlides = [
          { id: `${newItemId}-1`, text: `${title}\nVerse 1 text goes here...` },
          { id: `${newItemId}-2`, text: 'Chorus\nChorus text goes here...' }
        ]
        break
      case 'scripture':
        title = `New Scripture Reference ${count}`
        initialSlides = [
          { id: `${newItemId}-1`, text: `Scripture Passage\n\nEnter verse text here...` }
        ]
        break
      case 'presentation':
        title = `New Presentation ${count}`
        initialSlides = [{ id: `${newItemId}-1`, text: `Slide Title\n\n- Point 1\n- Point 2` }]
        break
      case 'other':
        title = `New Item ${count}`
        initialSlides = [{ id: `${newItemId}-1`, text: `New Item\n\nEnter details here...` }]
        break
    }

    const newItem: ServiceItem = {
      id: newItemId,
      title,
      type
    }

    setSlidesForItem(newItemId, initialSlides)
    setItems([...items, newItem])
    setHasUnsavedChanges(true)
    toast(`Added new ${type} item to service flow`, 'success')

    if (items.length === 0) {
      handleSelectService(newItemId)
    }
  }

  const handleRemoveItem = (id: string): void => {
    const itemToRemove = items.find((item) => item.id === id)
    if (!itemToRemove) return
    const filtered = items.filter((item) => item.id !== id)
    setItems(filtered)
    setHasUnsavedChanges(true)
    toast(`Removed "${itemToRemove.title}" from service flow`, 'warning')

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
    const newItem: ServiceItem = {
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
    toast('Cleared all items from service timeline', 'info')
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
      const newItems: ServiceItem[] = []
      const newSlidesByItemId: Record<string, ProjectSlide[]> = {}
      selectedTemplate.items.forEach((itemSpec, idx) => {
        const itemId = `${itemSpec.type}-${Date.now()}-${idx}`
        newItems.push({
          id: itemId,
          title: itemSpec.title,
          type: itemSpec.type
        })
        newSlidesByItemId[itemId] = itemSpec.slides.map((text, sIdx) => ({
          id: `${itemId}-${sIdx + 1}`,
          text
        }))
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
      description: newTemplateDesc.trim() || 'Custom service flow layout template.',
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
          toast('That item is already in the service flow', 'info')
          return
        }
        toast('Cannot add this result to the service flow', 'warning')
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
              const cleanLyrics = full.lyrics ? stripSectionMarkers(full.lyrics) : ''
              const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
              const parsedSlides = verses.map((verse, index) => ({
                id: `${full.id}-preview-${index + 1}`,
                text: verse.trim()
              }))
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
        usePresentationStore.getState().goLive()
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
      toast
    ]
  )

  // Keep click path as preview without circular dep issues
  const onSearchSelect = useCallback(
    (result: GlobalSearchResult) => {
      handleGlobalSearchAction(result, 'preview')
    },
    [handleGlobalSearchAction]
  )

  // Shortcut recording hook
  useEffect(() => {
    if (!activeRecordingShortcut) return

    const handleCapture = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()

      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
        return // Wait for the main key combination
      }

      const parts: string[] = []
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
      if (e.altKey) parts.push('Alt')
      if (e.shiftKey) parts.push('Shift')

      let key = e.key
      if (key === ' ') key = 'Space'
      if (key.length === 1) key = key.toUpperCase()

      parts.push(key)
      const shortcutStr = parts.join('+')

      const reservedShortcuts = ['Ctrl+Z', 'Ctrl+Y', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A']
      if (reservedShortcuts.includes(shortcutStr)) {
        toast(`"${shortcutStr}" is a reserved system shortcut and cannot be reassigned.`, 'danger')
        setActiveRecordingShortcut(null)
        return
      }

      const currentShortcuts = shortcuts || defaultShortcuts
      updateSettings({
        shortcuts: {
          ...currentShortcuts,
          [activeRecordingShortcut]: shortcutStr
        }
      })

      setActiveRecordingShortcut(null)
      toast(`Bound "${activeRecordingShortcut}" to ${shortcutStr}`, 'success')
    }

    window.addEventListener('keydown', handleCapture, true)
    return () => {
      window.removeEventListener('keydown', handleCapture, true)
    }
  }, [activeRecordingShortcut, shortcuts, updateSettings, toast])

  // Handle global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      const activeShortcuts = shortcuts || defaultShortcuts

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

      // 2. Focus Search (Ctrl+F binding + Ctrl+K palette alias)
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

      // Preview Slide Navigation (Shift + ArrowRight / Shift + ArrowLeft)
      if (e.shiftKey && (e.key === 'ArrowRight' || e.code === 'ArrowRight')) {
        e.preventDefault()
        nextPreviewSlide()
        return
      }

      if (e.shiftKey && (e.key === 'ArrowLeft' || e.code === 'ArrowLeft')) {
        e.preventDefault()
        prevPreviewSlide()
        return
      }

      // 6. Go Live
      if (matchShortcut(e, activeShortcuts.goLive)) {
        e.preventDefault()
        goLive()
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
    goLive,
    nextPreviewSlide,
    prevPreviewSlide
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
              useServiceFlowStore.getState().setItems(nextItems as ServiceItem[], skipHistory),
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
      const activeLiveSlide = liveSlides.find((s) => s.id === liveSlideId)
      const isLiveScripture = !!liveSlideId?.startsWith('scripture-')

      const {
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        outputs
      } = useSettingsStore.getState()

      window.api.audience.sendSyncPayload({
        isBlackout,
        isLogoOnly,
        isClear,
        activeLiveSlide,
        liveOutputText,
        isLiveScripture,
        liveBackgroundMedia,
        isTimerActive,
        countdownTimeLeft,
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        profile: outputs?.audience || { id: 'audience', layout: 'full', backgroundMode: 'theme' },
        playback
      })

      window.api.stage?.sendSyncPayload({
        isBlackout,
        isLogoOnly,
        isClear,
        activeLiveSlide,
        liveOutputText,
        isLiveScripture,
        isTimerActive,
        countdownTimeLeft,
        currentTime: new Date(),
        profile: outputs?.stage || { id: 'stage', layout: 'confidence', backgroundMode: 'black' },
        playback
      })

      window.api.stream?.sendSyncPayload({
        isBlackout,
        isLogoOnly,
        isClear,
        activeLiveSlide,
        liveOutputText,
        isLiveScripture,
        liveBackgroundMedia,
        isTimerActive,
        countdownTimeLeft,
        profile: outputs?.stream || {
          id: 'stream',
          layout: 'lower-third',
          backgroundMode: 'black'
        },
        playback
      })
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
      <div className="w-screen h-screen bg-background text-text-primary flex flex-col overflow-hidden relative">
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
        {/* DaVinci Resolve-style: full-screen branded backdrop while launch modal is open */}
        {isLaunchModalOpen && (
          <div className="absolute inset-0 z-[45] bg-background flex items-center justify-center overflow-hidden">
            {/* Subtle animated background grid */}
            <div
              className="absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage:
                  'linear-gradient(var(--border-subtle) 1px, transparent 1px), linear-gradient(90deg, var(--border-subtle) 1px, transparent 1px)',
                backgroundSize: '48px 48px'
              }}
            />
            {/* Soft radial glow in brand colour */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_50%,rgba(92,124,255,0.08),transparent)]" />
            {/* Brand wordmark — real VersAI logo */}
            <div className="relative flex flex-col items-center gap-sm select-none pointer-events-none">
              <img
                src={isDark ? versaiLogoWhite : versaiLogoBlack}
                alt="VersAI"
                className="h-16 w-auto max-w-xs object-contain drop-shadow-[0_4px_24px_rgba(92,124,255,0.18)]"
                draggable={false}
              />
              <span className="text-[11px] font-medium text-text-muted tracking-widest uppercase">
                Worship Presentation System
              </span>
            </div>
          </div>
        )}
        {/* 1. Top Bar Header */}
        <header className="relative z-50 h-12 border-b border-border-subtle bg-background-secondary/50 px-md flex items-center justify-between select-none shrink-0 backdrop-blur-md">
          {/* Left: Save Status Badge & Search Bar */}
          <div className="flex items-center gap-md">
            {activeProject ? (
              <span
                className={`inline-flex items-center gap-2xs px-sm py-[2px] rounded-pill text-[9px] font-bold border select-none transition-all duration-normal ${
                  autosaveStatus === 'saving'
                    ? 'bg-action-primary/10 text-action-primary border-action-primary/20'
                    : hasUnsavedChanges || autosaveStatus === 'error'
                      ? 'bg-action-warning/10 text-action-warning border-action-warning/20'
                      : 'bg-action-success/10 text-action-success border-action-success/20'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    autosaveStatus === 'saving'
                      ? 'bg-action-primary animate-pulse'
                      : hasUnsavedChanges || autosaveStatus === 'error'
                        ? 'bg-action-warning animate-pulse'
                        : 'bg-action-success'
                  }`}
                />
                {autosaveStatus === 'saving'
                  ? 'Saving'
                  : hasUnsavedChanges || autosaveStatus === 'error'
                    ? 'Unsaved Changes'
                    : 'Saved'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-2xs px-sm py-[2px] rounded-pill text-[9px] font-bold border border-border-subtle bg-background-secondary text-text-muted select-none">
                No Plan Loaded
              </span>
            )}

            {/* Global Search */}
            <GlobalSearchBar
              inputRef={searchInputRef}
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onFocusChange={setIsSearchFocused}
              onSearch={runWorkspaceSearch}
              onSelectResult={onSearchSelect}
              onResultAction={handleGlobalSearchAction}
            />
          </div>

          {/* Center: Contextual Action Tabs for Songs Library */}
          <div className="flex items-center justify-center flex-1">
            {activeLibraryTab === 'songs' && (
              <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill flex gap-4xs shrink-0 select-none">
                <button
                  type="button"
                  onClick={handleNewSongAction}
                  className={`px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs ${
                    isNewSong && !isImportingSong
                      ? 'bg-action-accent text-white shadow-xs'
                      : 'text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary'
                  }`}
                >
                  <Plus size={10} weight="bold" />
                  New Song
                </button>
                <button
                  type="button"
                  onClick={handleImportSongAction}
                  className={`px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs ${
                    isImportingSong
                      ? 'bg-action-accent text-white shadow-xs'
                      : 'text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary'
                  }`}
                >
                  <UploadSimple size={10} weight="bold" />
                  Import Song
                </button>
              </div>
            )}
            {activeLibraryTab === 'scriptures' && (
              <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill flex gap-4xs shrink-0 select-none">
                <button
                  type="button"
                  onClick={() => setIsScriptureStyleModalOpen(true)}
                  className="px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary"
                >
                  <Sliders size={10} weight="bold" />
                  Style Settings
                </button>
              </div>
            )}
          </div>

          {/* Right: Transition Settings, View Toggles, Theme Toggle */}
          <div className="flex items-center gap-xs">
            {/* Transition Controls */}
            <div className="flex items-center gap-xs">
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                Transition:
              </span>
              <div className="bg-background border border-border-subtle p-3xs rounded-pill flex gap-4xs shrink-0">
                {(['cut', 'fade', 'dissolve'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => updateSettings({ defaultTransition: t })}
                    className={`px-xs py-[2px] text-[9px] font-bold capitalize rounded-pill transition-all duration-fast cursor-pointer border-0 ${
                      defaultTransition === t
                        ? 'bg-action-primary text-white shadow-xs'
                        : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-xs ml-xs">
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                Duration:
              </span>
              <input
                type="range"
                min="100"
                max="2000"
                step="50"
                value={defaultTransitionDuration}
                onChange={(e) =>
                  updateSettings({ defaultTransitionDuration: parseInt(e.target.value) })
                }
                className="w-20 accent-action-primary cursor-pointer animate-fade-in"
              />
              <span className="text-[10px] font-semibold text-text-secondary w-10">
                {defaultTransitionDuration}ms
              </span>
            </div>

            <div className="h-4 w-[1px] bg-border-subtle mx-xs" />

            {/* Toggle outputs button */}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleToggleOutput}
              className={`text-[11px] font-semibold h-7 flex items-center gap-xs ${
                isOutputVisible
                  ? 'text-action-primary hover:text-action-primary-hover bg-background-secondary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              title="Toggle Output Display Panel"
            >
              <Monitor size={13} weight="bold" />
              <span>Monitor</span>
            </Button>

            {/* Toggle editor focus button */}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleToggleEditorFocus}
              className={`text-[11px] font-semibold h-7 flex items-center gap-xs ${
                isEditorFocused
                  ? 'text-action-accent hover:text-action-accent-hover bg-background-secondary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
              title="Toggle Full-Screen Editor View"
            >
              <TextT size={13} weight="bold" />
              <span>Editor Focus</span>
            </Button>

            {/* Countdown Timer Dropdown */}
            <div className="relative">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsTimerDropdownOpen(!isTimerDropdownOpen)}
                className={`text-[11px] font-semibold h-7 flex items-center gap-xs transition-all duration-fast ${
                  isTimerActive
                    ? 'text-status-live bg-background-secondary font-bold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
                title="Worship Service Countdown Timer"
              >
                <Timer size={13} weight="bold" />
                <span>{isTimerActive ? formatTime(countdownTimeLeft) : 'Timer'}</span>
              </Button>
              {isTimerDropdownOpen && (
                <div className="absolute top-[34px] right-0 bg-background-elevated border border-border rounded-md shadow-lg p-xs z-50 w-[180px] flex flex-col gap-2xs animate-fade-in">
                  <div className="text-[10px] font-bold text-text-muted px-2xs py-[2px] uppercase tracking-wider">
                    Countdown Timer
                  </div>

                  {timerPresets.map((seconds) => (
                    <div
                      key={seconds}
                      className="flex items-center justify-between hover:bg-background-secondary rounded-sm pr-xs text-[10px] h-6 group"
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          startTimer(seconds)
                          setIsTimerDropdownOpen(false)
                        }}
                        className="text-left text-[10px] h-6 justify-start flex-1 hover:bg-transparent px-2xs"
                      >
                        Start {getPresetLabel(seconds)} Timer
                      </Button>
                      {seconds !== 300 && seconds !== 600 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            removeTimerPreset(seconds)
                          }}
                          className="text-text-muted hover:text-status-recording transition-colors p-[2px] cursor-pointer"
                          title="Remove preset"
                        >
                          <Trash size={11} />
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="h-[1px] bg-border-subtle my-[2px]" />
                  <div className="text-[9px] font-bold text-text-muted px-2xs py-[2px] uppercase tracking-wider">
                    Custom Duration
                  </div>
                  <div className="flex items-center gap-xs px-2xs py-[2px]">
                    <div className="flex items-center bg-background border border-border rounded px-xs py-[2px] w-[65px]">
                      <input
                        type="number"
                        min="0"
                        max="599"
                        value={customMin}
                        onChange={(e) => setCustomMin(e.target.value)}
                        className="w-full bg-transparent text-[10px] text-text-primary text-center focus:outline-none border-0 p-0"
                        placeholder="Min"
                      />
                      <span className="text-[9px] text-text-muted ml-[2px]">m</span>
                    </div>
                    <div className="flex items-center bg-background border border-border rounded px-xs py-[2px] w-[65px]">
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={customSec}
                        onChange={(e) => setCustomSec(e.target.value)}
                        className="w-full bg-transparent text-[10px] text-text-primary text-center focus:outline-none border-0 p-0"
                        placeholder="Sec"
                      />
                      <span className="text-[9px] text-text-muted ml-[2px]">s</span>
                    </div>
                  </div>
                  <div className="flex gap-xs px-2xs py-[2px] mt-2xs">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const m = parseInt(customMin) || 0
                        const s = parseInt(customSec) || 0
                        const totalSeconds = m * 60 + s
                        if (totalSeconds > 0) {
                          startTimer(totalSeconds)
                          setIsTimerDropdownOpen(false)
                        } else {
                          toast('Please enter a duration greater than 0', 'danger')
                        }
                      }}
                      className="flex-1 text-[9px] h-5 py-0"
                    >
                      Start
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const m = parseInt(customMin) || 0
                        const s = parseInt(customSec) || 0
                        const totalSeconds = m * 60 + s
                        if (totalSeconds > 0) {
                          addTimerPreset(totalSeconds)
                          toast('Preset saved!', 'success')
                        } else {
                          toast('Please enter a duration greater than 0', 'danger')
                        }
                      }}
                      className="flex-1 text-[9px] h-5 py-0"
                    >
                      Save
                    </Button>
                  </div>

                  <div className="h-[1px] bg-border-subtle my-[2px]" />
                  <div className="flex gap-2xs">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        stopTimer()
                        setIsTimerDropdownOpen(false)
                      }}
                      className="flex-1 text-[10px] h-6"
                    >
                      Stop
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        resetTimer()
                        setIsTimerDropdownOpen(false)
                      }}
                      className="flex-1 text-[10px] h-6"
                    >
                      Reset
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsSettingsModalOpen(true)}
              className="text-[11px] font-semibold h-7"
            >
              <Gear size={13} weight="bold" />
              <span>Settings</span>
            </Button>

            <div className="h-4 w-[1px] bg-border-subtle mx-xs" />

            {/* Theme Selector */}
            <div className="bg-background border border-border-subtle p-3xs rounded-pill flex gap-4xs max-w-[150px] shrink-0">
              {(['dark', 'light', 'system'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  className={`px-xs py-[2px] text-[9px] font-bold capitalize rounded-pill transition-all duration-fast cursor-pointer border-0 ${
                    theme === t
                      ? 'bg-action-primary text-white shadow-xs'
                      : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* 2. Main Workspace Layout */}
        <main className="flex-1 min-h-0 flex flex-col p-sm overflow-hidden relative">
          {!activeProject && (
            <div className="bg-action-warning/10 border border-action-warning/20 rounded-md px-md py-xs flex justify-between items-center text-[11px] text-action-warning select-none shrink-0 mb-xs">
              <div className="flex items-center gap-xs font-semibold">
                <span className="h-1.5 w-1.5 rounded-full bg-action-warning animate-pulse" />
                <span>
                  No Active Plan: You are working in a temporary workspace. Changes will not be
                  saved.
                </span>
              </div>
              <div className="flex items-center gap-md font-bold">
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
                      onAddItem={handleAddItem}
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
                            const cleanLyrics = full.lyrics ? stripSectionMarkers(full.lyrics) : ''
                            const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
                            const parsedSlides = verses.map((verse, index) => ({
                              id: `${full.id}-preview-${index + 1}`,
                              text: verse.trim()
                            }))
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
                      // presentationStore.goLive() also promotes previewBackgroundMedia → live
                      usePresentationStore.getState().goLive()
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
                      Select a song or slide deck, or an item in the service flow to view its
                      slides.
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

        {/* 3. Quick Controls Footer */}
        <footer className="h-10 border-t border-border-subtle bg-background-secondary/30 px-md flex items-center justify-between select-none shrink-0">
          {/* Left: Output status */}
          <div className="flex items-center gap-sm text-[10px] font-semibold text-text-secondary">
            {(
              [
                { id: 'audience' as const, label: 'Audience' },
                { id: 'stage' as const, label: 'Stage' },
                { id: 'stream' as const, label: 'Stream' }
              ] as const
            ).map((role) => {
              const on = !!outputs?.[role.id]?.enabled
              return (
                <div key={role.id} className="flex items-center gap-xs">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-status-streaming' : 'bg-status-disconnected'}`}
                  />
                  <span>
                    {role.label}: {on ? 'On' : 'Off'}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Center: Key Reference Guide */}
          <div className="text-[10px] text-text-muted font-medium">
            Undo: Ctrl+Z | Redo: Ctrl+Y | Go Live: {(shortcuts || defaultShortcuts).goLive} |
            Blackout: {(shortcuts || defaultShortcuts).blackout} | Logo:{' '}
            {(shortcuts || defaultShortcuts).logo} | Clear: {(shortcuts || defaultShortcuts).clear}
          </div>

          {/* Right: Quick Output Mode Toggles (exclusive group) */}
          <div className="flex gap-xs">
            <button
              onClick={() => {
                if (isClear) {
                  setOutputMode('live')
                } else {
                  setClear()
                }
              }}
              className={`px-sm py-[2px] text-[10px] font-bold rounded-pill border transition-all duration-fast cursor-pointer ${
                isClear
                  ? 'bg-status-warning text-white border-transparent shadow-xs'
                  : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background-secondary'
              }`}
            >
              Clear
            </button>
            <button
              onClick={() => setLogoOnly(!isLogoOnly)}
              className={`px-sm py-[2px] text-[10px] font-bold rounded-pill border transition-all duration-fast cursor-pointer ${
                isLogoOnly
                  ? 'bg-action-accent text-white border-transparent shadow-xs'
                  : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background-secondary'
              }`}
            >
              Logo
            </button>
            <button
              onClick={() => setBlackout(!isBlackout)}
              className={`px-sm py-[2px] text-[10px] font-bold rounded-pill border transition-all duration-fast cursor-pointer ${
                isBlackout
                  ? 'bg-status-recording text-white border-transparent shadow-xs'
                  : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background-secondary'
              }`}
            >
              Blackout
            </button>
          </div>
        </footer>
      </div>

      {/* New Project Dialog */}
      <Dialog
        isOpen={isNewProjectModalOpen}
        onClose={() => {
          setIsNewProjectModalOpen(false)
          setNewProjectName('')
          setNewProjectPath('')
          setNewProjectError('')
        }}
        title="Create New Worship Project"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setIsNewProjectModalOpen(false)
                setNewProjectName('')
                setNewProjectPath('')
                setNewProjectError('')
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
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

                let initialItems: ServiceItem[] | undefined
                let initialSlidesData: Record<string, Slide[]> | undefined

                if (selectedTemplate && selectedTemplate.items.length > 0) {
                  initialItems = []
                  initialSlidesData = {}
                  selectedTemplate.items.forEach((itemSpec, idx) => {
                    const itemId = `${itemSpec.type}-${Date.now()}-${idx}`
                    initialItems!.push({
                      id: itemId,
                      title: itemSpec.title,
                      type: itemSpec.type
                    })
                    initialSlidesData![itemId] = itemSpec.slides.map((text, sIdx) => ({
                      id: `${itemId}-${sIdx + 1}`,
                      text
                    }))
                  })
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
              }}
            >
              Create Project
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-md py-sm">
          <Input
            label="Project Name"
            placeholder="e.g. Sunday Morning Worship"
            value={newProjectName}
            onChange={(e) => {
              const name = e.target.value
              setNewProjectName(name)
              if (name.trim()) {
                setNewProjectError('')
                if (defaultLocation) {
                  const separator = defaultLocation.includes('\\') ? '\\' : '/'
                  setNewProjectPath(`${defaultLocation}${separator}${name}`)
                }
              } else {
                if (defaultLocation) {
                  setNewProjectPath('')
                }
              }
            }}
          />
          <div className="flex flex-col gap-2xs">
            <label className="text-xs font-semibold text-text-secondary">
              Order of Service Template
            </label>
            <select
              value={newProjectTemplateId}
              onChange={(e) => setNewProjectTemplateId(e.target.value)}
              className="bg-background-elevated border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-pointer h-9"
            >
              {[...PRESET_TEMPLATES, ...customTemplates].map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} — {t.description}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2xs">
            <label className="text-xs font-semibold text-text-secondary">Project Directory</label>
            <div className="flex gap-xs">
              <input
                type="text"
                readOnly
                placeholder="No directory selected"
                value={newProjectPath}
                className="flex-1 bg-background-elevated border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-not-allowed"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await window.api.fs.selectDirectory()
                  if (res.success && res.data) {
                    setNewProjectPath(res.data)
                    setNewProjectError('')
                  }
                }}
              >
                Browse...
              </Button>
            </div>
          </div>
          {newProjectError && (
            <p className="text-xs text-status-danger font-semibold mt-xs font-sans">
              {newProjectError}
            </p>
          )}
        </div>
      </Dialog>

      {/* App Preferences & Settings Dialog */}
      <Dialog
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        title="Application Settings"
        footer={
          <Button variant="primary" onClick={() => setIsSettingsModalOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="flex flex-col gap-lg py-sm max-h-[400px] overflow-y-auto pr-xs">
          {/* Startup Behavior Section */}
          <div className="flex flex-col gap-2xs">
            <label className="text-xs font-semibold text-text-secondary">
              Preferred Startup Behavior
            </label>
            <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'last-project', label: 'Last Project' },
                  { id: 'new-project', label: 'New Project' }
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  onClick={() => updateSettings({ startupBehavior: b.id })}
                  className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast ${
                    startupBehavior === b.id
                      ? 'bg-action-primary text-white shadow-xs'
                      : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display Routing Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md mt-md">
            <label className="text-xs font-semibold text-text-secondary">Display Routing</label>
            <p className="text-[10px] text-text-muted mb-2xs">
              Assign physical displays to each output. Enable outputs from the Outputs panel — Go
              Live never opens windows. Enabled windows reopen after the workspace is ready, not
              during cold start.
            </p>
            {(
              [
                { id: 'audience' as const, label: 'Audience display' },
                { id: 'stage' as const, label: 'Stage confidence' },
                { id: 'stream' as const, label: 'Stream capture' }
              ] as const
            ).map((role) => (
              <div
                key={role.id}
                className="flex items-center justify-between bg-background-elevated p-2xs rounded-md border border-border-subtle"
              >
                <span className="text-xs text-text-primary">{role.label}</span>
                <select
                  value={outputs?.[role.id]?.displayId || 0}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10)
                    const nextId = val === 0 ? undefined : val
                    const currentOutputs: Record<'audience' | 'stage' | 'stream', OutputProfile> = {
                      audience: outputs?.audience || {
                        id: 'audience',
                        enabled: true,
                        layout: 'full',
                        backgroundMode: 'theme'
                      },
                      stage: outputs?.stage || {
                        id: 'stage',
                        enabled: false,
                        layout: 'confidence',
                        backgroundMode: 'black'
                      },
                      stream: outputs?.stream || {
                        id: 'stream',
                        enabled: false,
                        layout: 'lower-third',
                        backgroundMode: 'black'
                      }
                    }
                    if (nextId !== undefined) {
                      const conflict = (['audience', 'stage', 'stream'] as const).find(
                        (r) => r !== role.id && currentOutputs[r].displayId === nextId
                      )
                      if (conflict) {
                        toast(`That display is already assigned to ${conflict}`, 'warning')
                        return
                      }
                    }
                    const updated: OutputProfile = {
                      ...currentOutputs[role.id],
                      displayId: nextId
                    }
                    if (role.id === 'stage' && nextId === undefined && updated.enabled) {
                      updated.enabled = false
                      void window.api.stage?.closeWindow()
                    }
                    void updateSettings({
                      outputs: {
                        ...currentOutputs,
                        [role.id]: updated
                      }
                    })
                    if (updated.enabled) {
                      if (role.id === 'audience') {
                        void window.api.audience.openWindow(nextId)
                      } else if (role.id === 'stage' && nextId !== undefined) {
                        void window.api.stage?.openWindow(nextId)
                      } else if (role.id === 'stream') {
                        void window.api.stream?.openWindow(nextId, {
                          transparent: updated.backgroundMode === 'transparent'
                        })
                      }
                    }
                  }}
                  className="bg-background border border-border-subtle rounded-md px-2xs py-3xs text-xs text-text-primary focus:outline-none focus:border-border-strong w-[220px]"
                >
                  <option value={0}>
                    {role.id === 'stream'
                      ? 'Operator capture window'
                      : role.id === 'audience'
                        ? 'This screen (windowed)'
                        : 'Not Assigned'}
                  </option>
                  {screens.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.bounds.width}×{s.bounds.height})
                      {s.isPrimary ? ' (Primary)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* Default Project Location Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md">
            <label className="text-xs font-semibold text-text-secondary">
              Default Project Location
            </label>
            <div className="flex gap-xs mt-2xs">
              <input
                type="text"
                readOnly
                placeholder="No default location selected"
                value={defaultLocation || ''}
                className="flex-1 bg-background-elevated border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-not-allowed"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await window.api.fs.selectDirectory()
                  if (res.success && res.data) {
                    await updateSettings({ defaultLocation: res.data })
                    toast('Default project location updated', 'success')
                  }
                }}
              >
                Browse
              </Button>
            </div>
            <p className="text-[10px] text-text-muted mt-2xs">
              Configure the default directory for newly created worship plans.
            </p>
          </div>

          {/* Auto-Update Section */}
          <div className="flex items-center justify-between border-t border-border-subtle pt-md">
            <div className="flex flex-col gap-2xs">
              <span className="text-xs font-semibold text-text-secondary">Auto Updates</span>
              <p className="text-[10px] text-text-muted">
                Automatically download and prompt to install future releases.
              </p>
            </div>
            <button
              onClick={() => updateSettings({ autoUpdate: !autoUpdate })}
              className={`w-10 h-6 flex items-center rounded-full p-1 cursor-pointer transition-all duration-fast ${
                autoUpdate
                  ? 'bg-action-primary justify-end'
                  : 'bg-background-secondary border border-border-subtle justify-start'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full shadow-md transition-all duration-fast ${
                  autoUpdate ? 'bg-white' : 'bg-text-muted'
                }`}
              />
            </button>
          </div>

          {/* Language Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md">
            <Input
              label="Application Language"
              value={language}
              onChange={(e) => updateSettings({ language: e.target.value })}
              placeholder="e.g. en, es, fr"
            />
          </div>

          {/* Render Performance Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md">
            <label className="text-xs font-semibold text-text-secondary">
              Render Performance Mode
            </label>
            <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
              {(
                [
                  { id: 'quality', label: 'Quality' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'low-power', label: 'Low Power' }
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => updateSettings({ performanceMode: p.id })}
                  className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                    performanceMode === p.id
                      ? 'bg-action-primary text-white shadow-xs'
                      : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-text-muted mt-2xs">
              Quality (Full resolution), Balanced (Medium resolution), or Low Power (Low resolution
              + auto-pauses animation on blur).
            </p>
          </div>

          {/* Scripture Version Display Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md">
            <label className="text-xs font-semibold text-text-secondary">
              Scripture Version Display Format
            </label>
            <div className="bg-background-secondary border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full max-w-sm mt-2xs">
              {(
                [
                  { id: 'id', label: 'Abbreviation (e.g. KJV)' },
                  { id: 'name', label: 'Full Name' }
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => updateSettings({ bibleVersionDisplay: mode.id })}
                  className={`flex-1 py-2xs text-[10px] font-semibold rounded-pill transition-all duration-fast border-0 cursor-pointer ${
                    bibleVersionDisplay === mode.id
                      ? 'bg-action-primary text-white shadow-xs'
                      : 'text-text-secondary bg-transparent hover:bg-background-secondary hover:text-text-primary'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-text-muted mt-2xs">
              Choose whether the scripture viewer header displays the version abbreviation or the
              full translation name.
            </p>
          </div>

          {/* Outputs & Displays Section */}
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">Outputs & Displays</span>
            <p className="text-[10px] text-text-muted">
              Same assignments as Display Routing above. Audience/Stage require a display before
              enable; Stream can use an operator capture window.
            </p>
            <div className="flex flex-col gap-sm mt-2xs bg-background-secondary border border-border-subtle rounded-md p-sm">
              {(
                [
                  { id: 'audience' as const, label: 'Audience display' },
                  { id: 'stage' as const, label: 'Stage confidence' },
                  { id: 'stream' as const, label: 'Stream capture' }
                ] as const
              ).map((outputType) => (
                <div key={outputType.id} className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-text-secondary">
                    {outputType.label}
                    {outputs?.[outputType.id]?.enabled ? ' · On' : ' · Off'}
                  </label>
                  <select
                    className="bg-background-elevated border border-border-subtle rounded text-xs p-1 text-text-primary focus:outline-none"
                    value={outputs?.[outputType.id]?.displayId ?? 'unassigned'}
                    onChange={(e) => {
                      const val = e.target.value
                      const nextId = val === 'unassigned' ? undefined : Number(val)
                      const currentOutputs: Record<'audience' | 'stage' | 'stream', OutputProfile> =
                        {
                          audience: outputs?.audience || {
                            id: 'audience',
                            enabled: true,
                            layout: 'full',
                            backgroundMode: 'theme'
                          },
                          stage: outputs?.stage || {
                            id: 'stage',
                            enabled: false,
                            layout: 'confidence',
                            backgroundMode: 'black'
                          },
                          stream: outputs?.stream || {
                            id: 'stream',
                            enabled: false,
                            layout: 'lower-third',
                            backgroundMode: 'black'
                          }
                        }
                      if (nextId !== undefined) {
                        const conflict = (['audience', 'stage', 'stream'] as const).find(
                          (r) => r !== outputType.id && currentOutputs[r].displayId === nextId
                        )
                        if (conflict) {
                          toast(`That display is already assigned to ${conflict}`, 'warning')
                          return
                        }
                      }
                      const updated: OutputProfile = {
                        ...currentOutputs[outputType.id],
                        displayId: nextId
                      }
                      if (outputType.id === 'stage' && nextId === undefined && updated.enabled) {
                        updated.enabled = false
                        void window.api.stage?.closeWindow()
                      }
                      void updateSettings({
                        outputs: {
                          ...currentOutputs,
                          [outputType.id]: updated
                        }
                      })
                      if (updated.enabled && outputType.id === 'audience') {
                        void window.api.audience.openWindow(nextId)
                      }
                    }}
                  >
                    <option value="unassigned">
                      {outputType.id === 'stream'
                        ? 'Operator capture window'
                        : outputType.id === 'audience'
                          ? 'This screen (windowed)'
                          : 'Not Assigned'}
                    </option>
                    {screens.map((screen) => (
                      <option key={screen.id} value={screen.id}>
                        {screen.label} ({screen.bounds.width}×{screen.bounds.height})
                        {screen.isPrimary ? ' (Primary)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Keyboard Shortcuts Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md mt-md">
            <span className="text-xs font-semibold text-text-secondary">
              Custom Keyboard Shortcuts
            </span>
            <p className="text-[10px] text-text-muted">
              Configure keyboard shortcut bindings for active workspace controls.
            </p>
            <div className="grid grid-cols-2 gap-xs mt-2xs bg-background-secondary border border-border-subtle rounded-md p-sm">
              {Object.entries(shortcuts || defaultShortcuts).map(([key, binding]) => {
                const label = key
                  .replace(/([A-Z])/g, ' $1')
                  .replace(/^./, (str) => str.toUpperCase())
                const isRecording = activeRecordingShortcut === key

                return (
                  <div
                    key={key}
                    className="flex justify-between items-center py-2xs text-[11px] border-b border-border-subtle/50 last:border-b-0"
                  >
                    <span className="text-text-secondary font-medium">{label}</span>
                    <button
                      onClick={() => setActiveRecordingShortcut(isRecording ? null : key)}
                      className={`px-sm py-xs text-[10px] font-bold rounded-md border transition-all duration-fast cursor-pointer ${
                        isRecording
                          ? 'bg-status-recording text-white border-transparent animate-pulse'
                          : 'border-border text-text-secondary bg-transparent hover:text-text-primary hover:bg-background'
                      }`}
                    >
                      {isRecording ? 'Press a key...' : binding}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Backup & Restore Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">Backup & Restore</span>
            <p className="text-[10px] text-text-muted">
              Backup your local database and settings to a file, or restore them from a previous
              backup.
            </p>
            <div className="flex gap-sm mt-2xs">
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await window.api.app.exportBackup()
                  if (res.success) {
                    toast('Backup exported successfully', 'success')
                  } else if (res.error?.message !== 'Canceled') {
                    toast(`Export failed: ${res.error?.message}`, 'danger')
                  }
                }}
              >
                📥 Export Backup
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const confirmRestore = window.confirm(
                    'Are you sure you want to restore? This will replace all current songs, services, and settings.'
                  )
                  if (!confirmRestore) return

                  const res = await window.api.app.importBackup()
                  if (res.success) {
                    toast('Backup restored successfully!', 'success')
                  } else if (res.error?.message !== 'Canceled') {
                    toast(`Restore failed: ${res.error?.message}`, 'danger')
                  }
                }}
              >
                📤 Import Backup
              </Button>
            </div>
          </div>

          {/* System status & diagnostics (VRS-065) */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">
              System status & diagnostics
            </span>
            <p className="text-[10px] text-text-muted">
              Pre-service checks for displays, database, media folders, FFmpeg, and logs. Export a
              zip for support without including your full library or media files.
            </p>
            <div className="flex flex-col gap-2xs mt-2xs" data-testid="diagnostics-status-list">
              {(diagnosticStatus?.checks ?? []).map((check) => {
                const levelStyles: Record<DiagnosticCheckLevel, string> = {
                  ok: 'text-status-success',
                  warn: 'text-status-warning',
                  fail: 'text-status-danger'
                }
                const levelLabel: Record<DiagnosticCheckLevel, string> = {
                  ok: 'OK',
                  warn: 'WARN',
                  fail: 'FAIL'
                }
                return (
                  <div
                    key={check.id}
                    className="flex items-start gap-xs text-[10px] border border-border-subtle rounded-md px-sm py-2xs bg-background-elevated/40"
                    data-testid={`diagnostics-check-${check.id}`}
                    data-level={check.level}
                  >
                    <span
                      className={`font-bold uppercase tracking-wide w-10 shrink-0 ${levelStyles[check.level]}`}
                    >
                      {levelLabel[check.level]}
                    </span>
                    <div className="flex flex-col gap-3xs min-w-0">
                      <span className="font-semibold text-text-primary">{check.label}</span>
                      {check.detail ? (
                        <span className="text-text-muted font-mono truncate" title={check.detail}>
                          {check.detail}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )
              })}
              {!diagnosticStatus && (
                <span className="text-[10px] text-text-muted">
                  {diagnosticsBusy ? 'Checking system status…' : 'No status yet — click Refresh.'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-sm mt-2xs">
              <Button
                variant="secondary"
                size="sm"
                disabled={diagnosticsBusy}
                onClick={() => {
                  void refreshDiagnostics()
                }}
                data-testid="diagnostics-refresh"
              >
                Refresh
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={diagnosticsBusy}
                onClick={async () => {
                  setDiagnosticsBusy(true)
                  try {
                    const result = await exportDiagnostics()
                    if (result.success) {
                      toast('Diagnostics exported', 'success')
                    } else if (!result.canceled) {
                      toast(`Export failed: ${result.error ?? 'Unknown error'}`, 'danger')
                    }
                  } finally {
                    setDiagnosticsBusy(false)
                  }
                }}
                data-testid="diagnostics-export"
              >
                Export diagnostics
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const ok = await openLogsFolder()
                  if (!ok) toast('Could not open logs folder', 'danger')
                }}
                data-testid="diagnostics-open-logs"
              >
                Open logs folder
              </Button>
            </div>
          </div>

          {/* Song Library Data Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">Song Library Data</span>
            <div className="flex flex-col gap-2xs">
              <p className="text-[10px] text-text-muted leading-relaxed">
                Bulk import songs from multiple files (JSON, TXT, ChordPro, OpenLyrics/OpenSong XML)
                or export your entire song library.
              </p>
              <p className="text-[9px] text-text-muted/80 bg-background-elevated border border-border-subtle rounded p-2xs leading-relaxed font-sans select-text">
                <span className="font-semibold text-text-secondary">JSON Format Schema:</span>
                <br />
                Single song or array of objects with fields:
                <br />•{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  title
                </code>{' '}
                (required, string)
                <br />•{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  lyrics
                </code>{' '}
                /{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">text</code>{' '}
                /{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  content
                </code>{' '}
                (lyrics body, string)
                <br />•{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  artist
                </code>{' '}
                /{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  author
                </code>{' '}
                (string)
                <br />•{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  composer
                </code>{' '}
                (string)
                <br />•{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">
                  tagNames
                </code>{' '}
                /{' '}
                <code className="text-[8px] bg-background-secondary px-1 py-0.5 rounded">tags</code>{' '}
                (string array)
              </p>
            </div>
            <div className="flex gap-sm mt-2xs">
              <Button variant="secondary" size="sm" onClick={handleBulkImportSongs}>
                📥 Import Songs (Bulk)
              </Button>
              <Button variant="secondary" size="sm" onClick={handleExportLibrary}>
                📤 Export Song Library
              </Button>
            </div>
          </div>

          {/* Bible Translations Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">Bible Translations</span>
            <p className="text-[10px] text-text-muted leading-relaxed">
              Install and manage Bible translations locally. Supports OpenSong, Zefania, OSIS, USX,
              and USFM formats.
            </p>

            {installedBibles && installedBibles.length > 0 ? (
              <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-elevated p-2xs mt-2xs">
                {installedBibles.map((bible) => (
                  <div
                    key={bible.id}
                    className="flex justify-between items-center p-2xs hover:bg-background-secondary rounded-sm transition-all text-xs"
                  >
                    <div className="flex flex-col truncate flex-1 pr-sm">
                      <span className="font-semibold text-text-primary truncate">{bible.name}</span>
                      <span className="text-[10px] text-text-muted truncate font-sans">
                        Language: {bible.language} | ID: {bible.id}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to uninstall ${bible.name}?`)) {
                          uninstallTranslation(bible.id, { toast })
                        }
                      }}
                      className="text-status-danger hover:text-red-400 font-semibold text-[10px] h-7"
                    >
                      Uninstall
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[10px] text-text-muted italic py-xs text-center border border-dashed border-border-subtle rounded-md bg-background-elevated/20 mt-2xs">
                No Bible translations installed. Click below to install.
              </div>
            )}

            <div className="flex gap-sm mt-2xs">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => installTranslation({ toast, updateToast })}
              >
                📥 Install Translation
              </Button>
            </div>
          </div>

          {/* Recent Projects Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-text-secondary">Recent Services</span>
              {recentProjects && recentProjects.length > 0 && (
                <button
                  onClick={() => {
                    clearRecentProjects()
                    toast('Recent services history cleared', 'info')
                  }}
                  className="text-[10px] text-status-danger hover:underline cursor-pointer bg-transparent border-0 p-0 font-semibold"
                >
                  Clear History
                </button>
              )}
            </div>

            {recentProjects && recentProjects.length > 0 ? (
              <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-elevated p-2xs">
                {recentProjects.map((project) => (
                  <div
                    key={project.id}
                    className="flex justify-between items-center p-2xs hover:bg-background-secondary rounded-sm transition-all text-xs"
                  >
                    <div className="flex flex-col truncate flex-1 pr-sm">
                      <span className="font-semibold text-text-primary truncate">
                        {project.name}
                      </span>
                      <span className="text-[10px] text-text-muted truncate font-mono">
                        {project.path}
                      </span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        const res = await window.api.project.open(project.path)
                        if (res.success && res.data) {
                          handleProjectOpenSuccess(res.data)
                          toast(`Opened project: ${res.data.metadata.name}`, 'success')
                          setIsSettingsModalOpen(false)
                          setIsLaunchModalOpen(false)
                        } else {
                          toast(res.error?.message || 'Failed to open project', 'danger')
                          const updated = recentProjects.filter((p) => p.path !== project.path)
                          updateSettings({ recentProjects: updated })
                        }
                      }}
                    >
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-text-muted italic">No recent services yet.</p>
            )}
          </div>

          {/* Custom Templates Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <span className="text-xs font-semibold text-text-secondary">
              Custom Service Templates
            </span>
            <p className="text-[10px] text-text-muted">
              Manage your saved custom order of service templates.
            </p>
            {customTemplates && customTemplates.length > 0 ? (
              <div className="flex flex-col gap-2xs max-h-[150px] overflow-y-auto border border-border-subtle rounded-md bg-background-elevated p-2xs">
                {customTemplates.map((template) => (
                  <div
                    key={template.id}
                    className="flex justify-between items-center p-2xs hover:bg-background-secondary rounded-sm transition-all text-xs"
                  >
                    <div className="flex flex-col truncate flex-1 pr-sm">
                      <span className="font-semibold text-text-primary truncate">
                        {template.name}
                      </span>
                      <span className="text-[10px] text-text-muted truncate">
                        {template.description}
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        const confirmDelete = window.confirm(
                          `Are you sure you want to delete the template "${template.name}"?`
                        )
                        if (confirmDelete) {
                          const updated = customTemplates.filter((t) => t.id !== template.id)
                          updateSettings({ customTemplates: updated })
                          toast(`Deleted template "${template.name}"`, 'success')
                        }
                      }}
                      className="text-text-muted hover:text-status-danger p-2xs cursor-pointer bg-transparent border-0"
                      title="Delete template"
                    >
                      <Trash size={12} weight="bold" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-text-muted italic">No custom templates saved.</p>
            )}
          </div>
        </div>
      </Dialog>

      {/* Launch Overlay Modal */}
      <Dialog
        isOpen={isLaunchModalOpen}
        onClose={() => setIsLaunchModalOpen(false)}
        title="Welcome to VersAI"
        size="xl"
        footer={
          <div className="flex justify-between items-center w-full">
            <label className="flex items-center gap-xs text-[11px] text-text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={startupBehavior === 'dashboard'}
                onChange={(e) => {
                  updateSettings({
                    startupBehavior: e.target.checked ? 'dashboard' : 'last-project'
                  })
                }}
                className="accent-action-primary cursor-pointer rounded"
              />
              Show this dashboard on startup
            </label>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-5 gap-md py-sm">
          {/* Left Column: Quick Actions (3/5 width) */}
          <div className="md:col-span-3 flex flex-col gap-sm pr-md border-r border-border-subtle/50">
            <div className="flex flex-col gap-2xs">
              <h3 className="text-sm font-semibold text-text-primary">Get Started</h3>
              <p className="text-[11px] text-text-muted">
                Create a new workspace or open an existing presentation project.
              </p>
            </div>

            <div className="flex flex-col gap-sm mt-xs">
              {/* New Service Plan Button */}
              <button
                onClick={() => {
                  setIsLaunchModalOpen(false)
                  setIsNewProjectModalOpen(true)
                }}
                className="w-full text-left p-md border border-border-subtle bg-background-secondary/50 hover:bg-background-secondary hover:border-border-strong rounded-xl transition-all duration-fast flex items-center gap-md group cursor-pointer"
              >
                <div className="p-sm bg-action-primary/10 text-action-primary rounded-lg group-hover:bg-action-primary group-hover:text-white transition-all duration-fast flex items-center justify-center">
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                    New Service Plan
                  </h4>
                  <p className="text-[10px] text-text-muted mt-2xs">
                    Create a new service from scratch with empty agenda and timeline.
                  </p>
                </div>
              </button>

              {/* Open Existing Button */}
              <button
                onClick={handleOpenPlan}
                className="w-full text-left p-md border border-border-subtle bg-background-secondary/50 hover:bg-background-secondary hover:border-border-strong rounded-xl transition-all duration-fast flex items-center gap-md group cursor-pointer"
              >
                <div className="p-sm bg-action-primary/10 text-action-primary rounded-lg group-hover:bg-action-primary group-hover:text-white transition-all duration-fast flex items-center justify-center">
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
                    />
                  </svg>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                    Open Existing Plan
                  </h4>
                  <p className="text-[10px] text-text-muted mt-2xs">
                    Browse local folder directory to select and open an existing worship agenda.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Right Column: Recent Projects (2/5 width) */}
          <div className="md:col-span-2 flex flex-col gap-sm pl-md">
            <div className="flex flex-col gap-2xs">
              <h3 className="text-sm font-semibold text-text-primary">Recent Services</h3>
              <p className="text-[11px] text-text-muted">Quickly resume a recent worship plan.</p>
            </div>

            <div className="flex flex-col gap-xs max-h-[300px] overflow-y-auto mt-xs">
              {recentProjects && recentProjects.length > 0 ? (
                recentProjects.map((project, index) => (
                  <div
                    key={project.path}
                    onClick={async () => {
                      const res = await window.api.project.open(project.path)
                      if (res.success && res.data) {
                        handleProjectOpenSuccess(res.data)
                        toast(`Opened project: ${res.data.metadata.name}`, 'success')
                        setIsLaunchModalOpen(false)
                      } else {
                        toast(res.error?.message || 'Failed to open project', 'danger')
                        const updated = recentProjects.filter((p) => p.path !== project.path)
                        updateSettings({ recentProjects: updated })
                      }
                    }}
                    className="w-full text-left p-sm border border-border-subtle bg-background-secondary/30 hover:bg-background-secondary hover:border-border-strong rounded-lg transition-all duration-fast flex justify-between items-center group cursor-pointer"
                  >
                    <div className="flex flex-col truncate flex-1 pr-sm">
                      <div className="flex items-center gap-2xs">
                        <span className="text-[11px] font-semibold text-text-secondary group-hover:text-text-primary truncate transition-colors duration-fast">
                          {project.name}
                        </span>
                        {index === 0 && (
                          <span className="text-[8px] bg-action-success/15 text-action-success font-extrabold px-xs py-[2px] rounded-full border border-action-success/30 flex-shrink-0 animate-pulse">
                            Last Service
                          </span>
                        )}
                      </div>
                      <span
                        className="text-[9px] text-text-muted truncate font-mono mt-3xs"
                        title={project.path}
                      >
                        {project.path}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="h-[120px] border border-dashed border-border-subtle rounded-xl flex flex-col items-center justify-center p-sm text-center bg-background-secondary/10">
                  <span className="text-xs text-text-muted font-medium">No recent services</span>
                  <p className="text-[10px] text-text-muted/75 mt-xs">
                    Your worship plans will list here.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </Dialog>

      {/* Edit Notes Dialog */}
      <Dialog
        isOpen={noteEditingItemId !== null}
        onClose={() => setNoteEditingItemId(null)}
        title="Edit Agenda Item Notes"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNoteEditingItemId(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveNotes}>
              Save Notes
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-sm py-xs">
          <label className="text-xs font-semibold text-text-secondary">
            Notes for {items.find((i) => i.id === noteEditingItemId)?.title || 'Selected Item'}
          </label>
          <textarea
            placeholder="Enter presentation cues, scripture passages, or reminders..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            className="w-full h-32 bg-background border border-border-subtle rounded-md p-sm text-xs focus:ring-1 focus:ring-action-primary focus:outline-none resize-none text-text-primary"
          />
        </div>
      </Dialog>

      {/* Clear All Confirmation Dialog */}
      <Dialog
        isOpen={isClearAllModalOpen}
        onClose={() => setIsClearAllModalOpen(false)}
        title="Clear Service Flow Timeline"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsClearAllModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmClearAll}>
              Yes, Clear All
            </Button>
          </>
        }
      >
        <div className="py-sm">
          <p className="text-xs text-text-secondary leading-relaxed">
            Are you sure you want to clear all items in the service timeline? This will empty your
            timeline. This action can be undone with Ctrl+Z.
          </p>
        </div>
      </Dialog>

      {/* Apply Service Template Dialog */}
      <Dialog
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        title="Apply Worship Service Template"
        size="lg"
      >
        <div className="flex flex-col gap-sm py-xs">
          <p className="text-xs text-text-secondary leading-relaxed">
            Select a layout to apply. <strong>Warning:</strong> This will replace all current items
            in the service timeline.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-sm mt-xs max-h-[350px] overflow-y-auto pr-xs">
            {[...PRESET_TEMPLATES, ...customTemplates].map((t) => (
              <div
                key={t.id}
                onClick={() => {
                  const confirmReplace = window.confirm(
                    `Are you sure you want to load the template "${t.name}"? This will clear your current timeline.`
                  )
                  if (confirmReplace) {
                    handleApplyTemplate(t.id)
                  }
                }}
                className="p-md border border-border-subtle hover:border-border-strong hover:bg-background-secondary/50 rounded-xl cursor-pointer transition-all duration-fast flex flex-col gap-3xs group"
              >
                <span className="text-xs font-bold text-text-primary group-hover:text-action-primary transition-colors duration-fast">
                  {t.name}
                </span>
                <span className="text-[10px] text-text-muted leading-relaxed">{t.description}</span>
                <span className="text-[9px] text-action-primary/85 font-mono mt-xs font-bold">
                  {t.items.length} items
                </span>
              </div>
            ))}
          </div>
        </div>
      </Dialog>

      {/* Save Layout as Template Dialog */}
      <Dialog
        isOpen={isSaveTemplateModalOpen}
        onClose={() => setIsSaveTemplateModalOpen(false)}
        title="Save Current Layout as Template"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsSaveTemplateModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveTemplateSubmit}>
              Save Template
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-sm py-xs">
          <p className="text-xs text-text-secondary leading-relaxed">
            Create a reusable service template from your active timeline items and slide contents.
          </p>
          <Input
            label="Template Name"
            placeholder="e.g. Sunday Evening Liturgy"
            value={newTemplateName}
            onChange={(e) => setNewTemplateName(e.target.value)}
          />
          <Input
            label="Template Description (Optional)"
            placeholder="e.g. Traditional order with response songs"
            value={newTemplateDesc}
            onChange={(e) => setNewTemplateDesc(e.target.value)}
          />
        </div>
      </Dialog>

      {/* Unsaved Changes Confirmation Dialog */}
      <Dialog
        isOpen={unsavedChangesDialog.isOpen}
        onClose={() => setUnsavedChangesDialog({ isOpen: false })}
        title={unsavedChangesDialog.title || 'Unsaved Changes'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setUnsavedChangesDialog({ isOpen: false })}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (unsavedChangesDialog.onConfirm) {
                  unsavedChangesDialog.onConfirm()
                }
              }}
            >
              Discard Changes
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (unsavedChangesDialog.onSaveAndConfirm) {
                  await unsavedChangesDialog.onSaveAndConfirm()
                }
              }}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <div className="py-sm">
          <p className="text-xs text-text-secondary leading-relaxed">
            You have unsaved changes in the Song Editor. Would you like to save them before
            proceeding?
          </p>
        </div>
      </Dialog>

      {/* Crash Recovery Dialog (VRS-063) */}
      <Dialog
        isOpen={crashRecoveryDialog.isOpen}
        onClose={() => {
          if (crashRecoveryDialog.onDiscard) {
            crashRecoveryDialog.onDiscard()
          } else {
            setCrashRecoveryDialog({ isOpen: false })
          }
        }}
        title="Restore Previous Session?"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                crashRecoveryDialog.onDiscard?.()
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                crashRecoveryDialog.onRestore?.()
              }}
            >
              Restore
            </Button>
          </>
        }
      >
        <div className="py-sm flex flex-col gap-sm">
          <p className="text-xs text-text-secondary leading-relaxed">
            VersAI closed unexpectedly. You can restore your last autosaved session, or discard it
            and continue normally.
          </p>
          <div className="text-xs text-text-muted space-y-xs">
            <p>
              <span className="text-text-secondary font-medium">Project:</span>{' '}
              {crashRecoveryDialog.summary?.projectName || 'Untitled session'}
            </p>
            <p>
              <span className="text-text-secondary font-medium">Last saved:</span>{' '}
              {formatAutosaveSavedAt(crashRecoveryDialog.summary?.savedAt)}
            </p>
            {typeof crashRecoveryDialog.summary?.itemCount === 'number' && (
              <p>
                <span className="text-text-secondary font-medium">Items:</span>{' '}
                {crashRecoveryDialog.summary.itemCount}
              </p>
            )}
          </div>
        </div>
      </Dialog>

      {/* Scripture Style Settings Dialog */}
      <Dialog
        isOpen={isScriptureStyleModalOpen}
        onClose={() => setIsScriptureStyleModalOpen(false)}
        title="Scripture Style Settings"
        size="lg"
        align="top"
      >
        <div className="flex flex-col gap-lg py-xs">
          {/* Category: Layout */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
              Output Layout
            </h3>
            <div className="grid grid-cols-2 gap-md">
              {/* Fullscreen Card */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureLayout: 'fullscreen' })}
                className={`flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left ${
                  scriptureLayout === 'fullscreen'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-full aspect-video bg-black rounded-lg border border-border flex items-center justify-center p-xs relative overflow-hidden mb-xs">
                  <span className="text-[6px] text-white font-bold leading-normal font-sans text-center max-w-[80%]">
                    &quot;For God so loved the world, that he gave his only Son...&quot;
                  </span>
                </div>
                <span className="text-xs font-bold text-text-primary">Full Screen</span>
                <span className="text-[9px] text-text-muted mt-[2px]">Centered text overlay</span>
              </button>

              {/* Lower Third Card */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureLayout: 'lower-third' })}
                className={`flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left ${
                  scriptureLayout === 'lower-third'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-full aspect-video bg-black rounded-lg border border-border flex items-end justify-center p-xs relative overflow-hidden mb-xs">
                  <div className="w-[90%] bg-black/75 rounded p-[3px] border border-white/10 mb-[2px] flex flex-col items-center">
                    <span className="text-[4px] uppercase text-action-primary font-bold">
                      John 3:16
                    </span>
                    <span className="text-[5px] text-white font-semibold leading-normal text-center mt-[1px]">
                      &quot;For God so loved the world, that he gave his only Son...&quot;
                    </span>
                  </div>
                </div>
                <span className="text-xs font-bold text-text-primary">Lower Third</span>
                <span className="text-[9px] text-text-muted mt-[2px]">
                  Bottom overlay with backdrop
                </span>
              </button>
            </div>
          </div>

          {/* Category: Font Family */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
              Typography Font
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-sm">
              {(
                [
                  {
                    id: 'sans',
                    name: 'Sans-Serif',
                    fontClass: 'font-sans',
                    description: 'Clean & Modern'
                  },
                  {
                    id: 'serif',
                    name: 'Serif',
                    fontClass: 'font-serif',
                    description: 'Classic & Elegant'
                  },
                  {
                    id: 'mono',
                    name: 'Monospace',
                    fontClass: 'font-mono',
                    description: 'Typewriter Style'
                  },
                  {
                    id: 'outfit',
                    name: 'Outfit',
                    fontClass: 'font-outfit',
                    description: 'Rounded & Sleek'
                  },
                  {
                    id: 'playfair',
                    name: 'Playfair',
                    fontClass: 'font-playfair',
                    description: 'High-end Editorial'
                  }
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateSettings({ scriptureFont: f.id })}
                  className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center ${
                    scriptureFont === f.id
                      ? 'border-action-primary ring-1 ring-action-primary/30'
                      : 'border-border-subtle'
                  }`}
                >
                  <span className={`text-base font-bold text-text-primary ${f.fontClass}`}>Aa</span>
                  <span
                    className={`text-[10px] font-semibold text-text-primary mt-3xs ${f.fontClass}`}
                  >
                    {f.name}
                  </span>
                  <span className="text-[8px] text-text-muted mt-[2px]">{f.description}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Category: Background */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
              Background Style
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-sm">
              {/* Theme Gradient */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureBackground: 'theme' })}
                className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center ${
                  scriptureBackground === 'theme'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-12 h-6 rounded bg-gradient-to-r from-purple-500 via-pink-500 to-blue-500 mb-xs" />
                <span className="text-[10px] font-bold text-text-primary">Theme / Media</span>
                <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                  Uses active background loop
                </span>
              </button>

              {/* Solid Black */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureBackground: 'black' })}
                className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center ${
                  scriptureBackground === 'black'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-12 h-6 rounded bg-black border border-white/10 mb-xs" />
                <span className="text-[10px] font-bold text-text-primary">Solid Black</span>
                <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                  Maximum text contrast
                </span>
              </button>

              {/* Chroma Key */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureBackground: 'green' })}
                className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center ${
                  scriptureBackground === 'green'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-12 h-6 rounded bg-[#00ff00] mb-xs" />
                <span className="text-[10px] font-bold text-text-primary">Chroma Green</span>
                <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                  OBS overlay green screen
                </span>
              </button>

              {/* Custom Color */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureBackground: 'custom' })}
                className={`flex flex-col p-xs rounded-lg border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-center items-center ${
                  scriptureBackground === 'custom'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div
                  className="w-12 h-6 rounded mb-xs border border-white/10"
                  style={{ backgroundColor: scriptureBackgroundCustomColor || '#1e293b' }}
                />
                <span className="text-[10px] font-bold text-text-primary">Custom Color</span>
                <span className="text-[8px] text-text-muted mt-[2px] text-center leading-tight">
                  Choose solid color...
                </span>
              </button>
            </div>

            {scriptureBackground === 'custom' && (
              <div className="mt-sm p-sm bg-background border border-border-subtle rounded-lg flex items-center gap-sm">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Pick Background Color:
                </label>
                <div className="flex items-center gap-xs">
                  <input
                    type="color"
                    value={scriptureBackgroundCustomColor || '#1e293b'}
                    onChange={(e) =>
                      updateSettings({ scriptureBackgroundCustomColor: e.target.value })
                    }
                    className="w-8 h-8 rounded border border-border cursor-pointer bg-transparent"
                  />
                  <input
                    type="text"
                    value={scriptureBackgroundCustomColor || '#1e293b'}
                    onChange={(e) =>
                      updateSettings({ scriptureBackgroundCustomColor: e.target.value })
                    }
                    className="bg-background-secondary border border-border text-text-primary text-xs rounded px-xs py-2xs font-mono w-20 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Category: Verse Mode */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-sm">
              Verse Flow Layout
            </h3>
            <div className="grid grid-cols-2 gap-md">
              {/* Per Verse */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureVerseLayout: 'per-verse' })}
                className={`flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left ${
                  scriptureVerseLayout === 'per-verse'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="flex gap-2xs mb-xs">
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v1</span>
                  </div>
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v2</span>
                  </div>
                  <div className="w-8 h-6 bg-black rounded border border-white/10 flex items-center justify-center">
                    <span className="text-[4px] text-white">v3</span>
                  </div>
                </div>
                <span className="text-xs font-bold text-text-primary">One Verse per Slide</span>
                <span className="text-[9px] text-text-muted mt-[2px]">
                  Separate slide for each verse
                </span>
              </button>

              {/* Continuous */}
              <button
                type="button"
                onClick={() => updateSettings({ scriptureVerseLayout: 'continuous' })}
                className={`flex flex-col items-center p-sm rounded-xl border bg-background-secondary/40 hover:bg-background-secondary transition-all cursor-pointer text-left ${
                  scriptureVerseLayout === 'continuous'
                    ? 'border-action-primary ring-1 ring-action-primary/30'
                    : 'border-border-subtle'
                }`}
              >
                <div className="w-12 h-6 bg-black rounded border border-white/10 flex items-center justify-center mb-xs">
                  <span className="text-[4px] text-white text-center max-w-[80%] leading-none text-ellipsis overflow-hidden">
                    [1] Text [2] Text [3] Text
                  </span>
                </div>
                <span className="text-xs font-bold text-text-primary">Continuous Paragraph</span>
                <span className="text-[9px] text-text-muted mt-[2px]">
                  Combine selected verses onto one slide
                </span>
              </button>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  )
}

export default App
