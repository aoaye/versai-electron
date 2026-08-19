import React from 'react'
import {
  Button,
  Dialog,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../../ui'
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
          <Label className="text-xs font-semibold text-text-secondary">
            Order of Service Template
          </Label>
          <Select value={templateId} onValueChange={onTemplateChange}>
            <SelectTrigger className="h-9 text-xs" aria-label="Order of service template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} — {t.description}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2xs">
          <Label className="text-xs font-semibold text-text-secondary">Project Directory</Label>
          <div className="flex gap-xs">
            <Input
              readOnly
              placeholder="No directory selected"
              value={path}
              className="flex-1 cursor-not-allowed"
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
