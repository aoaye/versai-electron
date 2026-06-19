import { useEffect, useState } from 'react'
import { useTheme } from './hooks/useTheme'
import {
  Button,
  Input,
  Panel,
  Toolbar,
  ToolbarDivider,
  Tabs,
  SplitPane,
  useToast,
  Dropdown,
  Dialog,
  WorkspaceLayout
} from './components/ui'
import { ServiceFlow, ServiceItem } from './components/workspace/ServiceFlow'
import { OutputPreview } from './components/workspace/OutputPreview'
import { MediaBrowser } from './components/workspace/MediaBrowser'
import { SlideEditor, Slide } from './components/workspace/SlideEditor'
import { useServiceFlowStore, usePresentationStore, useOutputStore, useMediaStore } from './stores'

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

  const [activeTab, setActiveTab] = useState('buttons')
  const [inputValue, setInputValue] = useState('')
  const [inputError, setInputError] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isButtonLoading, setIsButtonLoading] = useState(false)

  // --- Global Zustand Stores ---
  const {
    items,
    activeId: activeServiceId,
    setActiveId: setActiveServiceId,
    setItems
  } = useServiceFlowStore()
  const { slides, activeSlideId, setSlides, setActiveSlideId } = usePresentationStore()
  const { setLiveOutputText } = useOutputStore()
  const { setActiveBackgroundMedia } = useMediaStore()

  useEffect(() => {
    const timer = setTimeout(() => {
      window.api.app.signalReady()
    }, 500)
    return () => clearTimeout(timer)
  }, [])

  // Tab Categories
  const tabsList = [
    { id: 'buttons', label: 'Buttons & Toolbars' },
    { id: 'inputs', label: 'Inputs & Toasts' },
    { id: 'overlays', label: 'Modals & Dropdowns' },
    { id: 'panels', label: 'Panels & Layouts' },
    { id: 'workspace', label: 'Workspace Engine' }
  ]

  const dropdownMenuItems = [
    {
      id: 'item1',
      label: 'Success Toast',
      onClick: () => toast('Operation succeeded!', 'success')
    },
    {
      id: 'item2',
      label: 'Warning Toast',
      onClick: () => toast('Review settings soon', 'warning')
    },
    {
      id: 'item3',
      label: 'Danger Toast',
      onClick: () => toast('Failed to connect to NDI', 'danger')
    },
    {
      id: 'item4',
      label: 'Delete Action',
      variant: 'danger' as const,
      onClick: () => toast('Action cancelled', 'info')
    }
  ]

  // Active Service / Slide resolution helpers
  const activeServiceItem = items.find((item) => item.id === activeServiceId) ||
    items[0] || { title: '' }

  const handleSelectService = (id: string): void => {
    setActiveServiceId(id)
    const firstSlideId = slidesData[id]?.[0]?.id || ''
    setActiveSlideId(firstSlideId)
  }

  // Populate items on mount
  useEffect(() => {
    setItems(serviceItems)
    if (!activeServiceId) {
      setActiveServiceId('song1')
    }
  }, [setItems, activeServiceId, setActiveServiceId])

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

  // Synchronize output text
  useEffect(() => {
    if (slides.length > 0) {
      const activeSlide = slides.find((slide) => slide.id === activeSlideId)
      const text = activeSlide?.text || slides[0]?.text || ''
      setLiveOutputText(text)
    } else {
      setLiveOutputText('')
    }
  }, [slides, activeSlideId, setLiveOutputText])

  const triggerLoading = (): void => {
    setIsButtonLoading(true)
    setTimeout(() => {
      setIsButtonLoading(false)
      toast('Finished async task!', 'success')
    }, 2000)
  }

  // Sidebar element
  const sidebarContent = (
    <div className="p-lg flex flex-col justify-between h-full">
      <div className="flex flex-col gap-lg">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">VersAI UI Kit</h1>
          <p className="text-xs text-text-muted mt-2xs">Design System v1.0 Primitives</p>
        </div>

        <Tabs
          items={tabsList}
          activeId={activeTab}
          onChange={setActiveTab}
          variant="pill"
          className="flex-col w-full"
        />
      </div>

      {/* Theme controls in sidebar footer */}
      <div className="flex flex-col gap-xs pt-lg border-t border-border-subtle">
        <span className="text-4xs font-bold uppercase tracking-wider text-text-muted">
          Active Theme
        </span>
        <div className="bg-background border border-border-subtle p-3xs rounded-pill flex gap-4xs w-full">
          {(['dark', 'light', 'system'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`flex-1 py-2xs text-[10px] font-semibold capitalize rounded-pill transition-all duration-fast ${
                theme === t
                  ? 'bg-action-primary text-white shadow-xs'
                  : 'text-text-secondary hover:bg-background-secondary hover:text-text-primary'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  // Main Details View content switcher
  const detailsContent = (
    <div
      className={`flex flex-col h-full min-h-0 ${
        activeTab === 'workspace' ? 'p-0 overflow-hidden' : 'p-xl overflow-y-auto gap-xl'
      }`}
    >
      {activeTab === 'buttons' && (
        <div className="flex flex-col gap-lg">
          <h2 className="text-lg font-bold text-text-primary">Buttons & Toolbars</h2>

          <Panel variant="elevated" className="flex flex-col gap-md">
            <h3 className="text-sm font-semibold text-text-secondary">Button Variants</h3>
            <div className="flex flex-wrap gap-xs">
              <Button variant="primary">Primary Indigo</Button>
              <Button variant="secondary">Secondary Slate</Button>
              <Button variant="ai">AI Violet ✨</Button>
              <Button variant="danger">Danger Red</Button>
              <Button variant="ghost">Ghost Button</Button>
            </div>
          </Panel>

          <Panel variant="elevated" className="flex flex-col gap-md">
            <h3 className="text-sm font-semibold text-text-secondary">
              Button Sizes & Loading States
            </h3>
            <div className="flex flex-wrap items-center gap-xs">
              <Button variant="primary" size="sm">
                Small
              </Button>
              <Button variant="primary" size="md">
                Medium
              </Button>
              <Button variant="primary" size="lg">
                Large
              </Button>
              <Button variant="ai" isLoading={isButtonLoading} onClick={triggerLoading}>
                {isButtonLoading ? 'Loading' : 'Click to Load'}
              </Button>
              <Button variant="secondary" disabled>
                Disabled State
              </Button>
            </div>
          </Panel>

          <Panel variant="elevated" className="flex flex-col gap-md">
            <h3 className="text-sm font-semibold text-text-secondary">Toolbar Grouping</h3>
            <Toolbar>
              <Button variant="ghost" size="sm">
                File
              </Button>
              <Button variant="ghost" size="sm">
                Edit
              </Button>
              <Button variant="ghost" size="sm">
                View
              </Button>
              <ToolbarDivider />
              <Button variant="ai" size="sm">
                AI Helper
              </Button>
              <ToolbarDivider />
              <Button variant="primary" size="sm">
                Publish
              </Button>
            </Toolbar>
          </Panel>
        </div>
      )}

      {activeTab === 'inputs' && (
        <div className="flex flex-col gap-lg">
          <h2 className="text-lg font-bold text-text-primary">Inputs & Toasts</h2>

          <Panel variant="elevated" className="flex flex-col gap-md max-w-md">
            <h3 className="text-sm font-semibold text-text-secondary">Input Controls</h3>
            <Input
              label="Standard Text Input"
              placeholder="Enter text..."
              helperText="Helper message text goes here"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value)
                setInputError(e.target.value.length < 3 ? 'Must be at least 3 characters' : '')
              }}
              error={inputError}
            />
          </Panel>

          <Panel variant="elevated" className="flex flex-col gap-md">
            <h3 className="text-sm font-semibold text-text-secondary">Toast Notifications</h3>
            <div className="flex flex-wrap gap-xs">
              <Button variant="primary" onClick={() => toast('Informational toast update', 'info')}>
                Info Toast
              </Button>
              <Button variant="secondary" onClick={() => toast('Operation succeeded!', 'success')}>
                Success Toast
              </Button>
              <Button variant="ai" onClick={() => toast('Warnings details...', 'warning')}>
                Warning Toast
              </Button>
              <Button
                variant="danger"
                onClick={() => toast('Failed loading media assets', 'danger')}
              >
                Danger Toast
              </Button>
            </div>
          </Panel>
        </div>
      )}

      {activeTab === 'overlays' && (
        <div className="flex flex-col gap-lg">
          <h2 className="text-lg font-bold text-text-primary">Modals & Dropdowns</h2>

          <Panel variant="elevated" className="flex flex-col gap-md">
            <h3 className="text-sm font-semibold text-text-secondary">Interactive Dialogs</h3>
            <div className="flex gap-xs">
              <Button variant="primary" onClick={() => setIsModalOpen(true)}>
                Open Dialog Modal
              </Button>

              <Dropdown
                trigger={<Button variant="secondary">Open Dropdown Menu ▼</Button>}
                items={dropdownMenuItems}
              />
            </div>
          </Panel>

          <Dialog
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            title="Worship Asset Editor"
            footer={
              <>
                <Button variant="secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={() => setIsModalOpen(false)}>
                  Save Changes
                </Button>
              </>
            }
          >
            <p>
              This modal represents a reusable `Dialog` / `Modal` overlay primitive. You can drag in
              media configurations, sermon outlines, or slide templates here.
            </p>
          </Dialog>
        </div>
      )}

      {activeTab === 'panels' && (
        <div className="flex flex-col gap-lg">
          <h2 className="text-lg font-bold text-text-primary">Panels & Layered Layouts</h2>

          <div className="grid grid-cols-2 gap-md">
            <Panel variant="flat">
              <h4 className="font-semibold mb-xs">Flat Panel</h4>
              <p className="text-xs text-text-secondary">
                Standard flat background border block styling.
              </p>
            </Panel>
            <Panel variant="elevated">
              <h4 className="font-semibold mb-xs text-indigo-400">Elevated Panel</h4>
              <p className="text-xs text-text-secondary">
                Shadow and raised layout design suited for active dashboard controls.
              </p>
            </Panel>
            <Panel variant="secondary">
              <h4 className="font-semibold mb-xs">Secondary Panel</h4>
              <p className="text-xs text-text-secondary">Used for grouping metadata lists.</p>
            </Panel>
            <Panel variant="tertiary">
              <h4 className="font-semibold mb-xs">Tertiary Panel</h4>
              <p className="text-xs text-text-secondary">
                Contained surface style for slide frames.
              </p>
            </Panel>
          </div>
        </div>
      )}

      {activeTab === 'workspace' && (
        <WorkspaceLayout
          left={
            <ServiceFlow items={items} activeId={activeServiceId} onSelect={handleSelectService} />
          }
          topCenter={<OutputPreview />}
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
        />
      )}
    </div>
  )

  return (
    <div className="w-screen h-screen bg-background text-text-primary flex items-center justify-center p-md">
      <SplitPane left={sidebarContent} right={detailsContent} leftWidth="240px" />
    </div>
  )
}

export default App
