import React, { useRef, useState } from 'react'
import {
  CaretDown,
  DotsThree,
  Gear,
  Monitor,
  Plus,
  Sliders,
  TextT,
  Timer,
  Trash,
  UploadSimple
} from '@phosphor-icons/react'
import type { AutosaveStatus } from '../../../../shared/types'
import type { GlobalSearchResult } from '../../search/globalSearch'
import type { SearchResultAction } from '../../search/insertServiceItem'
import type { WorkspacePanelId } from '../../../../shared/workspacePanels'
import { Button, Dropdown, Input, SegmentedControl } from '../ui'
import { GlobalSearchBar } from './GlobalSearchBar'
import { WorkspacePanelsMenu } from './WorkspacePanelsMenu'
import { WorkspaceLayoutsMenu } from './WorkspaceLayoutsMenu'
import { headerDensityFromWidth } from './headerDensity'
import type {
  BuiltinWorkflowPresetId,
  WorkspaceUserPreset
} from '../../../../shared/workspaceLayoutPresets'
import { useElementWidth } from '../../hooks/useElementWidth'

const formatTime = (seconds: number): string => {
  const isNegative = seconds < 0
  const abs = Math.abs(seconds)
  const mins = Math.floor(abs / 60)
  const secs = abs % 60
  return `${isNegative ? '+' : ''}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

const getPresetLabel = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (secs === 0) return `${mins} Min`
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

const TRANSITION_ITEMS = [
  { id: 'cut', label: 'cut' },
  { id: 'fade', label: 'fade' },
  { id: 'dissolve', label: 'dissolve' }
]

const THEME_ITEMS = [
  { id: 'dark', label: 'dark' },
  { id: 'light', label: 'light' },
  { id: 'system', label: 'system' }
]

export type WorkspaceToolbarCategory = 'slides' | 'style' | 'ai' | 'view'

const TOOLBAR_CATEGORIES: { id: WorkspaceToolbarCategory; label: string }[] = [
  { id: 'slides', label: 'Slide controls' },
  { id: 'style', label: 'Style' },
  { id: 'ai', label: 'AI tools' },
  { id: 'view', label: 'View' }
]

export interface WorkspaceHeaderProps {
  hasActiveProject: boolean
  autosaveStatus: AutosaveStatus
  hasUnsavedChanges: boolean
  searchInputRef?: React.RefObject<HTMLInputElement | null>
  searchQuery: string
  onSearchQueryChange: (query: string) => void
  onSearchFocusChange: (focused: boolean) => void
  onSearch: (query: string) => Promise<GlobalSearchResult[]>
  onSelectResult: (result: GlobalSearchResult) => void
  onResultAction: (result: GlobalSearchResult, action: SearchResultAction) => void
  activeLibraryTab: 'songs' | 'scriptures'
  isNewSong: boolean
  isImportingSong: boolean
  onNewSong: () => void
  onImportSong: () => void
  onOpenScriptureStyle: () => void
  defaultTransition: 'cut' | 'fade' | 'dissolve'
  defaultTransitionDuration: number
  onTransitionChange: (transition: 'cut' | 'fade' | 'dissolve') => void
  onDurationChange: (ms: number) => void
  isOutputVisible: boolean
  onToggleOutput: () => void
  isEditorFocused: boolean
  onToggleEditorFocus: () => void
  /** When false, Monitor / Editor Focus are disabled (Dockview remapping → VRS-194). */
  layoutViewControlsEnabled?: boolean
  /** Present Dockview panel ids for the Workspace / Panels menu (VRS-192). */
  workspacePresentPanelIds?: readonly WorkspacePanelId[]
  workspaceActivePanelId?: WorkspacePanelId | null
  onSelectWorkspacePanel?: (id: WorkspacePanelId) => void
  onMaximizeActiveWorkspacePanel?: () => void
  onFloatActiveWorkspacePanel?: () => void
  onHideActiveWorkspacePanel?: () => void
  onResetWorkspaceLayout?: () => void
  activeWorkflowPresetId?: string | null
  workspaceUserPresets?: readonly WorkspaceUserPreset[]
  onApplyBuiltinWorkflowPreset?: (id: BuiltinWorkflowPresetId) => void
  onApplyUserWorkflowPreset?: (id: string) => void
  onSaveWorkflowPreset?: () => void
  onRenameWorkflowPreset?: (id: string) => void
  onReplaceWorkflowPreset?: (id: string) => void
  onDeleteWorkflowPreset?: (id: string) => void
  isTimerActive: boolean
  countdownTimeLeft: number
  timerPresets: number[]
  onStartTimer: (seconds: number) => void
  onStopTimer: () => void
  onResumeTimer: () => void
  onAddTimerSeconds: (seconds: number) => void
  onSubtractTimerSeconds: (seconds: number) => void
  onResetTimer: () => void
  onClearTimer: () => void
  onRemoveTimerPreset: (seconds: number) => void
  onAddTimerPreset: (seconds: number) => void
  onNotify: (message: string, type?: 'success' | 'warning' | 'info' | 'danger') => void
  onOpenSettings: () => void
  theme: 'dark' | 'light' | 'system'
  onThemeChange: (theme: 'dark' | 'light' | 'system') => void
  /** VRS-161 service run controls */
  serviceRunStatus?: 'ACTIVE' | 'ENDED' | 'INTERRUPTED' | null
  serviceElapsedLabel?: string
  serviceFallbackNotice?: string | null
  /** Non-modal entitlement change during ACTIVE run (VRS-188). */
  entitlementRunDeferredNotice?: string | null
  onStartService?: () => void
  onOpenProductionPreflight?: () => void
  onEndService?: () => void
  onDiscardService?: () => void
  onDismissServiceFallbackNotice?: () => void
  onDismissEntitlementRunDeferredNotice?: () => void
  /** Open Service Review for last ended/interrupted run (VRS-226). */
  onOpenServiceReview?: () => void
  /** True when a reviewable run id is available. */
  serviceReviewAvailable?: boolean
  /** Open Archive workspace for browsing retained services (VRS-271). */
  onOpenArchive?: () => void
  /** VRS-141 optional local service recording */
  recordingActive?: boolean
  onOpenRecordingPreflight?: () => void
  onStopRecording?: () => void
}

export const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = ({
  hasActiveProject,
  autosaveStatus,
  hasUnsavedChanges,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchFocusChange,
  onSearch,
  onSelectResult,
  onResultAction,
  activeLibraryTab,
  isNewSong,
  isImportingSong,
  onNewSong,
  onImportSong,
  onOpenScriptureStyle,
  defaultTransition,
  defaultTransitionDuration,
  onTransitionChange,
  onDurationChange,
  isOutputVisible,
  onToggleOutput,
  isEditorFocused,
  onToggleEditorFocus,
  layoutViewControlsEnabled = true,
  workspacePresentPanelIds,
  workspaceActivePanelId = null,
  onSelectWorkspacePanel,
  onMaximizeActiveWorkspacePanel,
  onFloatActiveWorkspacePanel,
  onHideActiveWorkspacePanel,
  onResetWorkspaceLayout,
  activeWorkflowPresetId = null,
  workspaceUserPresets = [],
  onApplyBuiltinWorkflowPreset,
  onApplyUserWorkflowPreset,
  onSaveWorkflowPreset,
  onRenameWorkflowPreset,
  onReplaceWorkflowPreset,
  onDeleteWorkflowPreset,
  isTimerActive,
  countdownTimeLeft,
  timerPresets,
  onStartTimer,
  onStopTimer,
  onResumeTimer,
  onAddTimerSeconds,
  onSubtractTimerSeconds,
  onResetTimer,
  onClearTimer,
  onRemoveTimerPreset,
  onAddTimerPreset,
  onNotify,
  onOpenSettings,
  theme,
  onThemeChange,
  serviceRunStatus = null,
  serviceElapsedLabel = '00:00',
  serviceFallbackNotice = null,
  entitlementRunDeferredNotice = null,
  onStartService,
  onOpenProductionPreflight,
  onEndService,
  onDiscardService,
  onDismissServiceFallbackNotice,
  onDismissEntitlementRunDeferredNotice,
  onOpenServiceReview,
  serviceReviewAvailable = false,
  onOpenArchive,
  recordingActive = false,
  onOpenRecordingPreflight,
  onStopRecording
}) => {
  const headerRef = useRef<HTMLElement>(null)
  const headerWidth = useElementWidth(headerRef)
  const density = headerDensityFromWidth(headerWidth)
  const { iconOnly, timerCollapsed, searchCollapsed, overflowMenu } = density

  const [toolbarCategory, setToolbarCategory] = useState<WorkspaceToolbarCategory>('slides')
  const [isTimerDropdownOpen, setIsTimerDropdownOpen] = useState(false)
  const [customMin, setCustomMin] = useState('5')
  const [customSec, setCustomSec] = useState('0')

  const saveStatus =
    autosaveStatus === 'saving'
      ? 'Saving'
      : hasUnsavedChanges || autosaveStatus === 'error'
        ? 'Unsaved Changes'
        : 'Saved'

  const overflowItems = [
    ...(activeLibraryTab === 'songs'
      ? [
          { id: 'new-song', label: 'New Song', onClick: onNewSong },
          { id: 'import-song', label: 'Import Song', onClick: onImportSong }
        ]
      : [
          {
            id: 'scripture-style',
            label: 'Style Settings',
            onClick: onOpenScriptureStyle
          }
        ]),
    ...(serviceRunStatus === 'ACTIVE'
      ? [
          {
            id: 'end-service',
            label: `End Service (${serviceElapsedLabel})`,
            onClick: () => onEndService?.()
          }
        ]
      : serviceRunStatus === 'INTERRUPTED'
        ? [
            {
              id: 'end-interrupted-service',
              label: 'End Interrupted Service',
              onClick: () => onEndService?.()
            },
            {
              id: 'discard-service',
              label: 'Discard Interrupted Service',
              onClick: () => onDiscardService?.()
            }
          ]
        : [
            {
              id: 'production-preflight',
              label: 'Production Preflight…',
              onClick: () => onOpenProductionPreflight?.()
            },
            {
              id: 'start-service',
              label: 'Start Service',
              onClick: () => onStartService?.()
            }
          ]),
    ...(recordingActive
      ? [
          {
            id: 'stop-recording',
            label: 'Stop Recording',
            onClick: () => onStopRecording?.()
          }
        ]
      : [
          {
            id: 'start-recording',
            label: 'Start Recording…',
            onClick: () => onOpenRecordingPreflight?.()
          }
        ]),
    ...(serviceReviewAvailable
      ? [
          {
            id: 'open-service-review',
            label: 'Open Service Review',
            onClick: () => onOpenServiceReview?.()
          }
        ]
      : []),
    ...(onOpenArchive
      ? [
          {
            id: 'open-archive',
            label: 'Open Archive',
            onClick: () => onOpenArchive?.()
          }
        ]
      : []),
    { id: 'theme-dark', label: 'Theme: Dark', onClick: () => onThemeChange('dark') },
    { id: 'theme-light', label: 'Theme: Light', onClick: () => onThemeChange('light') },
    { id: 'theme-system', label: 'Theme: System', onClick: () => onThemeChange('system') },
    { id: 'tr-cut', label: 'Transition: Cut', onClick: () => onTransitionChange('cut') },
    { id: 'tr-fade', label: 'Transition: Fade', onClick: () => onTransitionChange('fade') },
    {
      id: 'tr-dissolve',
      label: 'Transition: Dissolve',
      onClick: () => onTransitionChange('dissolve')
    }
  ]

  const categoryButtonClass = (id: WorkspaceToolbarCategory): string =>
    `px-sm py-[3px] text-[10px] font-bold rounded-pill h-auto whitespace-nowrap ${
      toolbarCategory === id
        ? 'bg-action-accent text-white shadow-xs hover:bg-action-accent hover:text-white'
        : 'text-text-secondary hover:bg-action-accent/15 hover:text-text-primary'
    }`

  const slideControls = (
    <div className="flex items-center gap-xs min-w-0" data-testid="toolbar-context-slides">
      {!iconOnly && (
        <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider shrink-0">
          Transition:
        </span>
      )}
      <SegmentedControl
        aria-label="Transition"
        items={TRANSITION_ITEMS}
        value={defaultTransition}
        onChange={(value) => onTransitionChange(value as 'cut' | 'fade' | 'dissolve')}
        className="bg-background border border-border-subtle p-3xs rounded-pill gap-4xs shrink-0 capitalize"
      />
      <div className="h-4 w-[1px] bg-border-subtle mx-2xs shrink-0" />
      {!iconOnly && (
        <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider shrink-0">
          Duration:
        </span>
      )}
      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range input; no Input range variant yet */}
      <input
        type="range"
        min="100"
        max="2000"
        step="50"
        value={defaultTransitionDuration}
        onChange={(e) => onDurationChange(parseInt(e.target.value))}
        className="w-20 accent-action-primary cursor-pointer animate-fade-in"
        title="Transition duration"
        aria-label="Transition duration"
      />
      <span className="text-[10px] font-semibold text-text-secondary w-10 shrink-0">
        {defaultTransitionDuration}ms
      </span>
    </div>
  )

  const styleControls = (
    <div className="flex items-center min-w-0" data-testid="toolbar-context-style">
      {activeLibraryTab === 'songs' ? (
        <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill gap-4xs shrink-0 select-none">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onNewSong}
            title="New Song"
            aria-label="New Song"
            className={`px-sm py-[3px] text-[10px] font-bold rounded-pill h-auto ${
              isNewSong && !isImportingSong
                ? 'bg-action-accent text-white shadow-xs hover:bg-action-accent hover:text-white'
                : 'text-text-secondary hover:bg-action-accent/15 hover:text-text-primary'
            }`}
          >
            <Plus size={10} weight="bold" />
            {!iconOnly && 'New Song'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onImportSong}
            title="Import Song"
            aria-label="Import Song"
            className={`px-sm py-[3px] text-[10px] font-bold rounded-pill h-auto ${
              isImportingSong
                ? 'bg-action-accent text-white shadow-xs hover:bg-action-accent hover:text-white'
                : 'text-text-secondary hover:bg-action-accent/15 hover:text-text-primary'
            }`}
          >
            <UploadSimple size={10} weight="bold" />
            {!iconOnly && 'Import Song'}
          </Button>
        </div>
      ) : (
        <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill gap-4xs shrink-0 select-none">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onOpenScriptureStyle}
            title="Style Settings"
            aria-label="Style Settings"
            className="px-sm py-[3px] text-[10px] font-bold rounded-pill h-auto text-text-secondary hover:bg-action-accent/15 hover:text-text-primary"
          >
            <Sliders size={10} weight="bold" />
            {!iconOnly && 'Style Settings'}
          </Button>
        </div>
      )}
    </div>
  )

  const aiControls = (
    <div className="flex items-center gap-2xs shrink-0" data-testid="toolbar-context-ai">
      {recordingActive ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onStopRecording?.()}
          aria-label="Stop Recording"
          title="Stop Recording"
          aria-pressed={true}
          data-testid="stop-recording"
          className="text-[11px] font-semibold h-7 px-sm text-status-recording hover:text-status-recording"
        >
          <span
            className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-status-recording animate-pulse"
            aria-hidden
          />
          REC
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onOpenRecordingPreflight?.()}
          aria-label="Start Recording"
          title="Start Recording"
          aria-pressed={false}
          data-testid="start-recording"
          className="text-[11px] font-semibold h-7 px-sm text-text-secondary hover:text-text-primary"
        >
          Record
        </Button>
      )}
    </div>
  )

  const viewControls = (
    <div className="flex items-center gap-xs min-w-0" data-testid="toolbar-context-view">
      {onApplyBuiltinWorkflowPreset && onSaveWorkflowPreset ? (
        <WorkspaceLayoutsMenu
          activePresetId={activeWorkflowPresetId}
          editorFocusActive={isEditorFocused}
          userPresets={workspaceUserPresets}
          onApplyBuiltin={onApplyBuiltinWorkflowPreset}
          onToggleEditorFocus={onToggleEditorFocus}
          onApplyUserPreset={onApplyUserWorkflowPreset ?? (() => undefined)}
          onSaveCurrentPreset={onSaveWorkflowPreset}
          onRenameUserPreset={onRenameWorkflowPreset ?? (() => undefined)}
          onReplaceUserPreset={onReplaceWorkflowPreset ?? (() => undefined)}
          onDeleteUserPreset={onDeleteWorkflowPreset ?? (() => undefined)}
          iconOnly={iconOnly}
        />
      ) : null}
      {onSelectWorkspacePanel ? (
        <WorkspacePanelsMenu
          presentIds={workspacePresentPanelIds ?? []}
          onSelectPanel={onSelectWorkspacePanel}
          activePanelId={workspaceActivePanelId}
          onMaximizeActive={onMaximizeActiveWorkspacePanel}
          onFloatActive={onFloatActiveWorkspacePanel}
          onHideActive={onHideActiveWorkspacePanel}
          onResetLayout={onResetWorkspaceLayout}
          iconOnly={iconOnly}
        />
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        onClick={onToggleOutput}
        disabled={!layoutViewControlsEnabled}
        title={
          layoutViewControlsEnabled
            ? 'Toggle Output Preview panel visibility'
            : 'Output panel toggle remaps in VRS-194'
        }
        aria-label="Toggle Output Preview panel visibility"
        className={`text-[11px] font-semibold h-7 flex items-center gap-xs ${
          isOutputVisible
            ? 'text-action-primary hover:text-action-primary-hover bg-background-secondary'
            : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        <Monitor size={13} weight="bold" />
        {!iconOnly && <span>Monitor</span>}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        onClick={onToggleEditorFocus}
        disabled={!layoutViewControlsEnabled}
        title={
          layoutViewControlsEnabled
            ? 'Toggle Editor Focus (maximize Editor / Viewer)'
            : 'Editor focus remaps in VRS-194'
        }
        aria-label="Toggle Editor Focus"
        className={`text-[11px] font-semibold h-7 flex items-center gap-xs ${
          isEditorFocused
            ? 'text-action-accent hover:text-action-accent-hover bg-background-secondary'
            : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        <TextT size={13} weight="bold" />
        {!iconOnly && <span>Editor Focus</span>}
      </Button>

      <div className="relative">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsTimerDropdownOpen(!isTimerDropdownOpen)}
          title="Worship Service Countdown Timer"
          aria-label="Worship Service Countdown Timer"
          className={`text-[11px] font-semibold h-7 flex items-center gap-xs transition-all duration-fast ${
            isTimerActive
              ? 'text-status-live bg-background-secondary font-bold'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <Timer size={13} weight="bold" />
          {!timerCollapsed && (
            <span>{isTimerActive ? formatTime(countdownTimeLeft) : 'Timer'}</span>
          )}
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
                    onStartTimer(seconds)
                    setIsTimerDropdownOpen(false)
                  }}
                  className="text-left text-[10px] h-6 justify-start flex-1 hover:bg-transparent px-2xs"
                >
                  Start {getPresetLabel(seconds)} Timer
                </Button>
                {seconds !== 300 && seconds !== 600 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemoveTimerPreset(seconds)
                    }}
                    className="text-text-muted hover:text-status-recording h-auto p-[2px]"
                    title="Remove preset"
                    aria-label="Remove preset"
                  >
                    <Trash size={11} />
                  </Button>
                )}
              </div>
            ))}

            <div className="h-[1px] bg-border-subtle my-[2px]" />
            <div className="text-[9px] font-bold text-text-muted px-2xs py-[2px] uppercase tracking-wider">
              Custom Duration
            </div>
            <div className="flex items-center gap-xs px-2xs py-[2px]">
              <div className="flex items-center bg-background border border-border rounded px-xs py-[2px] w-[65px]">
                <Input
                  type="number"
                  min="0"
                  max="599"
                  value={customMin}
                  onChange={(e) => setCustomMin(e.target.value)}
                  className="h-auto w-full bg-transparent text-[10px] text-text-primary text-center border-0 p-0 shadow-none focus-visible:ring-0"
                  placeholder="Min"
                  aria-label="Custom timer minutes"
                />
                <span className="text-[9px] text-text-muted ml-[2px]">m</span>
              </div>
              <div className="flex items-center bg-background border border-border rounded px-xs py-[2px] w-[65px]">
                <Input
                  type="number"
                  min="0"
                  max="59"
                  value={customSec}
                  onChange={(e) => setCustomSec(e.target.value)}
                  className="h-auto w-full bg-transparent text-[10px] text-text-primary text-center border-0 p-0 shadow-none focus-visible:ring-0"
                  placeholder="Sec"
                  aria-label="Custom timer seconds"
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
                    onStartTimer(totalSeconds)
                    setIsTimerDropdownOpen(false)
                  } else {
                    onNotify('Please enter a duration greater than 0', 'danger')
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
                    onAddTimerPreset(totalSeconds)
                    onNotify('Preset saved!', 'success')
                  } else {
                    onNotify('Please enter a duration greater than 0', 'danger')
                  }
                }}
                className="flex-1 text-[9px] h-5 py-0"
              >
                Save
              </Button>
            </div>

            <div className="h-[1px] bg-border-subtle my-[2px]" />
            <div className="flex flex-wrap gap-2xs">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onStopTimer()
                  setIsTimerDropdownOpen(false)
                }}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                Pause
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onResumeTimer()
                  setIsTimerDropdownOpen(false)
                }}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                Resume
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onAddTimerSeconds(30)}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                +30s
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onSubtractTimerSeconds(30)}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                −30s
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onResetTimer()
                  setIsTimerDropdownOpen(false)
                }}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                Reset
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClearTimer()
                  setIsTimerDropdownOpen(false)
                }}
                className="flex-1 text-[10px] h-6 min-w-[40%]"
              >
                Clear
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  const contextualMiddle =
    toolbarCategory === 'slides'
      ? slideControls
      : toolbarCategory === 'style'
        ? styleControls
        : toolbarCategory === 'ai'
          ? aiControls
          : viewControls

  return (
    <>
      {serviceFallbackNotice ? (
        <div
          role="status"
          data-testid="service-fallback-notice"
          className="px-md py-xs bg-action-warning/10 border-b border-action-warning/20 text-[11px] text-action-warning flex flex-wrap items-center justify-between gap-sm"
        >
          <span className="min-w-0 truncate font-semibold">{serviceFallbackNotice}</span>
          <div className="flex items-center gap-xs shrink-0">
            {serviceRunStatus === 'INTERRUPTED' ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-6 px-sm rounded-pill text-[11px] font-semibold border-action-warning/40 bg-action-warning/15 text-action-warning hover:bg-action-warning/25"
                  onClick={() => onEndService?.()}
                  data-testid="banner-end-service"
                >
                  End Service
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-6 px-sm rounded-pill text-[11px] font-semibold border-border-subtle bg-background/80 text-text-secondary hover:text-text-primary"
                  onClick={() => onDiscardService?.()}
                  data-testid="banner-discard-service"
                >
                  Discard
                </Button>
                {serviceReviewAvailable ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-6 px-sm rounded-pill text-[11px] font-semibold border-border-subtle bg-background/80 text-text-secondary hover:text-text-primary"
                    onClick={() => onOpenServiceReview?.()}
                    data-testid="banner-open-service-review"
                  >
                    Review
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-xs text-[11px] text-action-warning hover:underline hover:bg-action-warning/10"
              onClick={() => onDismissServiceFallbackNotice?.()}
              aria-label="Dismiss service fallback notice"
            >
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}
      {entitlementRunDeferredNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="entitlement-run-deferred-notice"
          className="px-md py-xs bg-background-elevated border-b border-border-subtle text-[11px] text-text-secondary flex items-center justify-between gap-md"
        >
          <span className="min-w-0 truncate">{entitlementRunDeferredNotice}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto p-0 text-text-muted hover:underline hover:bg-transparent"
            onClick={() => onDismissEntitlementRunDeferredNotice?.()}
            aria-label="Dismiss entitlement change notice"
          >
            Dismiss
          </Button>
        </div>
      ) : null}
      {recordingActive ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="recording-active-banner"
          className="px-md py-xs bg-status-recording/15 border-b border-status-recording/40 text-[11px] text-status-recording flex items-center justify-between gap-md"
        >
          <span className="min-w-0 truncate font-bold tracking-wide uppercase flex items-center gap-2xs">
            <span className="h-2 w-2 rounded-full bg-status-recording animate-pulse" aria-hidden />
            Recording in progress — local archive
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto p-0 text-status-recording hover:underline hover:bg-transparent font-bold"
            onClick={() => onStopRecording?.()}
            aria-label="Stop recording"
            data-testid="recording-banner-stop"
          >
            Stop
          </Button>
        </div>
      ) : null}

      {/* Secondary toolbar: category selector (TitleBar above is File/Edit/View) */}
      <div
        data-testid="workspace-toolbar-secondary"
        className="relative z-50 h-8 border-b border-border-subtle bg-background-secondary/30 px-md flex items-center gap-xs select-none shrink-0 min-w-0"
      >
        <span className="text-[9px] font-bold uppercase tracking-wider text-text-muted shrink-0 mr-2xs">
          Tools
        </span>
        <div
          className="flex items-center bg-contextual-tabs border p-3xs rounded-pill gap-4xs shrink-0 select-none overflow-x-auto"
          role="tablist"
          aria-label="Toolbar categories"
        >
          {TOOLBAR_CATEGORIES.map((category) => (
            <Button
              key={category.id}
              type="button"
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={toolbarCategory === category.id}
              data-testid={`toolbar-category-${category.id}`}
              onClick={() => setToolbarCategory(category.id)}
              className={categoryButtonClass(category.id)}
            >
              {iconOnly
                ? category.id === 'slides'
                  ? 'Slides'
                  : category.id === 'style'
                    ? 'Style'
                    : category.id === 'ai'
                      ? 'AI'
                      : 'View'
                : category.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Primary toolbar: save + search | contextual | service + settings + theme */}
      <header
        ref={headerRef}
        data-testid="workspace-header"
        className="relative z-50 h-12 border-b border-border-subtle bg-background-secondary/50 px-md flex items-center justify-between gap-xs select-none shrink-0 min-w-0 backdrop-blur-md"
      >
        <div className="flex items-center gap-md min-w-0">
          {hasActiveProject ? (
            <span
              className={`inline-flex items-center gap-2xs px-sm py-[2px] rounded-pill text-[9px] font-bold border select-none shrink-0 transition-all duration-normal ${
                autosaveStatus === 'saving'
                  ? 'bg-action-primary/10 text-action-primary border-action-primary/20'
                  : hasUnsavedChanges || autosaveStatus === 'error'
                    ? 'bg-save-warning/10 text-save-warning border-save-warning/20'
                    : 'bg-save-success/10 text-save-success border-save-success/20'
              }`}
              title={saveStatus}
              aria-label={saveStatus}
              data-testid="workspace-save-indicator"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  autosaveStatus === 'saving'
                    ? 'bg-action-primary animate-pulse'
                    : hasUnsavedChanges || autosaveStatus === 'error'
                      ? 'bg-save-warning animate-pulse'
                      : 'bg-save-success'
                }`}
              />
              {!iconOnly ? saveStatus : null}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2xs px-sm py-[2px] rounded-pill text-[9px] font-bold border border-border-subtle bg-background-secondary text-text-muted select-none shrink-0">
              {iconOnly ? '—' : 'No Plan Loaded'}
            </span>
          )}

          <GlobalSearchBar
            inputRef={searchInputRef}
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            onFocusChange={onSearchFocusChange}
            onSearch={onSearch}
            onSelectResult={onSelectResult}
            onResultAction={onResultAction}
            collapsed={searchCollapsed}
          />
        </div>

        <div className="flex items-center justify-center flex-1 min-w-0 px-xs">
          {contextualMiddle}
        </div>

        <div className="flex items-center gap-xs shrink-0 min-w-0">
          {/* Live-critical service controls stay on the primary bar */}
          {!overflowMenu && (
            <div className="flex items-center gap-2xs shrink-0">
              <div
                data-testid="service-lifecycle-group"
                className="inline-flex items-center rounded-pill border border-border-subtle bg-background-elevated/80 p-[2px] gap-[2px]"
              >
                {serviceRunStatus === 'ACTIVE' ? (
                  <>
                    <span
                      className="text-[10px] font-bold tabular-nums text-action-success px-xs"
                      aria-live="polite"
                      data-testid="service-elapsed"
                    >
                      {serviceElapsedLabel}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onEndService?.()}
                      aria-label="End Service"
                      title="End Service"
                      aria-pressed={true}
                      data-testid="end-service"
                      className="text-[11px] font-semibold h-6 px-sm rounded-pill text-action-danger hover:text-action-danger hover:bg-action-danger/10"
                    >
                      End Service
                    </Button>
                  </>
                ) : serviceRunStatus === 'INTERRUPTED' ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onEndService?.()}
                      aria-label="End Interrupted Service"
                      title="End Interrupted Service"
                      data-testid="end-service"
                      className="text-[11px] font-semibold h-6 px-sm rounded-pill border-action-warning/40 bg-action-warning/15 text-action-warning hover:bg-action-warning/25"
                    >
                      End Service
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onDiscardService?.()}
                      aria-label="Discard Interrupted Service"
                      title="Discard Interrupted Service"
                      data-testid="discard-service"
                      className="text-[11px] font-semibold h-6 px-sm rounded-pill border-border-subtle bg-background-elevated text-text-secondary hover:text-text-primary"
                    >
                      Discard
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onStartService?.()}
                    aria-label="Start Service"
                    title="Start Service"
                    aria-pressed={false}
                    data-testid="start-service"
                    className="text-[11px] font-semibold h-6 px-sm rounded-pill text-text-primary hover:bg-background-secondary"
                  >
                    Start Service
                  </Button>
                )}
                {(onOpenProductionPreflight || serviceReviewAvailable || onOpenArchive) && (
                  <Dropdown
                    align="right"
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Service tools"
                        title="Service tools (Preflight, Review, Archive)"
                        data-testid="service-menu-trigger"
                        className="text-[10px] font-semibold h-6 px-xs rounded-pill text-text-secondary hover:text-text-primary gap-[2px]"
                      >
                        <span>Service</span>
                        <CaretDown size={10} />
                      </Button>
                    }
                    items={[
                      ...(onOpenProductionPreflight
                        ? [
                            {
                              id: 'production-preflight',
                              label: 'Production Preflight…',
                              onClick: () => onOpenProductionPreflight()
                            }
                          ]
                        : []),
                      ...(serviceReviewAvailable && onOpenServiceReview
                        ? [
                            {
                              id: 'open-service-review',
                              label: 'Open Service Review',
                              onClick: () => onOpenServiceReview()
                            }
                          ]
                        : []),
                      ...(onOpenArchive
                        ? [
                            {
                              id: 'open-archive',
                              label: 'Open Archive',
                              onClick: () => onOpenArchive()
                            }
                          ]
                        : [])
                    ]}
                  />
                )}
              </div>
              {recordingActive ? (
                <span
                  className="inline-flex items-center gap-2xs text-[10px] font-bold text-status-recording"
                  aria-live="polite"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-status-recording animate-pulse"
                    aria-hidden
                  />
                  REC
                </span>
              ) : null}
            </div>
          )}

          {overflowMenu && serviceRunStatus === 'ACTIVE' && (
            <span
              className="text-[10px] font-bold tabular-nums text-action-success shrink-0"
              aria-live="polite"
              data-testid="service-elapsed"
            >
              {serviceElapsedLabel}
            </span>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            className="text-[11px] font-semibold h-7"
          >
            <Gear size={13} weight="bold" />
            {!iconOnly && <span>Settings</span>}
          </Button>

          <div className="h-4 w-[1px] bg-border-subtle mx-xs" />
          <SegmentedControl
            aria-label="Theme"
            items={THEME_ITEMS}
            value={theme}
            onChange={(value) => onThemeChange(value as 'dark' | 'light' | 'system')}
            className="bg-background border border-border-subtle p-3xs rounded-pill gap-4xs max-w-[150px] shrink-0 capitalize"
          />

          {overflowMenu ? (
            <Dropdown
              align="right"
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="More header actions"
                  title="More header actions"
                  className="h-7 w-7 p-0 flex items-center justify-center rounded-md text-text-secondary hover:text-text-primary hover:bg-background-secondary"
                >
                  <DotsThree size={16} weight="bold" aria-hidden />
                </Button>
              }
              items={overflowItems.filter(
                (item) =>
                  !item.id.startsWith('theme-') &&
                  !item.id.startsWith('tr-') &&
                  item.id !== 'new-song' &&
                  item.id !== 'import-song' &&
                  item.id !== 'scripture-style' &&
                  item.id !== 'start-recording' &&
                  item.id !== 'stop-recording'
              )}
            />
          ) : null}
        </div>
      </header>
    </>
  )
}
