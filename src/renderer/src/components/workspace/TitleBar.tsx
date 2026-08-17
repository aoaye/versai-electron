import React, { useState, useEffect, useRef } from 'react'
import {
  FilePlus,
  FolderOpen,
  FloppyDisk,
  ArrowUUpLeft,
  ArrowUUpRight,
  Minus,
  Square,
  Copy,
  X,
  Gear,
  Monitor,
  TextT,
  Info
} from '@phosphor-icons/react'
import { useTheme } from '../../hooks/useTheme'
import versaiIconWhite from '../../assets/logos/versai-logo-white.png'
import versaiIconBlack from '../../assets/logos/versai-logo-black.png'
import versaiTextWhite from '../../assets/logos/text-white.png'
import versaiTextBlack from '../../assets/logos/text-black.png'

interface TitleBarProps {
  projectName: string
  onNewPlan: () => void
  onOpenPlan: () => void
  onSavePlan: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onToggleMonitor: () => void
  isMonitorActive: boolean
  onToggleTextTool: () => void
  isTextToolActive: boolean
  onOpenSettings: () => void
  onCheckUpdates?: () => void
}

export const TitleBar: React.FC<TitleBarProps> = ({
  projectName,
  onNewPlan,
  onOpenPlan,
  onSavePlan,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onToggleMonitor,
  isMonitorActive,
  onToggleTextTool,
  isTextToolActive,
  onOpenSettings,
  onCheckUpdates
}) => {
  const [isMaximized, setIsMaximized] = useState(false)
  const [activeMenu, setActiveMenu] = useState<'file' | 'edit' | 'view' | 'help' | null>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const { isDark } = useTheme()

  useEffect(() => {
    // Check initial window maximized state
    window.api.window.isMaximized().then(setIsMaximized)

    // Listen to changes from the main process
    const cleanup = window.api.window.onStateChange((state) => {
      setIsMaximized(state)
    })

    return cleanup
  }, [])

  const handleMinimize = (): void => {
    window.api.window.minimize()
  }

  const handleMaximize = (): void => {
    window.api.window.maximize()
  }

  const handleClose = (): void => {
    window.api.window.close()
  }

  const handleMenuHover = (menu: 'file' | 'edit' | 'view' | 'help'): void => {
    if (activeMenu !== null) {
      setActiveMenu(menu)
    }
  }

  const showAbout = (): void => {
    alert(
      'VersAI\nVersion 1.0.0\nA modern intelligent worship presentation system built with Electron.'
    )
    setActiveMenu(null)
  }

  return (
    <>
      {/* Backdrop for closing menus on click outside */}
      {activeMenu !== null && (
        <div
          className="fixed inset-0 z-[90] bg-transparent select-none cursor-default"
          onClick={() => setActiveMenu(null)}
        />
      )}

      <header
        className="h-8 bg-background-secondary border-b border-border-subtle flex items-center justify-between text-text-primary px-sm select-none shrink-0 relative z-[100] w-full min-w-0 animate-fade-in"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        {/* Left: Logo & Dropdown Menu & Quick Action Buttons */}
        <div
          className="flex items-center gap-xs h-full min-w-0"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* Logo Badge — icon + text wordmark, theme-aware */}
          <div className="flex items-center gap-[5px] mr-xs shrink-0 min-w-0">
            <img
              src={isDark ? versaiIconWhite : versaiIconBlack}
              alt="VersAI"
              className="h-4 w-4 object-contain shrink-0"
              draggable={false}
            />
            <img
              src={isDark ? versaiTextWhite : versaiTextBlack}
              alt="VersAI"
              className="h-[10px] w-auto max-w-[72px] object-contain object-left opacity-70 hover:opacity-100 transition-opacity overflow-hidden"
              draggable={false}
            />
          </div>

          {/* Menu Items */}
          <div
            className="flex items-center text-[11px] font-medium text-text-secondary h-full relative"
            ref={dropdownRef}
          >
            {/* File Menu */}
            <div className="relative h-full flex items-center">
              <button
                onClick={() => setActiveMenu(activeMenu === 'file' ? null : 'file')}
                onMouseEnter={() => handleMenuHover('file')}
                className={`px-2xs py-[4px] rounded-sm hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default ${
                  activeMenu === 'file' ? 'bg-background-secondary text-text-primary font-bold' : ''
                }`}
              >
                File
              </button>
              {activeMenu === 'file' && (
                <div className="absolute top-[28px] left-0 bg-background-elevated border border-border rounded-md shadow-lg p-2xs z-[110] w-[160px] flex flex-col gap-[2px] animate-fade-in">
                  <div
                    onClick={() => {
                      onNewPlan()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <FilePlus size={12} /> New Plan
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+N</span>
                  </div>
                  <div
                    onClick={() => {
                      onOpenPlan()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <FolderOpen size={12} /> Open Plan
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+O</span>
                  </div>
                  <div
                    onClick={() => {
                      onSavePlan()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <FloppyDisk size={12} /> Save Plan
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+S</span>
                  </div>
                  <div className="h-[1px] bg-border-subtle my-[2px]" />
                  <div
                    onClick={handleClose}
                    className="flex items-center justify-between text-[10px] hover:bg-red-950/20 hover:text-red-400 rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <X size={12} /> Exit
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Alt+F4</span>
                  </div>
                </div>
              )}
            </div>

            {/* Edit Menu */}
            <div className="relative h-full flex items-center ml-2xs">
              <button
                onClick={() => setActiveMenu(activeMenu === 'edit' ? null : 'edit')}
                onMouseEnter={() => handleMenuHover('edit')}
                className={`px-2xs py-[4px] rounded-sm hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default ${
                  activeMenu === 'edit' ? 'bg-background-secondary text-text-primary font-bold' : ''
                }`}
              >
                Edit
              </button>
              {activeMenu === 'edit' && (
                <div className="absolute top-[28px] left-0 bg-background-elevated border border-border rounded-md shadow-lg p-2xs z-[110] w-[160px] flex flex-col gap-[2px] animate-fade-in">
                  <div
                    onClick={() => {
                      if (canUndo) {
                        onUndo()
                        setActiveMenu(null)
                      }
                    }}
                    className={`flex items-center justify-between text-[10px] rounded px-xs py-2xs text-text-secondary ${
                      canUndo
                        ? 'hover:bg-background-secondary hover:text-text-primary cursor-default'
                        : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center gap-xs">
                      <ArrowUUpLeft size={12} /> Undo
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+Z</span>
                  </div>
                  <div
                    onClick={() => {
                      if (canRedo) {
                        onRedo()
                        setActiveMenu(null)
                      }
                    }}
                    className={`flex items-center justify-between text-[10px] rounded px-xs py-2xs text-text-secondary ${
                      canRedo
                        ? 'hover:bg-background-secondary hover:text-text-primary cursor-default'
                        : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center gap-xs">
                      <ArrowUUpRight size={12} /> Redo
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+Y</span>
                  </div>
                  <div className="h-[1px] bg-border-subtle my-[2px]" />
                  <div
                    onClick={() => {
                      onOpenSettings()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <Gear size={12} /> Settings
                    </span>
                    <span className="text-[8px] text-text-muted font-mono">Ctrl+,</span>
                  </div>
                </div>
              )}
            </div>

            {/* View Menu */}
            <div className="relative h-full flex items-center ml-2xs">
              <button
                onClick={() => setActiveMenu(activeMenu === 'view' ? null : 'view')}
                onMouseEnter={() => handleMenuHover('view')}
                className={`px-2xs py-[4px] rounded-sm hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default ${
                  activeMenu === 'view' ? 'bg-background-secondary text-text-primary font-bold' : ''
                }`}
              >
                View
              </button>
              {activeMenu === 'view' && (
                <div className="absolute top-[28px] left-0 bg-background-elevated border border-border rounded-md shadow-lg p-2xs z-[110] w-[180px] flex flex-col gap-[2px] animate-fade-in">
                  <div
                    onClick={() => {
                      onToggleMonitor()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <Monitor size={12} /> Toggle Monitor Display
                    </span>
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-indigo-400 opacity-80"
                      style={{ visibility: isMonitorActive ? 'visible' : 'hidden' }}
                    />
                  </div>
                  <div
                    onClick={() => {
                      onToggleTextTool()
                      setActiveMenu(null)
                    }}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <TextT size={12} /> Toggle Focus Editor
                    </span>
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-indigo-400 opacity-80"
                      style={{ visibility: isTextToolActive ? 'visible' : 'hidden' }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Help Menu */}
            <div className="relative h-full flex items-center ml-2xs">
              <button
                onClick={() => setActiveMenu(activeMenu === 'help' ? null : 'help')}
                onMouseEnter={() => handleMenuHover('help')}
                className={`px-2xs py-[4px] rounded-sm hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default ${
                  activeMenu === 'help' ? 'bg-background-secondary text-text-primary font-bold' : ''
                }`}
              >
                Help
              </button>
              {activeMenu === 'help' && (
                <div className="absolute top-[28px] left-0 bg-background-elevated border border-border rounded-md shadow-lg p-2xs z-[110] w-[170px] flex flex-col gap-[2px] animate-fade-in">
                  {onCheckUpdates && (
                    <div
                      onClick={() => {
                        onCheckUpdates()
                        setActiveMenu(null)
                      }}
                      className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                    >
                      <span className="flex items-center gap-xs">Check for Updates...</span>
                    </div>
                  )}
                  <div
                    onClick={showAbout}
                    className="flex items-center justify-between text-[10px] hover:bg-background-secondary hover:text-text-primary rounded px-xs py-2xs cursor-default text-text-secondary"
                  >
                    <span className="flex items-center gap-xs">
                      <Info size={12} /> About VersAI
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="h-4 w-[1px] bg-border-subtle mx-xs" />

          {/* Quick Action Icon Buttons */}
          <div className="flex items-center gap-3xs">
            <button
              onClick={onNewPlan}
              className="p-[4px] hover:bg-background-secondary hover:text-text-primary text-text-secondary rounded-sm transition-colors cursor-default"
              title="New Plan (Ctrl+N)"
            >
              <FilePlus size={13} />
            </button>
            <button
              onClick={onOpenPlan}
              className="p-[4px] hover:bg-background-secondary hover:text-text-primary text-text-secondary rounded-sm transition-colors cursor-default"
              title="Open Plan (Ctrl+O)"
            >
              <FolderOpen size={13} />
            </button>
            <button
              onClick={onSavePlan}
              className="p-[4px] hover:bg-background-secondary hover:text-text-primary text-text-secondary rounded-sm transition-colors cursor-default"
              title="Save Plan (Ctrl+S)"
            >
              <FloppyDisk size={13} />
            </button>
            <div className="h-3 w-[1px] bg-border-subtle/50 mx-[2px]" />
            <button
              onClick={onUndo}
              disabled={!canUndo}
              className={`p-[4px] rounded-sm transition-colors text-text-secondary ${
                canUndo
                  ? 'hover:bg-background-secondary hover:text-text-primary cursor-default'
                  : 'opacity-35 cursor-not-allowed'
              }`}
              title="Undo (Ctrl+Z)"
            >
              <ArrowUUpLeft size={13} />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              className={`p-[4px] rounded-sm transition-colors text-text-secondary ${
                canRedo
                  ? 'hover:bg-background-secondary hover:text-text-primary cursor-default'
                  : 'opacity-35 cursor-not-allowed'
              }`}
              title="Redo (Ctrl+Y)"
            >
              <ArrowUUpRight size={13} />
            </button>
          </div>
        </div>

        {/* Center: Draggable Title Area */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-center h-full">
          <span className="text-[10px] font-semibold text-text-muted select-none truncate max-w-[30%]">
            {projectName ? `VersAI - ${projectName}` : 'VersAI'}
          </span>
        </div>

        {/* Right: Window Controls */}
        <div
          className="flex items-center h-full mr-[-8px] shrink-0"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {/* Minimize Button */}
          <button
            onClick={handleMinimize}
            className="w-10 h-full flex items-center justify-center hover:bg-background-secondary text-text-secondary hover:text-text-primary transition-all cursor-default"
            title="Minimize"
          >
            <Minus size={13} weight="bold" />
          </button>

          {/* Maximize Button */}
          <button
            onClick={handleMaximize}
            className="w-10 h-full flex items-center justify-center hover:bg-background-secondary text-text-secondary hover:text-text-primary transition-all cursor-default"
            title={isMaximized ? 'Restore' : 'Maximize'}
          >
            {isMaximized ? <Copy size={12} weight="bold" /> : <Square size={11} weight="bold" />}
          </button>

          {/* Close Button */}
          <button
            onClick={handleClose}
            className="w-10 h-full flex items-center justify-center hover:bg-[#e81123] text-text-secondary hover:text-white transition-all cursor-default"
            title="Close"
          >
            <X size={13} weight="bold" />
          </button>
        </div>
      </header>
    </>
  )
}
