import React from 'react'
import { Button, Dialog, Input } from '../../ui'
import type { ServiceTemplate } from '../../../../../shared/types'

export interface NewProjectDialogProps {
  isOpen: boolean
  onClose: () => void
  name: string
  path: string
  error: string
  templateId: string
  templates: ServiceTemplate[]
  onNameChange: (name: string) => void
  onTemplateChange: (templateId: string) => void
  onBrowseDirectory: () => void
  onCreate: () => void
}

export const NewProjectDialog: React.FC<NewProjectDialogProps> = ({
  isOpen,
  onClose,
  name,
  path,
  error,
  templateId,
  templates,
  onNameChange,
  onTemplateChange,
  onBrowseDirectory,
  onCreate
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Create New Worship Project"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onCreate}>
            Create Project
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md py-sm">
        <Input
          label="Project Name"
          placeholder="e.g. Sunday Morning Worship"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
        />
        <div className="flex flex-col gap-2xs">
          <label className="text-xs font-semibold text-text-secondary">
            Order of Service Template
          </label>
          <select
            value={templateId}
            onChange={(e) => onTemplateChange(e.target.value)}
            className="bg-background-elevated border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-pointer h-9"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} — {t.description}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2xs">
          <label className="text-xs font-semibold text-text-secondary">Project Directory</label>
          <div className="flex gap-xs">
            <input
              type="text"
              readOnly
              placeholder="No directory selected"
              value={path}
              className="flex-1 bg-background-elevated border border-border-subtle rounded-md px-sm py-2xs text-xs text-text-primary focus:outline-none focus:border-border-strong cursor-not-allowed"
            />
            <Button variant="secondary" size="sm" onClick={onBrowseDirectory}>
              Browse...
            </Button>
          </div>
        </div>
        {error && (
          <p className="text-xs text-status-danger font-semibold mt-xs font-sans">{error}</p>
        )}
      </div>
    </Dialog>
  )
}
