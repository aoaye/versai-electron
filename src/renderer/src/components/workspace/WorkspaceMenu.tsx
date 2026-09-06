import React, { useMemo } from 'react'
import { Monitor, TextT } from '@phosphor-icons/react'
import {
  BUILTIN_WORKFLOW_PRESETS,
  type BuiltinWorkflowPresetId,
  type WorkspaceUserPreset
} from '../../../../shared/workspaceLayoutPresets'
import type { WorkspacePanelId } from '../../../../shared/workspacePanels'
import { Button, Dropdown, type DropdownItem } from '../ui'
import {
  listWorkspaceMenuEntries,
  workspaceActivePanelActions,
  type WorkspaceGroupLocation
} from '../../workspace/workspacePanelActions'
import { DEFAULT_SHORTCUTS, mergeWithDefaults } from '../../../../shared/keyboardShortcuts'
import type { KeyboardShortcuts } from '../../../../shared/types'

export interface WorkspaceMenuProps {
  presentIds: readonly WorkspacePanelId[]
  activePanelId?: WorkspacePanelId | null
  /** Where the active panel's group lives; gates maximize (VRS-327). */
  activePanelLocation?: WorkspaceGroupLocation | null
  activeWorkflowPresetId?: string | null
  editorFocusActive?: boolean
  userPresets?: readonly WorkspaceUserPreset[]
  outputPreviewVisible?: boolean
  onSelectPanel: (id: WorkspacePanelId) => void
  onMaximizeActive?: () => void
  onFloatActive?: () => void
  onHideActive?: () => void
  onResetLayout?: () => void
  onApplyBuiltinWorkflowPreset?: (id: BuiltinWorkflowPresetId) => void
  onToggleEditorFocus?: () => void
  onApplyUserWorkflowPreset?: (id: string) => void
  onSaveWorkflowPreset?: () => void
  onToggleOutputPreview?: () => void
  menuTriggerClassName?: string
  shortcuts?: KeyboardShortcuts
}

/**
 * Unified Workspace menu for the TitleBar (VRS-196): panels, layouts, and view toggles.
 */
