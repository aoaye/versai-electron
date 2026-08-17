import React from 'react'
import { Button, Dialog, Input } from '../../ui'

export interface SaveTemplateDialogProps {
  isOpen: boolean
  onClose: () => void
  name: string
  description: string
  onNameChange: (name: string) => void
  onDescriptionChange: (description: string) => void
  onSave: () => void
}

export const SaveTemplateDialog: React.FC<SaveTemplateDialogProps> = ({
  isOpen,
  onClose,
  name,
  description,
  onNameChange,
  onDescriptionChange,
  onSave
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Save Current Layout as Template"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSave}>
            Save Template
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm py-xs">
        <p className="text-xs text-text-secondary leading-relaxed">
          Create a reusable service template from your active timeline items and slide contents.
        </p>
        <Input
          label="Template Name"
          placeholder="e.g. Sunday Evening Liturgy"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
        />
        <Input
          label="Template Description (Optional)"
          placeholder="e.g. Traditional order with response songs"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
        />
      </div>
    </Dialog>
  )
}
