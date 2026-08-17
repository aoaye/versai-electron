import React, { useRef, useState } from 'react'
import {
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
import { Button, Dropdown } from '../ui'
import { GlobalSearchBar } from './GlobalSearchBar'
import { headerDensityFromWidth } from './headerDensity'
import { useElementWidth } from '../../hooks/useElementWidth'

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
  isTimerActive: boolean
  countdownTimeLeft: number
  timerPresets: number[]
  onStartTimer: (seconds: number) => void
  onStopTimer: () => void
  onResetTimer: () => void
  onRemoveTimerPreset: (seconds: number) => void
  onAddTimerPreset: (seconds: number) => void
  onNotify: (message: string, type?: 'success' | 'warning' | 'info' | 'danger') => void
  onOpenSettings: () => void
  theme: 'dark' | 'light' | 'system'
  onThemeChange: (theme: 'dark' | 'light' | 'system') => void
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
  isTimerActive,
  countdownTimeLeft,
  timerPresets,
  onStartTimer,
  onStopTimer,
  onResetTimer,
  onRemoveTimerPreset,
  onAddTimerPreset,
  onNotify,
  onOpenSettings,
  theme,
  onThemeChange
}) => {
  const headerRef = useRef<HTMLElement>(null)
  const headerWidth = useElementWidth(headerRef)
  const density = headerDensityFromWidth(headerWidth)
  const { iconOnly, timerCollapsed, searchCollapsed, overflowMenu } = density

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

  return (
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
            {iconOnly ? saveStatus.charAt(0) : saveStatus}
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

      <div className="flex items-center justify-center flex-1 min-w-0">
        {!overflowMenu && activeLibraryTab === 'songs' && (
          <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill gap-4xs shrink-0 select-none">
            <button
              type="button"
              onClick={onNewSong}
              title="New Song"
              aria-label="New Song"
              className={`px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs ${
                isNewSong && !isImportingSong
                  ? 'bg-action-accent text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary'
              }`}
            >
              <Plus size={10} weight="bold" />
              {!iconOnly && 'New Song'}
            </button>
            <button
              type="button"
              onClick={onImportSong}
              title="Import Song"
              aria-label="Import Song"
              className={`px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs ${
                isImportingSong
                  ? 'bg-action-accent text-white shadow-xs'
                  : 'text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary'
              }`}
            >
              <UploadSimple size={10} weight="bold" />
              {!iconOnly && 'Import Song'}
            </button>
          </div>
        )}
        {!overflowMenu && activeLibraryTab === 'scriptures' && (
          <div className="flex items-center bg-contextual-tabs border p-3xs rounded-pill gap-4xs shrink-0 select-none">
            <button
              type="button"
              onClick={onOpenScriptureStyle}
              title="Style Settings"
              aria-label="Style Settings"
              className="px-sm py-[3px] text-[10px] font-bold rounded-pill transition-all cursor-pointer border-0 flex items-center gap-2xs text-text-secondary bg-transparent hover:bg-action-accent/15 hover:text-text-primary"
            >
              <Sliders size={10} weight="bold" />
              {!iconOnly && 'Style Settings'}
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-xs shrink-0 min-w-0">
        {!overflowMenu && (
          <>
            <div className="flex items-center gap-xs">
              {!iconOnly && (
                <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                  Transition:
                </span>
              )}
              <div className="bg-background border border-border-subtle p-3xs rounded-pill flex gap-4xs shrink-0">
                {(['cut', 'fade', 'dissolve'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    title={t}
                    aria-label={`Transition ${t}`}
                    onClick={() => onTransitionChange(t)}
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

            <div className="h-4 w-[1px] bg-border-subtle mx-xs" />
          </>
        )}

        <div className="flex items-center gap-xs">
          {!iconOnly && !overflowMenu && (
            <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
              Duration:
            </span>
          )}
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
          <span className="text-[10px] font-semibold text-text-secondary w-10">
            {defaultTransitionDuration}ms
          </span>
        </div>

        {!overflowMenu && <div className="h-4 w-[1px] bg-border-subtle mx-xs" />}

        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleOutput}
          title="Toggle Output Display Panel"
          aria-label="Toggle Output Display Panel"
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
          title="Toggle Full-Screen Editor View"
          aria-label="Toggle Full-Screen Editor View"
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
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveTimerPreset(seconds)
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
              <div className="flex gap-2xs">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onStopTimer()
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
                    onResetTimer()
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
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Settings"
          className="text-[11px] font-semibold h-7"
        >
          <Gear size={13} weight="bold" />
          {!iconOnly && <span>Settings</span>}
        </Button>

        {overflowMenu ? (
          <Dropdown
            align="right"
            trigger={
              <button
                type="button"
                title="More header actions"
                aria-label="More header actions"
                className="h-7 w-7 flex items-center justify-center rounded-md text-text-secondary hover:text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <DotsThree size={16} weight="bold" />
              </button>
            }
            items={overflowItems}
          />
        ) : (
          <>
            <div className="h-4 w-[1px] bg-border-subtle mx-xs" />
            <div className="bg-background border border-border-subtle p-3xs rounded-pill flex gap-4xs max-w-[150px] shrink-0">
              {(['dark', 'light', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onThemeChange(t)}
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
          </>
        )}
      </div>
    </header>
  )
}
