import { songActions, type SongAction } from '../../help/operatorManual'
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
  Info,
  Lock,
  LockOpen,
  ArrowCounterClockwise,
  Microphone
} from '@phosphor-icons/react'
import { useTheme } from '../../hooks/useTheme'
import { useAudioCaptureStore, useServiceRecordingStore, useSettingsStore } from '../../stores'
import { isLtcConsumerEligible, resolveActiveMicConsumers } from '../../audio/micConsumers'
import { Button, Dropdown, Popover } from '../ui'
import versaiIconWhite from '../../assets/logos/versai-logo-white.png'
import versaiIconBlack from '../../assets/logos/versai-logo-black.png'
import versaiTextWhite from '../../assets/logos/text-white.png'
import versaiTextBlack from '../../assets/logos/text-black.png'

interface TitleBarProps {
  projectName: string
  onThemes?: () => void
  onNewDeck?: () => void
  onNewPlan: () => void
  onOpenPlan: () => void
  onCheckPlan?: () => void
  onOpenService?: () => void
  onExportService?: () => void
  onPlanHistory?: (mode: 'duplicate' | 'history') => void
  onSavePlan: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  workspaceMenu?: React.ReactNode
  onSongAction: (action: SongAction) => void
  onRecovery?: () => void
  onProduction?: (tool: import('./publicControls').PublicTool) => void
  onGuide?: () => void
  onOpenHelp: () => void
  onOpenSettings: () => void
  onOpenAbout?: () => void
  onToggleTranscript?: () => void
  layoutLocked?: boolean
  onToggleLayoutLock?: () => void
  onRestorePreset?: () => void
  presetName?: string
  onCheckUpdates?: () => void
}

export const TITLE_BAR_MENU_TRIGGER_CLASS =
  'h-6 px-xs rounded-sm text-xs font-medium text-text-secondary hover:bg-accent hover:text-text-primary transition-colors cursor-default'

const TITLE_BAR_ACTION_BUTTON_CLASS =
  'h-6 w-6 p-0 rounded-sm text-text-secondary hover:bg-accent hover:text-text-primary [&_svg]:size-3.5 transition-colors'

const TITLE_BAR_WINDOW_CONTROL_CLASS =
  'w-10 h-full rounded-none p-0 text-text-secondary [&_svg]:size-3.5 transition-colors'

/** Shared non-pulsing red live-microphone glyph used by both capture toast and TitleBar indicator. */
export const LiveMicIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <Microphone
    size={size}
    weight="fill"
    className="text-status-recording shrink-0"
    aria-hidden="true"
  />
)

