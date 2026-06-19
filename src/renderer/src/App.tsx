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
  Dialog
} from './components/ui'

function App(): React.JSX.Element {
  const { theme, setTheme } = useTheme()
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState('buttons')
  const [inputValue, setInputValue] = useState('')
  const [inputError, setInputError] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isButtonLoading, setIsButtonLoading] = useState(false)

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
    { id: 'panels', label: 'Panels & Layouts' }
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
    <div className="p-xl flex flex-col gap-xl h-full overflow-y-auto">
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
    </div>
  )

  return (
    <div className="w-screen h-screen bg-background text-text-primary flex items-center justify-center p-md">
      <SplitPane left={sidebarContent} right={detailsContent} leftWidth="240px" />
    </div>
  )
}

export default App
