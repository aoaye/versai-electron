import { useEffect, useState, useRef } from 'react'
import { useTheme } from './hooks/useTheme'
import { Button, Input, useToast, Dialog, WorkspaceLayout } from './components/ui'
import { ServiceFlow, ServiceItem } from './components/workspace/ServiceFlow'
import { OutputPreview } from './components/workspace/OutputPreview'
import { MediaBrowser } from './components/workspace/MediaBrowser'
import { SlideEditor, Slide } from './components/workspace/SlideEditor'
import {
  useServiceFlowStore,
  usePresentationStore,
  useOutputStore,
  useMediaStore,
  useSettingsStore
} from './stores'

// Mock Workspace Data
const serviceItems: ServiceItem[] = [
  { id: 'opening', title: 'Opening Prayer & Welcome', type: 'other' },
  { id: 'song1', title: 'How Great Thou Art', type: 'song' },
  { id: 'song2', title: 'Amazing Grace', type: 'song' },
  { id: 'scripture', title: 'John 3:16 Scripture', type: 'scripture' },
  { id: 'sermon', title: 'Sermon: The Power of Grace', type: 'presentation' }
]

const slidesData: Record<string, Slide[]> = {
  opening: [
    {
      id: 'opening-1',
      text: 'Welcome to our Worship Service!\nLet us open our hearts in prayer.'
    }
  ],
  song1: [
    {
      id: 'song1-1',
      text: 'O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made'
    },
    {
      id: 'song1-2',
      text: 'I see the stars, I hear the rolling thunder\nThy power throughout the universe displayed'
    },
    {
      id: 'song1-3',
      text: 'Then sings my soul, my Savior God, to Thee\nHow great Thou art, how great Thou art!'
    }
  ],
  song2: [
    { id: 'song2-1', text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!' },
    { id: 'song2-2', text: 'I once was lost, but now am found\nWas blind, but now I see.' }
  ],
  scripture: [
    {
      id: 'scripture-1',
      text: 'John 3:16 (ESV)\nFor God so loved the world, that he gave his only Son,\nthat whoever believes in him should not perish but have eternal life.'
    }
  ],
  sermon: [
    { id: 'sermon-1', text: 'The Power of Grace\nSermon Key Points' },
    { id: 'sermon-2', text: '1. Grace is Unmerited Favor' },
    { id: 'sermon-3', text: '2. Grace Restores Fellowship' }
  ]
}

function App(): React.JSX.Element {
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()

  // --- UI Preferences Modal States ---
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false)

  // New Project Form States
  const [newProjectName, setNewProjectName] = useState('')
  const [newProjectPath, setNewProjectPath] = useState('')
  const [newProjectError, setNewProjectError] = useState('')

  // Save State and Search States
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  // --- Global Zustand Stores ---
  const {
    items,
    activeId: activeServiceId,
    setActiveId: setActiveServiceId,
    setItems,
    undo,
    redo,
    canUndo,
    canRedo
  } = useServiceFlowStore()
  const { slides, activeSlideId, setSlides, setActiveSlideId } = usePresentationStore()
  const { isBlackout, isLogoOnly, setBlackout, setLogoOnly, setLiveOutputText, isNdiConnected } =
    useOutputStore()
  const { setActiveBackgroundMedia } = useMediaStore()
  const {
    panelStates,
    recentProjects,
    startupBehavior,
    language,
    autoUpdate,
    updateSettings,
    updatePanelStates,
    addRecentProject,
    clearRecentProjects
  } = useSettingsStore()

  useEffect(() => {
    const timer = setTimeout(() => {
      window.api.app.signalReady()
    }, 500)
    return () => clearTimeout(timer)
  }, [])

  // Active Service / Slide resolution helpers
  const activeServiceItem = items.find((item) => item.id === activeServiceId) ||
    items[0] || { title: '' }

  const handleSelectService = (id: string): void => {
    setActiveServiceId(id)
    const firstSlideId = slidesData[id]?.[0]?.id || ''
    setActiveSlideId(firstSlideId)
  }

  const handleAddItem = (): void => {
    const newItemId = `song-${Date.now()}`
    const newItem: ServiceItem = {
      id: newItemId,
      title: `New Worship Song ${items.length + 1}`,
      type: 'song'
    }
    slidesData[newItemId] = [
      { id: `${newItemId}-1`, text: `Slide 1 content for New Song ${items.length + 1}` },
      { id: `${newItemId}-2`, text: 'Slide 2 worship chorus content...' }
    ]
    setItems([...items, newItem])
    setHasUnsavedChanges(true)
    toast('Added new worship song to service timeline!', 'success')
  }

  const handleRemoveItem = (id: string): void => {
    const itemToRemove = items.find((item) => item.id === id)
    if (!itemToRemove) return
    const filtered = items.filter((item) => item.id !== id)
    setItems(filtered)
    setHasUnsavedChanges(true)
    toast(`Removed "${itemToRemove.title}" from service flow`, 'warning')
  }

  const handleOpenPlan = (): void => {
    window.api.fs.selectDirectory().then((res) => {
      if (res.success && res.data) {
        window.api.project.open(res.data).then((pRes) => {
          if (pRes.success && pRes.data) {
            addRecentProject(pRes.data)
            toast(`Opened project: ${pRes.data.name}`, 'success')
          }
        })
      }
    })
  }

  const handleSavePlan = (): void => {
    setHasUnsavedChanges(false)
    toast('Project saved successfully!', 'success')
  }

  // Global search parser
  const getSearchResults = (): Array<{
    type: 'agenda' | 'slide'
    itemId: string
    itemTitle: string
    slideId?: string
    slideIndex?: number
    text: string
  }> => {
    if (!searchQuery.trim()) return []
    const query = searchQuery.toLowerCase()
    const results: Array<{
      type: 'agenda' | 'slide'
      itemId: string
      itemTitle: string
      slideId?: string
      slideIndex?: number
      text: string
    }> = []

    // 1. Search agenda items
    items.forEach((item) => {
      if (item.title.toLowerCase().includes(query)) {
        results.push({
          type: 'agenda',
          itemId: item.id,
          itemTitle: item.title,
          text: `Agenda Item (${item.type})`
        })
      }
    })

    // 2. Search slides
    Object.entries(slidesData).forEach(([itemId, slides]) => {
      const item = items.find((i) => i.id === itemId)
      const itemTitle = item ? item.title : 'Unknown Item'
      slides.forEach((slide, index) => {
        if (slide.text.toLowerCase().includes(query)) {
          results.push({
            type: 'slide',
            itemId,
            itemTitle,
            slideId: slide.id,
            slideIndex: index,
            text: slide.text.replace(/\n/g, ' ')
          })
        }
      })
    })

    return results.slice(0, 8)
  }

  const searchResults = getSearchResults()

  const handleSearchResultClick = (result: { itemId: string; slideId?: string }): void => {
    handleSelectService(result.itemId)
    if (result.slideId) {
      setActiveSlideId(result.slideId)
    }
    setSearchQuery('')
    setIsSearchFocused(false)
  }

  // Handle global keyboard shortcuts (Undo / Redo, Space: Go Live, Ctrl+F: Search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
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
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (searchInputRef.current) {
          searchInputRef.current.focus()
          setIsSearchFocused(true)
        }
      } else if (e.code === 'Space') {
        const activeEl = document.activeElement
        if (
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.getAttribute('contenteditable') === 'true')
        ) {
          return
        }
        e.preventDefault()
        const currentSlides = usePresentationStore.getState().slides
        const currentActiveSlideId = usePresentationStore.getState().activeSlideId
        const activePreviewText =
          currentSlides.find((slide) => slide.id === currentActiveSlideId)?.text || ''
        setLiveOutputText(activePreviewText)
        toast('Went live with current preview slide!', 'success')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [undo, redo, setLiveOutputText, toast])

  // Load and apply startup settings and IPC hooks
  useEffect(() => {
    const initializeApp = async (): Promise<void> => {
      // 1. Fetch configurations from backend
      await useSettingsStore.getState().loadSettings()
      const currentSettings = useSettingsStore.getState()

      // 2. Initialize timeline service list
      setItems(serviceItems, true)

      // 3. Set active item to first if not selected
      if (!currentSettings.recentProjects || currentSettings.recentProjects.length === 0) {
        if (!activeServiceId) {
          setActiveServiceId('song1')
        }
      }

      // 4. Handle preferred startup behavior
      if (currentSettings.startupBehavior === 'last-project') {
        const lastProject = currentSettings.recentProjects?.[0]
        if (lastProject) {
          toast(`Auto-loaded last project: ${lastProject.name}`, 'success')
          await window.api.project.open(lastProject.path)
        } else {
          toast('No recent project found. Defaulting to dashboard.', 'info')
          if (!activeServiceId) setActiveServiceId('song1')
        }
      } else if (currentSettings.startupBehavior === 'new-project') {
        toast('Startup Action: Create new project', 'info')
        setIsNewProjectModalOpen(true)
      }
    }

    initializeApp()

    // Setup app IPC menu action subscriptions
    const unsubscribe = window.api.app.onMenuAction((action) => {
      if (action === 'open-settings') {
        setIsSettingsModalOpen(true)
      } else if (action === 'new-project') {
        setIsNewProjectModalOpen(true)
      } else if (action === 'open-project') {
        window.api.fs.selectDirectory().then((res) => {
          if (res.success && res.data) {
            window.api.project.open(res.data).then((pRes) => {
              if (pRes.success && pRes.data) {
                addRecentProject(pRes.data)
                toast(`Opened project: ${pRes.data.name}`, 'success')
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setItems, addRecentProject])

  // Synchronize slides whenever activeServiceId changes
  useEffect(() => {
    if (activeServiceId) {
      const currentSlidesForActive = slidesData[activeServiceId] || []
      setSlides(currentSlidesForActive)

      const firstSlideId = currentSlidesForActive[0]?.id || ''
      if (!currentSlidesForActive.some((s) => s.id === activeSlideId)) {
        setActiveSlideId(firstSlideId)
      }
    }
  }, [activeServiceId, setSlides, setActiveSlideId, activeSlideId])

  const projectName = recentProjects?.[0]?.name || 'Sunday Service Agenda'

  const isOutputVisible = !panelStates?.topCenterCollapsed
  const handleToggleOutput = (): void => {
    updatePanelStates({ topCenterCollapsed: !panelStates?.topCenterCollapsed })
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
    <div className="w-screen h-screen bg-background text-text-primary flex flex-col overflow-hidden">
      {/* 1. Top Bar Header */}
      <header className="relative z-50 h-12 border-b border-border-subtle bg-background-secondary/50 px-md flex items-center justify-between select-none shrink-0 backdrop-blur-md">
        {/* Left: Brand, Project Name, and Save Badge */}
        <div className="flex items-center gap-sm">
          <span className="text-sm font-extrabold tracking-wider bg-gradient-to-r from-indigo-400 to-violet-400 bg-clip-text text-transparent">
            VersAI
          </span>
          <div className="h-4 w-[1px] bg-border-strong rounded-pill" />
          <span
            className="text-xs font-semibold text-text-secondary truncate max-w-[120px]"
            title={projectName}
          >
            {projectName}
          </span>
          <span
            className={`inline-flex items-center gap-2xs px-sm py-[2px] rounded-pill text-[9px] font-bold border select-none transition-all duration-normal ${
              hasUnsavedChanges
                ? 'bg-action-warning/10 text-action-warning border-action-warning/20'
                : 'bg-action-success/10 text-action-success border-action-success/20'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${hasUnsavedChanges ? 'bg-action-warning animate-pulse' : 'bg-action-success'}`}
            />
            {hasUnsavedChanges ? 'Unsaved' : 'Saved'}
          </span>
        </div>

        {/* Center: Global Search Bar */}
        <div className="relative flex-1 max-w-[280px] mx-md">
          <div className="relative w-full">
            <span className="absolute left-xs top-1/2 -translate-y-1/2 text-text-muted text-[10px]">
              🔍
            </span>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search items & slides... (Ctrl+F)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => {
                setTimeout(() => setIsSearchFocused(false), 200)
              }}
              className="w-full bg-background-elevated border border-border-subtle rounded-md pl-[22px] pr-sm py-xs text-[10px] text-text-primary placeholder-text-muted focus:outline-none focus:border-action-primary focus:ring-1 focus:ring-action-primary/30 transition-all font-sans"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-xs top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary text-[8px] bg-transparent border-0 cursor-pointer p-0"
              >
                ✕
              </button>
            )}
          </div>

          {/* Search Results Popover */}
          {isSearchFocused && searchResults.length > 0 && (
            <div className="absolute top-[34px] left-0 right-0 bg-background-elevated border border-border rounded-md shadow-lg p-2xs z-50 max-h-[220px] overflow-y-auto flex flex-col gap-3xs">
              {searchResults.map((result) => (
                <div
                  key={`${result.type}-${result.itemId}-${result.slideId || ''}`}
                  onMouseDown={() => handleSearchResultClick(result)}
                  className="flex flex-col p-2xs hover:bg-background-secondary rounded-sm cursor-pointer transition-all text-[9px] select-none text-left"
                >
                  <div className="flex justify-between items-center gap-xs">
                    <span className="font-semibold text-text-primary truncate">
                      {result.itemTitle}
                    </span>
                    <span
                      className={`px-2xs py-[1px] rounded-pill text-[7px] font-bold select-none border shrink-0 ${
                        result.type === 'agenda'
                          ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                          : 'bg-violet-500/10 text-violet-400 border-violet-500/20'
                      }`}
                    >
                      {result.type === 'agenda' ? 'Agenda' : `Slide ${result.slideIndex! + 1}`}
                    </span>
                  </div>
                  <p className="text-[8px] text-text-muted truncate mt-[2px] font-mono">
                    {result.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Actions, History, View Toggles, Theme Toggle */}
        <div className="flex items-center gap-xs">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsNewProjectModalOpen(true)}
            className="text-[11px] font-semibold h-7"
          >
            New Plan
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleOpenPlan}
            className="text-[11px] font-semibold h-7"
          >
            Open Plan
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSavePlan}
            className="text-[11px] font-semibold h-7"
          >
            Save Plan
          </Button>

          <div className="h-4 w-[1px] bg-border-subtle mx-xs" />

          <Button
            variant="ghost"
            size="sm"
            onClick={undo}
            disabled={!canUndo()}
            className="text-[11px] font-semibold h-7"
          >
            Undo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={redo}
            disabled={!canRedo()}
            className="text-[11px] font-semibold h-7"
          >
            Redo
          </Button>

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
            <span>🖥️</span>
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
            <span>✍️</span>
            <span>Editor Focus</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsSettingsModalOpen(true)}
            className="text-[11px] font-semibold h-7"
          >
            ⚙️ Settings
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
      <main className="flex-1 min-h-0 relative overflow-hidden p-sm">
        <WorkspaceLayout
          left={
            <ServiceFlow
              items={items}
              activeId={activeServiceId}
              onSelect={handleSelectService}
              onUndo={undo}
              onRedo={redo}
              canUndo={canUndo()}
              canRedo={canRedo()}
              onAddItem={handleAddItem}
              onRemoveItem={handleRemoveItem}
            />
          }
          leftCollapsed={panelStates?.leftCollapsed}
          onLeftCollapseChange={(collapsed) => updatePanelStates({ leftCollapsed: collapsed })}
          topCenter={<OutputPreview />}
          topCenterCollapsed={panelStates?.topCenterCollapsed}
          onTopCenterCollapseChange={(collapsed) =>
            updatePanelStates({ topCenterCollapsed: collapsed })
          }
          bottomCenter={
            <SlideEditor
              slides={slides}
              activeSlideId={activeSlideId}
              onSelectSlide={setActiveSlideId}
              serviceTitle={activeServiceItem.title}
            />
          }
          bottom={
            <MediaBrowser
              onSelectMedia={(name) => {
                setActiveBackgroundMedia(name)
                toast(`Applied background media: ${name}`, 'success')
              }}
            />
          }
          bottomCollapsed={panelStates?.bottomCollapsed}
          onBottomCollapseChange={(collapsed) => updatePanelStates({ bottomCollapsed: collapsed })}
        />
      </main>

      {/* 3. Quick Controls Footer */}
      <footer className="h-10 border-t border-border-subtle bg-background-secondary/30 px-md flex items-center justify-between select-none shrink-0">
        {/* Left: NDI Output Status */}
        <div className="flex items-center gap-xs text-[10px] font-semibold text-text-secondary">
          <span
            className={`h-1.5 w-1.5 rounded-full ${isNdiConnected ? 'bg-status-streaming animate-pulse' : 'bg-status-disconnected'}`}
          />
          <span>NDI Output: {isNdiConnected ? 'Active (1920x1080)' : 'Disconnected'}</span>
        </div>

        {/* Center: Key Reference Guide */}
        <div className="text-[10px] text-text-muted font-medium">
          Ctrl+Z: Undo | Ctrl+Y: Redo | Space: Go Live
        </div>

        {/* Right: Quick Blackout/Logo Toggles */}
        <div className="flex gap-xs">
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
                const res = await window.api.project.create(newProjectName, newProjectPath)
                if (res.success && res.data) {
                  await addRecentProject(res.data)
                  toast(`Project "${res.data.name}" created successfully!`, 'success')
                  setIsNewProjectModalOpen(false)
                  setNewProjectName('')
                  setNewProjectPath('')
                  setNewProjectError('')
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
              setNewProjectName(e.target.value)
              if (e.target.value.trim()) setNewProjectError('')
            }}
          />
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
            <p className="text-[10px] text-text-muted mt-2xs">
              Configure how the application responds when launched.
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

          {/* Recent Projects Section */}
          <div className="flex flex-col gap-xs border-t border-border-subtle pt-md">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-text-secondary">Recent Projects</span>
              {recentProjects && recentProjects.length > 0 && (
                <button
                  onClick={() => {
                    clearRecentProjects()
                    toast('Recent projects history cleared', 'info')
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
                          await addRecentProject(res.data)
                          toast(`Opened project: ${res.data.name}`, 'success')
                          setIsSettingsModalOpen(false)
                        }
                      }}
                    >
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-text-muted italic">No recent projects history.</p>
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}

export default App
