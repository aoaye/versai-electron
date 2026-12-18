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
  const formId = React.useId()
  const nameInput = React.useRef<HTMLInputElement>(null)
  const selectedTemplate = templates.find((template) => template.id === templateId)
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Create a service plan"
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          nameInput.current?.focus()
        }
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={formId}>
            Create Plan
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-lg"
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          onCreate()
        }}
      >
        <Input
          ref={nameInput}
          label="Plan name"
          placeholder="e.g. Sunday Morning Worship"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
        />
        <div className="flex flex-col gap-2xs">
          <Label className="text-xs font-semibold text-text-secondary">
            Order of service template
          </Label>
          <Select value={templateId} onValueChange={onTemplateChange}>
            <SelectTrigger className="h-9 text-xs" aria-label="Order of service template">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedTemplate?.description && (
            <p className="text-xs text-text-secondary">{selectedTemplate.description}</p>
          )}
        </div>
        <div className="flex flex-col gap-2xs">
          <Label htmlFor={formId + '-folder'} className="text-xs font-semibold text-text-secondary">
            Plan folder
          </Label>
          <div className="flex gap-xs">
            <Input
              id={formId + '-folder'}
              title={path}
              readOnly
              placeholder="No directory selected"
              value={path}
              className="min-w-0 flex-1 truncate"
            />
            <Button type="button" variant="secondary" onClick={onBrowseDirectory}>
              Browse...
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-xs text-status-danger font-semibold mt-xs font-sans">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}
