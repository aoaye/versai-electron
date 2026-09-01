import React, { useState, useEffect } from 'react'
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
import { Button, Dropdown } from '../ui'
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
  /** When false, Monitor / Focus Editor View items are disabled (Dockview remapping → VRS-194). */
  layoutViewControlsEnabled?: boolean
  onOpenSettings: () => void
  onCheckUpdates?: () => void
}

const menuTriggerClassName =
  'px-2xs py-[4px] h-auto rounded-sm text-[11px] font-medium text-text-secondary hover:bg-background-secondary hover:text-text-primary transition-colors cursor-default'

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
  layoutViewControlsEnabled = true,
  onOpenSettings,
  onCheckUpdates
}) => {
  const [isMaximized, setIsMaximized] = useState(false)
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

  const showAbout = (): void => {
    alert(
      'VersAI\nVersion 1.0.0\nA modern intelligent worship presentation system built with Electron.'
    )
  }

  const fileItems = [
    {
      id: 'new-plan',
      label: 'New Plan',
      icon: <FilePlus size={12} />,
      shortcut: 'Ctrl+N',
      onClick: onNewPlan
    },
    {
      id: 'open-plan',
      label: 'Open Plan',
      icon: <FolderOpen size={12} />,
      shortcut: 'Ctrl+O',
      onClick: onOpenPlan
    },
    {
      id: 'save-plan',
      label: 'Save Plan',
      icon: <FloppyDisk size={12} />,
      shortcut: 'Ctrl+S',
      onClick: onSavePlan
    },
    {
      id: 'exit',
      label: 'Exit',
      icon: <X size={12} />,
      shortcut: 'Alt+F4',
      variant: 'danger' as const,
      separatorBefore: true,
      onClick: handleClose
    }
  ]

  const editItems = [
    {
      id: 'undo',
      label: 'Undo',
      icon: <ArrowUUpLeft size={12} />,
      shortcut: 'Ctrl+Z',
      disabled: !canUndo,
      onClick: () => {
        if (canUndo) onUndo()
      }
    },
    {
      id: 'redo',
      label: 'Redo',
      icon: <ArrowUUpRight size={12} />,
      shortcut: 'Ctrl+Y',
      disabled: !canRedo,
      onClick: () => {
        if (canRedo) onRedo()
      }
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Gear size={12} />,
      shortcut: 'Ctrl+,',
      separatorBefore: true,
      onClick: onOpenSettings
    }
  ]

  const viewItems = [
    {
      id: 'toggle-monitor',
      label: isMonitorActive ? 'Toggle Monitor Display ●' : 'Toggle Monitor Display',
      icon: <Monitor size={12} />,
      disabled: !layoutViewControlsEnabled,
      onClick: onToggleMonitor
    },
    {
      id: 'toggle-focus',
      label: isTextToolActive ? 'Toggle Focus Editor ●' : 'Toggle Focus Editor',
      icon: <TextT size={12} />,
      disabled: !layoutViewControlsEnabled,
      onClick: onToggleTextTool
    }
  ]

  const helpItems = [
    ...(onCheckUpdates
      ? [
          {
            id: 'check-updates',
            label: 'Check for Updates...',
            onClick: onCheckUpdates
          }
        ]
      : []),
    {
      id: 'about',
      label: 'About VersAI',
      icon: <Info size={12} />,
      onClick: showAbout
    }
  ]

  return (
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
        <div className="flex items-center text-[11px] font-medium text-text-secondary h-full relative gap-2xs">
          <Dropdown
            align="left"
            contentClassName="w-[160px] z-[110]"
            trigger={
              <Button type="button" variant="ghost" size="sm" className={menuTriggerClassName}>
                File
              </Button>
            }
            items={fileItems}
          />
          <Dropdown
            align="left"
            contentClassName="w-[160px] z-[110]"
            trigger={
              <Button type="button" variant="ghost" size="sm" className={menuTriggerClassName}>
                Edit
              </Button>
            }
            items={editItems}
          />
          <Dropdown
            align="left"
            contentClassName="w-[180px] z-[110]"
            trigger={
              <Button type="button" variant="ghost" size="sm" className={menuTriggerClassName}>
                View
              </Button>
            }
            items={viewItems}
          />
          <Dropdown
            align="left"
            contentClassName="w-[170px] z-[110]"
            trigger={
              <Button type="button" variant="ghost" size="sm" className={menuTriggerClassName}>
                Help
              </Button>
            }
            items={helpItems}
          />
        </div>

        <div className="h-4 w-[1px] bg-border-subtle mx-xs" />

        {/* Quick Action Icon Buttons */}
        <div className="flex items-center gap-3xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onNewPlan}
            className="p-[4px] h-auto text-text-secondary hover:text-text-primary"
            title="New Plan (Ctrl+N)"
            aria-label="New Plan"
          >
            <FilePlus size={13} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onOpenPlan}
            className="p-[4px] h-auto text-text-secondary hover:text-text-primary"
            title="Open Plan (Ctrl+O)"
            aria-label="Open Plan"
          >
            <FolderOpen size={13} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onSavePlan}
            className="p-[4px] h-auto text-text-secondary hover:text-text-primary"
            title="Save Plan (Ctrl+S)"
            aria-label="Save Plan"
          >
            <FloppyDisk size={13} />
          </Button>
          <div className="h-3 w-[1px] bg-border-subtle/50 mx-[2px]" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onUndo}
            disabled={!canUndo}
            className={`p-[4px] h-auto text-text-secondary ${
              canUndo ? 'hover:text-text-primary' : 'opacity-35'
            }`}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <ArrowUUpLeft size={13} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRedo}
            disabled={!canRedo}
            className={`p-[4px] h-auto text-text-secondary ${
              canRedo ? 'hover:text-text-primary' : 'opacity-35'
            }`}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <ArrowUUpRight size={13} />
          </Button>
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
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleMinimize}
          className="w-10 h-full rounded-none p-0 text-text-secondary hover:text-text-primary hover:bg-background-secondary"
          title="Minimize"
          aria-label="Minimize"
        >
          <Minus size={13} weight="bold" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleMaximize}
          className="w-10 h-full rounded-none p-0 text-text-secondary hover:text-text-primary hover:bg-background-secondary"
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore' : 'Maximize'}
        >
          {isMaximized ? <Copy size={12} weight="bold" /> : <Square size={11} weight="bold" />}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleClose}
          className="w-10 h-full rounded-none p-0 text-text-secondary hover:text-white hover:bg-[#e81123]"
          title="Close"
          aria-label="Close"
        >
          <X size={13} weight="bold" />
        </Button>
      </div>
    </header>
  )
}
