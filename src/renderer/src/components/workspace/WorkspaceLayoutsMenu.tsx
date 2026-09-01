import React, { useMemo } from 'react'
import { Layout } from '@phosphor-icons/react'
import {
  BUILTIN_WORKFLOW_PRESETS,
  type BuiltinWorkflowPresetId,
  type WorkspaceUserPreset
} from '../../../../shared/workspaceLayoutPresets'
import { Button, Dropdown, type DropdownItem } from '../ui'

export interface WorkspaceLayoutsMenuProps {
  activePresetId?: string | null
  editorFocusActive?: boolean
  userPresets?: readonly WorkspaceUserPreset[]
  onApplyBuiltin: (id: BuiltinWorkflowPresetId) => void
  onToggleEditorFocus: () => void
  onApplyUserPreset: (id: string) => void
  onSaveCurrentPreset: () => void
  onRenameUserPreset: (id: string) => void
  onReplaceUserPreset: (id: string) => void
  onDeleteUserPreset: (id: string) => void
  iconOnly?: boolean
}

/**
 * Workspace Layouts menu (VRS-194): built-ins, Editor Focus toggle, and user presets.
 */
export function WorkspaceLayoutsMenu({
  activePresetId = null,
  editorFocusActive = false,
  userPresets = [],
  onApplyBuiltin,
  onToggleEditorFocus,
  onApplyUserPreset,
  onSaveCurrentPreset,
  onRenameUserPreset,
  onReplaceUserPreset,
  onDeleteUserPreset,
  iconOnly = false
}: WorkspaceLayoutsMenuProps): React.JSX.Element {
  const items: DropdownItem[] = useMemo(() => {
    const builtInItems: DropdownItem[] = BUILTIN_WORKFLOW_PRESETS.map((preset) => ({
      id: `builtin-${preset.id}`,
      label: preset.title,
      description: preset.description,
      onClick: () => onApplyBuiltin(preset.id),
      active: activePresetId === preset.id && !editorFocusActive
    }))

    const editorFocusItem: DropdownItem = {
      id: 'editor-focus',
      label: 'Editor Focus',
      description: 'Maximize Editor / Viewer; restore the exact prior layout when toggled off.',
      onClick: onToggleEditorFocus,
      active: editorFocusActive,
      separatorBefore: true
    }

    const userItems: DropdownItem[] = userPresets.flatMap((preset) => [
      {
        id: `user-${preset.id}`,
        label: preset.name,
        description: 'Custom saved layout',
        onClick: () => onApplyUserPreset(preset.id),
        active: activePresetId === preset.id && !editorFocusActive
      },
      {
        id: `user-rename-${preset.id}`,
        label: `Rename “${preset.name}”…`,
        onClick: () => onRenameUserPreset(preset.id)
      },
      {
        id: `user-replace-${preset.id}`,
        label: `Replace “${preset.name}” with current layout…`,
        onClick: () => onReplaceUserPreset(preset.id)
      },
      {
        id: `user-delete-${preset.id}`,
        label: `Delete “${preset.name}”…`,
        onClick: () => onDeleteUserPreset(preset.id)
      }
    ])

    const saveItem: DropdownItem = {
      id: 'save-current',
      label: 'Save Current Layout as Preset…',
      onClick: onSaveCurrentPreset,
      separatorBefore: true
    }

    return [...builtInItems, editorFocusItem, ...userItems, saveItem]
  }, [
    activePresetId,
    editorFocusActive,
    userPresets,
    onApplyBuiltin,
    onToggleEditorFocus,
    onApplyUserPreset,
    onSaveCurrentPreset,
    onRenameUserPreset,
    onReplaceUserPreset,
    onDeleteUserPreset
  ])

  return (
    <Dropdown
      align="right"
      contentClassName="w-72 bg-background-elevated border-border-subtle z-[110]"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title="Workspace layouts"
          aria-label="Workspace layouts"
          data-testid="workspace-layouts-menu"
          className="text-[11px] font-semibold h-7 flex items-center gap-xs text-text-secondary hover:text-text-primary"
        >
          <Layout size={13} weight="bold" />
          {!iconOnly && <span>Layouts</span>}
        </Button>
      }
      items={items}
    />
  )
}
