import React from 'react'
import { Button, Dialog } from '../../ui'

export interface ClearAgendaDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
}

export const ClearAgendaDialog: React.FC<ClearAgendaDialogProps> = ({
  isOpen,
  onClose,
  onConfirm
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Clear Agenda Timeline"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Yes, Clear All
          </Button>
        </>
      }
    >
      <div className="py-sm">
        <p className="text-xs text-text-secondary leading-relaxed">
          Are you sure you want to clear all items in the Agenda? This will empty your timeline.
          This action can be undone with Ctrl+Z.
        </p>
      </div>
    </Dialog>
  )
}