export function WorkspaceMenu({
  presentIds,
  activePanelId = null,
  activePanelLocation = null,
  activeWorkflowPresetId = null,
  editorFocusActive = false,
  userPresets = [],
  outputPreviewVisible = true,
  onSelectPanel,
  onMaximizeActive,
  onFloatActive,
  onHideActive,
  onResetLayout,
  onApplyBuiltinWorkflowPreset,
  onToggleEditorFocus,
  onApplyUserWorkflowPreset,
  onSaveWorkflowPreset,
  onToggleOutputPreview,
  menuTriggerClassName,
  shortcuts
}: WorkspaceMenuProps): React.JSX.Element {
  const activeShortcuts = useMemo(() => mergeWithDefaults(shortcuts), [shortcuts])
  const present = useMemo(() => new Set(presentIds), [presentIds])
  const activeActions = useMemo(
    () => workspaceActivePanelActions(activePanelId, activePanelLocation),
    [activePanelId, activePanelLocation]
  )

  const items: DropdownItem[] = useMemo(() => {
    const out: DropdownItem[] = []

    for (const entry of listWorkspaceMenuEntries(present)) {
      const shortcutKey = focusShortcutForPanel(entry.id)
      out.push({
        id: `focus-${entry.id}`,
        label: entry.present ? entry.title : `${entry.title} (hidden)`,
        shortcut: shortcutKey ? activeShortcuts[shortcutKey] : undefined,
        onClick: () => onSelectPanel(entry.id)
      })
    }

    if (onMaximizeActive) {
      out.push({
        id: 'maximize-active',
        label: activeActions.title ? `Maximize ${activeActions.title}` : 'Maximize active panel',
        shortcut: activeShortcuts.maximizeActivePanel,
        onClick: onMaximizeActive,
        disabled: !activeActions.canMaximize,
        separatorBefore: true
      })
    }
    if (onFloatActive) {
      out.push({
        id: 'float-active',
        label: activeActions.title ? `Float ${activeActions.title}` : 'Float active panel',
        onClick: onFloatActive,
        disabled: !activeActions.canFloat
      })
    }
    if (onHideActive) {
      out.push({
        id: 'hide-active',
        label: activeActions.canHide
          ? `Hide ${activeActions.title ?? 'panel'}`
          : 'Hide active panel',
        onClick: onHideActive,
        disabled: !activeActions.canHide
      })
    }

    if (onToggleOutputPreview) {
      out.push({
        id: 'toggle-output-preview',
        label: outputPreviewVisible ? 'Hide Output Preview' : 'Show Output Preview',
        icon: <Monitor size={12} />,
        shortcut: activeShortcuts.toggleOutputPreview,
        onClick: onToggleOutputPreview,
        separatorBefore: true
      })
    }
    if (onToggleEditorFocus) {
      out.push({
        id: 'toggle-editor-focus',
        label: editorFocusActive ? 'Exit Editor Focus' : 'Editor Focus',
        icon: <TextT size={12} />,
        shortcut: activeShortcuts.toggleEditorFocus,
        active: editorFocusActive,
        onClick: onToggleEditorFocus
      })
    }

    if (onApplyBuiltinWorkflowPreset) {
      let layoutSeparator = true
      for (const preset of BUILTIN_WORKFLOW_PRESETS) {
        out.push({
          id: `layout-${preset.id}`,
          label: preset.title,
          description: preset.description,
          active: activeWorkflowPresetId === preset.id && !editorFocusActive,
          onClick: () => onApplyBuiltinWorkflowPreset(preset.id),
          separatorBefore: layoutSeparator
        })
        layoutSeparator = false
      }
    }

    if (onApplyUserWorkflowPreset) {
      for (const preset of userPresets) {
        out.push({
          id: `user-layout-${preset.id}`,
          label: preset.name,
          description: 'Custom saved layout',
          active: activeWorkflowPresetId === preset.id && !editorFocusActive,
          onClick: () => onApplyUserWorkflowPreset(preset.id)
        })
      }
    }
    if (onSaveWorkflowPreset) {
      out.push({
        id: 'save-layout',
        label: 'Save Current Layout as Preset…',
        onClick: onSaveWorkflowPreset,
        separatorBefore: userPresets.length === 0 && Boolean(onApplyBuiltinWorkflowPreset)
      })
    }

    if (onResetLayout) {
      out.push({
        id: 'reset-layout',
        label: 'Reset Workspace Layout…',
        onClick: onResetLayout,
        separatorBefore: true
      })
    }

    return out
  }, [
    present,
    activeActions,
    onSelectPanel,
    onMaximizeActive,
    onFloatActive,
    onHideActive,
    onToggleOutputPreview,
    outputPreviewVisible,
    onToggleEditorFocus,
    editorFocusActive,
    onApplyBuiltinWorkflowPreset,
    activeWorkflowPresetId,
    onApplyUserWorkflowPreset,
    userPresets,
    onSaveWorkflowPreset,
    onResetLayout,
    activeShortcuts
  ])

  return (
    <Dropdown
      align="left"
      contentClassName="w-72 bg-background-elevated border-border-subtle z-[110]"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={menuTriggerClassName}
          data-testid="workspace-menu"
        >
          Workspace
        </Button>
      }
      items={items}
    />
  )
}

type FocusShortcutKey = keyof Pick<
  typeof DEFAULT_SHORTCUTS,
  | 'focusAgenda'
  | 'focusLibrary'
  | 'focusLiveTranscript'
  | 'focusEditorViewer'
  | 'focusOutputPreview'
  | 'focusMediaBrowser'
>

function focusShortcutForPanel(id: WorkspacePanelId): FocusShortcutKey | undefined {
  switch (id) {
    case 'service-flow':
      return 'focusAgenda'
    case 'library-browser':
      return 'focusLibrary'
    case 'live-transcript':
      return 'focusLiveTranscript'
    case 'editor-viewer':
      return 'focusEditorViewer'
    case 'output-preview':
      return 'focusOutputPreview'
    case 'media-browser':
      return 'focusMediaBrowser'
    case 'service-review':
      return undefined
    case 'archive':
      return undefined
    default:
      return undefined
  }
}
