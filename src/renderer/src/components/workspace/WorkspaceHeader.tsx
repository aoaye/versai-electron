import React, { useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  DotsThree,
  Gear,
  Monitor,
  Moon,
  Plus,
  Sliders,
  Sun,
  TextT,
  UploadSimple
} from '@phosphor-icons/react'
import type { AutosaveStatus } from '../../../../shared/types'
import type { GlobalSearchResult } from '../../search/globalSearch'
import type { SearchResultAction } from '../../search/insertServiceItem'
import type { WorkspacePanelId } from '../../../../shared/workspacePanels'
import {
  Banner,
  Button,
  Dropdown,
  SegmentedControl,
  SplitButton,
  ToolbarGroup,
  ToolbarGroupDivider
} from '../ui'
import { CountdownTimerPopover } from './CountdownTimerPopover'
import { GlobalSearchBar } from './GlobalSearchBar'
import { WorkspacePanelsMenu } from './WorkspacePanelsMenu'
import { WorkspaceLayoutsMenu } from './WorkspaceLayoutsMenu'
import { headerDensityFromWidth } from './headerDensity'
import type {
  BuiltinWorkflowPresetId,
  WorkspaceUserPreset
} from '../../../../shared/workspaceLayoutPresets'
import { useElementWidth } from '../../hooks/useElementWidth'

const TRANSITION_ITEMS = [
  { id: 'cut', label: 'Cut' },
  { id: 'fade', label: 'Fade' },
  { id: 'dissolve', label: 'Dissolve' }
]

const THEME_ITEMS = [
  { id: 'dark', label: 'Dark', icon: <Moon size={12} weight="bold" />, title: 'Dark theme' },
  { id: 'light', label: 'Light', icon: <Sun size={12} weight="bold" />, title: 'Light theme' },
  {
    id: 'system',
    label: 'System',
    icon: <Monitor size={12} weight="bold" />,
    title: 'System theme'
  }
]

export type WorkspaceToolbarCategory = 'slides' | 'style' | 'view'

