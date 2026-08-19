import React from 'react'
import { Button, Dialog, Textarea } from '../../ui'

export interface EditNotesDialogProps {
  isOpen: boolean
  onClose: () => void
  itemTitle: string
  noteText: string
  onNoteTextChange: (noteText: string) => void
  onSave: () => void
}

export const EditNotesDialog: React.FC<EditNotesDialogProps> = ({
  isOpen,
  onClose,
  itemTitle,
  noteText,
  onNoteTextChange,
  onSave
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Agenda Item Notes"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSave}>
            Save Notes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm py-xs">
        <label className="text-xs font-semibold text-text-secondary">Notes for {itemTitle}</label>
        <Textarea
          placeholder="Enter presentation cues, scripture passages, or reminders..."
          value={noteText}
          onChange={(e) => onNoteTextChange(e.target.value)}
          className="w-full h-32 bg-background border border-border-subtle rounded-md p-sm text-xs focus:ring-1 focus:ring-action-primary focus:outline-none resize-none text-text-primary"
        />
      </div>
    </Dialog>
  )
}