export const TitleBar: React.FC<TitleBarProps> = ({
  projectName,
  onThemes,
  onNewDeck,
  onNewPlan,
  onOpenPlan,
  onSavePlan,
  onCheckPlan,
  onOpenService,
  onExportService,
  onPlanHistory,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  workspaceMenu,
  onSongAction,
  onOpenHelp,
  onRecovery,
  onProduction,
  onGuide,
  onOpenSettings,
  onOpenAbout,
  onToggleTranscript,
  layoutLocked = false,
  onToggleLayoutLock,
  onRestorePreset,
  presetName,
  onCheckUpdates
}) => {
  const [isMaximized, setIsMaximized] = useState(false)
  const [micMenuOpen, setMicMenuOpen] = useState(false)
  const { isDark } = useTheme()
  const isCapturing = useAudioCaptureStore((s) => s.isCapturing)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const ltcEnabled = useSettingsStore((s) => s.ltcEnabled)
  const ltcAudioDeviceId = useSettingsStore((s) => s.ltcAudioDeviceId)
  const audioInputDeviceId = useSettingsStore((s) => s.audioInputDeviceId)
  const transcriptRetentionMode = useSettingsStore((s) => s.transcriptRetentionMode)
  const recordingActive = useServiceRecordingStore((s) => s.active)
  const micSummary = resolveActiveMicConsumers({
    transcriptionEnabled: audioCaptureEnabled,
    recordingActive,
    ltcEnabled: isLtcConsumerEligible({
      ltcEnabled,
      ltcAudioDeviceId,
      audioInputDeviceId
    }),
    transcriptRetentionMode
  })
  const showMicIndicator = isCapturing || micSummary.anyActive

  useEffect(() => {
    // Check initial window maximized state
    window.api.window.isMaximized().then((res) => {
      if (res.success && typeof res.data === 'boolean') {
        setIsMaximized(res.data)
      }
    })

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
      onClick: onSavePlan
    },
    { id: 'check-plan', label: 'Check Plan Dependencies', onClick: () => onCheckPlan?.() },
    { id: 'recovery', label: 'Venue and recovery', onClick: () => onRecovery?.() },
    { id: 'open-service', label: 'Open Portable Service', onClick: () => onOpenService?.() },
    { id: 'export-service', label: 'Export Portable Service', onClick: () => onExportService?.() },
    { id: 'duplicate-plan', label: 'Duplicate Plan', onClick: () => onPlanHistory?.('duplicate') },
    {
      id: 'plan-checkpoints',
      label: 'Plan Checkpoints',
      onClick: () => onPlanHistory?.('history')
    },
    ...(onNewDeck ? [{ id: 'new-slide-deck', label: 'New Slide Deck', onClick: onNewDeck }] : []),
    ...Object.entries(songActions).map(([id, label], index) => ({
      id,
      label,
      separatorBefore: index === 0,
      onClick: () => onSongAction(id as SongAction)
    })),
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
      id: 'camera',
      label: 'Camera',
      disabled: !onProduction,
      onClick: () => onProduction?.('camera')
    },
    {
      id: 'notices',
      label: 'Notices',
      disabled: !onProduction,
      onClick: () => onProduction?.('notices')
    },
    {
      id: 'themes',
      label: 'Theme & Style Editor',
      disabled: !onThemes,
      onClick: () => onThemes?.()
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

  const helpItems = [
    { id: 'operator-help', label: 'Operator help', onClick: onOpenHelp },
    ...(onGuide ? [{ id: 'volunteer', label: 'Volunteer guide', onClick: onGuide }] : []),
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
      onClick: onOpenAbout ?? onOpenSettings
    }
  ]

  return (
    <header
      className="h-9 bg-background-elevated border-b border-border-subtle flex items-center justify-between text-text-primary px-sm select-none shrink-0 relative z-[100] w-full min-w-0 animate-fade-in"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: Logo & Dropdown Menu & Quick Action Buttons */}
      <div
        className="flex items-center gap-xs h-full shrink-0"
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
            className="h-[13px] w-auto max-w-[72px] object-contain object-left opacity-70 hover:opacity-100 transition-opacity overflow-hidden"
            draggable={false}
          />
        </div>

        {/* Menu Items */}
        <div className="flex items-center h-full relative gap-3xs">
          <Dropdown
            align="left"
            contentClassName="w-[230px] z-[110]"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className={TITLE_BAR_MENU_TRIGGER_CLASS}
              >
                File
              </Button>
            }
            items={fileItems}
          />
          <Dropdown
            align="left"
            contentClassName="w-[230px] z-[110]"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className={TITLE_BAR_MENU_TRIGGER_CLASS}
              >
                Edit
              </Button>
            }
            items={editItems}
          />
          {workspaceMenu}
          <Dropdown
            align="left"
            contentClassName="w-[170px] z-[110]"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className={TITLE_BAR_MENU_TRIGGER_CLASS}
              >
                Help
              </Button>
            }
            items={helpItems}
          />
        </div>

        <div className="h-3.5 w-[1px] bg-border-subtle mx-xs shrink-0" />

        {/* Quick Action Icon Buttons */}
        <div className="flex items-center gap-3xs">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onNewPlan}
            className={TITLE_BAR_ACTION_BUTTON_CLASS}
            title="New Plan (Ctrl+N)"
            aria-label="New Plan"
          >
            <FilePlus size={14} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenPlan}
            className={TITLE_BAR_ACTION_BUTTON_CLASS}
            title="Open Plan (Ctrl+O)"
            aria-label="Open Plan"
          >
            <FolderOpen size={14} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onSavePlan}
            className={TITLE_BAR_ACTION_BUTTON_CLASS}
            title="Save Plan"
            aria-label="Save Plan"
          >
            <FloppyDisk size={14} />
          </Button>
          <div className="h-3.5 w-[1px] bg-border-subtle/60 mx-3xs shrink-0" />
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onUndo}
            disabled={!canUndo}
            className={`${TITLE_BAR_ACTION_BUTTON_CLASS} ${!canUndo ? 'opacity-35' : ''}`}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <ArrowUUpLeft size={14} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onRedo}
            disabled={!canRedo}
            className={`${TITLE_BAR_ACTION_BUTTON_CLASS} ${!canRedo ? 'opacity-35' : ''}`}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <ArrowUUpRight size={14} />
          </Button>
        </div>
      </div>

      {/* Draggable plan name beside file actions */}
      <div className="flex-1 min-w-0 flex items-center px-sm h-full" title={projectName}>
        <span className="text-xs font-medium text-text-muted select-none truncate">
          {projectName}
        </span>
      </div>

      {/* Right: Window Controls */}
      <div
        className="flex items-center h-full mr-[-8px] shrink-0"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {onToggleLayoutLock && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className={
              TITLE_BAR_ACTION_BUTTON_CLASS +
              (layoutLocked ? ' bg-action-primary/15 text-action-primary' : '')
            }
            title={layoutLocked ? 'Unlock workspace layout' : 'Lock workspace layout'}
            aria-label="Lock workspace layout"
            aria-pressed={layoutLocked}
            onClick={onToggleLayoutLock}
          >
            {layoutLocked ? <Lock weight="fill" /> : <LockOpen />}
          </Button>
        )}
        {onRestorePreset && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className={TITLE_BAR_ACTION_BUTTON_CLASS}
            title={
              layoutLocked
                ? 'Unlock before resetting the layout'
                : 'Restore ' + presetName + ' layout'
            }
            aria-label="Restore active layout"
            disabled={layoutLocked}
            onClick={onRestorePreset}
          >
            <ArrowCounterClockwise />
          </Button>
        )}
        {showMicIndicator ? (
          <div className="flex items-center gap-0.5 mr-xs">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-testid="titlebar-mic-active-indicator"
              onClick={onToggleTranscript}
              title="Show or hide Live transcript. Microphone stays on."
              aria-label="Microphone active — toggle Live transcript"
              className="h-6 w-6 p-0 rounded-sm bg-status-recording/10 hover:bg-status-recording/20 text-status-recording border border-status-recording/25 flex items-center justify-center [&_svg]:size-3.5 transition-colors"
            >
              <LiveMicIcon size={14} />
            </Button>
            {micSummary.anyActive ? (
              <Popover
                isOpen={micMenuOpen}
                onClose={() => setMicMenuOpen(false)}
                align="right"
                aria-label="Active microphone consumers"
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    data-testid="titlebar-mic-consumers-button"
                    aria-expanded={micMenuOpen}
                    aria-label={`Microphone in use by ${micSummary.consumers.length} ${micSummary.consumers.length === 1 ? 'consumer' : 'consumers'}`}
                    title="View active microphone consumers and stop controls"
                    onClick={() => setMicMenuOpen((open) => !open)}
                    className="h-6 px-1.5 rounded-sm bg-status-recording/10 hover:bg-status-recording/20 text-status-recording border border-status-recording/25 text-[10px] font-semibold"
                  >
                    {micSummary.consumers.length}
                  </Button>
                }
                contentClassName="w-72 p-2.5"
              >
                <div className="flex flex-col gap-2" data-testid="titlebar-mic-consumers-popover">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-text-primary">
                      Microphone in use
                    </span>
                    <span className="text-[11px] text-text-secondary">
                      {micSummary.savesAudio && micSummary.savesText
                        ? 'Saving audio and transcript locally.'
                        : micSummary.savesAudio
                          ? 'Saving audio locally.'
                          : micSummary.savesText
                            ? 'Saving transcript locally.'
                            : 'Not saving audio or transcript.'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5 border-t border-border-subtle pt-2">
                    {micSummary.consumers.map((consumer) => (
                      <div
                        key={consumer.id}
                        className="flex items-center justify-between gap-2 text-[11px]"
                        data-testid={`mic-consumer-${consumer.id}`}
                      >
                        <div className="min-w-0 flex flex-col">
                          <span className="font-medium text-text-primary truncate">
                            {consumer.label}
                          </span>
                          <span className="text-[10px] text-text-secondary truncate">
                            {consumer.saveSummary}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label={consumer.stopLabel}
                          className="h-6 px-2 text-[10px] shrink-0 border border-border-subtle"
                          onClick={() => {
                            if (consumer.id === 'transcription') {
                              void useSettingsStore
                                .getState()
                                .updateSettings({ audioCaptureEnabled: false })
                            } else if (consumer.id === 'recording') {
                              void useServiceRecordingStore.getState().stopRecording()
                            } else {
                              void useSettingsStore.getState().updateSettings({ ltcEnabled: false })
                            }
                          }}
                        >
                          Stop
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </Popover>
            ) : null}
          </div>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleMinimize}
          className={`${TITLE_BAR_WINDOW_CONTROL_CLASS} hover:text-text-primary hover:bg-accent`}
          title="Minimize"
          aria-label="Minimize"
        >
          <Minus size={14} weight="bold" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleMaximize}
          className={`${TITLE_BAR_WINDOW_CONTROL_CLASS} hover:text-text-primary hover:bg-accent`}
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore' : 'Maximize'}
        >
          {isMaximized ? <Copy size={13} weight="bold" /> : <Square size={12} weight="bold" />}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleClose}
          className={`${TITLE_BAR_WINDOW_CONTROL_CLASS} hover:text-white hover:bg-[#e81123]`}
          title="Close"
          aria-label="Close"
        >
          <X size={14} weight="bold" />
        </Button>
      </div>
    </header>
  )
}