const TOOLBAR_CATEGORIES: { id: WorkspaceToolbarCategory; label: string }[] = [
  { id: 'slides', label: 'Slides' },
  { id: 'style', label: 'Style' },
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
  countdownDurationSec?: number
  countdownState?: 'idle' | 'running' | 'paused' | 'expired'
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
  countdownDurationSec,
  countdownState,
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
  const prefersReducedMotion = useReducedMotion()

  const saveStatus =
    autosaveStatus === 'saving'
      ? 'Saving'
      : hasUnsavedChanges || autosaveStatus === 'error'
        ? 'Unsaved Changes'
        : 'Saved'

  const serviceMenuItems = [
    ...(recordingActive && onStopRecording
      ? [
          {
            id: 'stop-recording',
            label: 'Stop Recording',
            variant: 'danger' as const,
            onClick: () => onStopRecording()
          }
        ]
      : !recordingActive && onOpenRecordingPreflight
        ? [
            {
              id: 'start-recording',
              label: 'Record Audio',
              onClick: () => onOpenRecordingPreflight()
            }
          ]
        : []),
    ...(onOpenProductionPreflight
      ? [
          {
            id: 'production-preflight',
            label: 'Production Preflight',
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
  ]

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
              id: 'start-service',
              label: 'Start Service',
              onClick: () => onStartService?.()
            }
          ]),
    ...serviceMenuItems,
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

  const slideControls = (
    <ToolbarGroup data-testid="toolbar-context-slides" className="gap-xs px-xs">
      {!iconOnly && (
        <span className="text-2xs font-bold text-text-muted uppercase tracking-wider shrink-0">
          Transition
        </span>
      )}
      <SegmentedControl
        aria-label="Transition"
        size="xs"
        items={TRANSITION_ITEMS}
        value={defaultTransition}
        onChange={(value) => onTransitionChange(value as 'cut' | 'fade' | 'dissolve')}
        className="border-0 bg-transparent p-0"
      />
      <ToolbarGroupDivider />
      {!iconOnly && (
        <span className="text-2xs font-bold text-text-muted uppercase tracking-wider shrink-0">
          Duration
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
        className="w-16 accent-action-primary cursor-pointer animate-fade-in"
        title="Transition duration"
        aria-label="Transition duration"
      />
      <span className="text-2xs font-semibold text-text-secondary w-9 shrink-0 tabular-nums">
        {defaultTransitionDuration}ms
      </span>
    </ToolbarGroup>
  )

  const styleControls = (
    <div className="flex items-center min-w-0" data-testid="toolbar-context-style">
      {activeLibraryTab === 'songs' ? (
        <ToolbarGroup divided>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onNewSong}
            title="New Song"
            aria-label="New Song"
            className={`rounded-pill ${
              isNewSong && !isImportingSong
                ? 'bg-action-primary text-white hover:bg-action-primary hover:text-white'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Plus size={11} weight="bold" />
            {!iconOnly && 'New Song'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onImportSong}
            title="Import Song"
            aria-label="Import Song"
            className={`rounded-pill ${
              isImportingSong
                ? 'bg-action-primary text-white hover:bg-action-primary hover:text-white'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <UploadSimple size={11} weight="bold" />
            {!iconOnly && 'Import Song'}
          </Button>
        </ToolbarGroup>
      ) : (
        <ToolbarGroup>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenScriptureStyle}
            title="Style Settings"
            aria-label="Style Settings"
            className="rounded-pill text-text-secondary hover:text-text-primary"
          >
            <Sliders size={11} weight="bold" />
            {!iconOnly && 'Style Settings'}
          </Button>
        </ToolbarGroup>
      )}
    </div>
  )

  const viewControls = (
    <ToolbarGroup divided data-testid="toolbar-context-view">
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
        size="xs"
        onClick={onToggleOutput}
        disabled={!layoutViewControlsEnabled}
        title={
          layoutViewControlsEnabled
            ? 'Toggle Output Preview panel visibility'
            : 'Output panel toggle remaps in VRS-194'
        }
        aria-label="Toggle Output Preview panel visibility"
        className={`rounded-pill font-semibold flex items-center gap-xs ${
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
        size="xs"
        onClick={onToggleEditorFocus}
        disabled={!layoutViewControlsEnabled}
        title={
          layoutViewControlsEnabled
            ? 'Toggle Editor Focus (maximize Editor / Viewer)'
            : 'Editor focus remaps in VRS-194'
        }
        aria-label="Toggle Editor Focus"
        className={`rounded-pill font-semibold flex items-center gap-xs ${
          isEditorFocused
            ? 'text-action-accent hover:text-action-accent-hover bg-background-secondary'
            : 'text-text-secondary hover:text-text-primary'
        }`}
      >
        <TextT size={13} weight="bold" />
        {!iconOnly && <span>Editor Focus</span>}
      </Button>

      <CountdownTimerPopover
        isTimerActive={isTimerActive}
        countdownTimeLeft={countdownTimeLeft}
        countdownDurationSec={countdownDurationSec}
        countdownState={countdownState}
        timerPresets={timerPresets}
        collapsed={timerCollapsed}
        onStartTimer={onStartTimer}
        onStopTimer={onStopTimer}
        onResumeTimer={onResumeTimer}
        onAddTimerSeconds={onAddTimerSeconds}
        onSubtractTimerSeconds={onSubtractTimerSeconds}
        onResetTimer={onResetTimer}
        onClearTimer={onClearTimer}
        onRemoveTimerPreset={onRemoveTimerPreset}
        onAddTimerPreset={onAddTimerPreset}
        onNotify={onNotify}
      />
    </ToolbarGroup>
  )

  const contextualMiddle =
    toolbarCategory === 'style'
      ? styleControls
      : toolbarCategory === 'view'
        ? viewControls
        : slideControls

  return (
    <>
      {serviceFallbackNotice ? (
        <Banner
          variant="warning"
          data-testid="service-fallback-notice"
          onDismiss={onDismissServiceFallbackNotice}
          dismissLabel="Dismiss service fallback notice"
          action={
            serviceRunStatus === 'INTERRUPTED' ? (
              <>
                <Button
                  type="button"
                  variant="warning"
                  size="xs"
                  onClick={() => onEndService?.()}
                  data-testid="banner-end-service"
                >
                  End Service
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => onDiscardService?.()}
                  data-testid="banner-discard-service"
                >
                  Discard
                </Button>
                {serviceReviewAvailable ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => onOpenServiceReview?.()}
                    data-testid="banner-open-service-review"
                  >
                    Review
                  </Button>
                ) : null}
              </>
            ) : undefined
          }
        >
          {serviceFallbackNotice}
        </Banner>
      ) : null}
      {entitlementRunDeferredNotice ? (
        <Banner
          variant="info"
          aria-live="polite"
          data-testid="entitlement-run-deferred-notice"
          onDismiss={onDismissEntitlementRunDeferredNotice}
          dismissLabel="Dismiss entitlement change notice"
        >
          {entitlementRunDeferredNotice}
        </Banner>
      ) : null}

      {/* Primary toolbar: save + search | inline mode + contextual | service + settings + theme */}
      <header
        ref={headerRef}
        data-testid="workspace-header"
        className="relative z-50 h-11 border-b border-border-subtle bg-background-secondary/50 px-md flex items-center justify-between gap-xs select-none shrink-0 min-w-0 backdrop-blur-md"
      >
        <div className="flex items-center gap-sm min-w-0">
          {hasActiveProject ? (
            <span
              className={`inline-flex items-center justify-center border select-none shrink-0 transition-all duration-normal ${
                iconOnly
                  ? 'h-5 w-5 p-0 rounded-full'
                  : 'gap-2xs px-xs py-[2px] rounded-pill text-2xs font-bold'
              } ${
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
            <span className="inline-flex items-center gap-2xs px-xs py-[2px] rounded-pill text-2xs font-bold border border-border-subtle bg-background-secondary text-text-muted select-none shrink-0">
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

        <div className="flex items-center justify-center flex-1 min-w-0 px-xs gap-xs overflow-visible">
          <motion.div
            layout={prefersReducedMotion ? false : 'position'}
            transition={
              prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0, 0, 1] }
            }
            className="inline-flex items-center gap-xs shrink-0"
          >
            <SegmentedControl
              aria-label="Toolbar categories"
              size="xs"
              value={toolbarCategory}
              onChange={(value) => setToolbarCategory(value as WorkspaceToolbarCategory)}
              items={TOOLBAR_CATEGORIES.map((category) => ({
                id: category.id,
                label: category.label,
                'data-testid': `toolbar-category-${category.id}`
              }))}
              className="shrink-0"
            />
            <ToolbarGroupDivider />
          </motion.div>
          <motion.div
            layout={prefersReducedMotion ? false : 'position'}
            transition={
              prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0, 0, 1] }
            }
            className="inline-flex items-center overflow-visible"
          >
            <motion.div
              key={toolbarCategory}
              initial={prefersReducedMotion ? false : { opacity: 0, x: 6, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              transition={
                prefersReducedMotion ? { duration: 0 } : { duration: 0.16, ease: [0.2, 0, 0, 1] }
              }
              className="inline-flex items-center overflow-visible"
            >
              {contextualMiddle}
            </motion.div>
          </motion.div>
        </div>

        <div className="flex items-center gap-xs shrink-0 min-w-0">
          {/* Live-critical service controls stay on the primary bar */}
          {!overflowMenu && (
            <div
              className="flex items-center gap-2xs shrink-0"
              data-testid="service-lifecycle-group"
            >
              {serviceRunStatus === 'ACTIVE' ? (
                <>
                  <div className="inline-flex items-center gap-xs rounded-pill border border-border-subtle bg-background-elevated/80 px-xs h-6">
                    <span
                      className="text-2xs font-bold tabular-nums text-action-success"
                      aria-live="polite"
                      data-testid="service-elapsed"
                    >
                      {serviceElapsedLabel}
                    </span>
                    {recordingActive ? (
                      <span
                        className="inline-flex items-center gap-2xs text-2xs font-bold text-status-recording"
                        aria-live="polite"
                        data-testid="service-recording-indicator"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-status-recording animate-pulse"
                          aria-hidden
                        />
                        REC
                      </span>
                    ) : null}
                  </div>
                  <SplitButton
                    label="End Service"
                    variant="danger"
                    size="xs"
                    onClick={() => onEndService?.()}
                    data-testid="end-service"
                    menuTestId="service-menu-trigger"
                    menuAriaLabel="Service tools"
                    items={serviceMenuItems}
                  />
                </>
              ) : serviceRunStatus === 'INTERRUPTED' ? (
                <>
                  <SplitButton
                    label="End Service"
                    variant="warning"
                    size="xs"
                    onClick={() => onEndService?.()}
                    data-testid="end-service"
                    menuTestId="service-menu-trigger"
                    menuAriaLabel="Service tools"
                    items={serviceMenuItems}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => onDiscardService?.()}
                    aria-label="Discard Interrupted Service"
                    title="Discard Interrupted Service"
                    data-testid="discard-service"
                    className="rounded-pill"
                  >
                    Discard
                  </Button>
                </>
              ) : (
                <SplitButton
                  label="Start Service"
                  variant="secondary"
                  size="xs"
                  onClick={() => onStartService?.()}
                  data-testid="start-service"
                  menuTestId="service-menu-trigger"
                  menuAriaLabel="Service tools"
                  items={serviceMenuItems}
                />
              )}
            </div>
          )}

          {overflowMenu && (serviceRunStatus === 'ACTIVE' || recordingActive) && (
            <div className="inline-flex items-center gap-xs shrink-0">
              {serviceRunStatus === 'ACTIVE' ? (
                <span
                  className="text-2xs font-bold tabular-nums text-action-success"
                  aria-live="polite"
                  data-testid="service-elapsed"
                >
                  {serviceElapsedLabel}
                </span>
              ) : null}
              {recordingActive ? (
                <span
                  className="inline-flex items-center gap-2xs text-2xs font-bold text-status-recording"
                  aria-live="polite"
                  data-testid="service-recording-indicator"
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

          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            className="text-xs font-semibold h-7"
          >
            <Gear size={13} weight="bold" />
            {!iconOnly && <span>Settings</span>}
          </Button>

          <div className="h-4 w-[1px] bg-border-subtle mx-xs" />
          <SegmentedControl
            aria-label="Theme"
            size="xs"
            iconOnly
            items={THEME_ITEMS}
            value={theme}
            onChange={(value) => onThemeChange(value as 'dark' | 'light' | 'system')}
            className="shrink-0"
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
                  item.id !== 'scripture-style'
              )}
            />
          ) : null}
        </div>
      </header>
    </>
  )
}
