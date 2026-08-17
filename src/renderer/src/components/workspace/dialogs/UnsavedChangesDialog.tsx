import React from 'react'
import { Button, Dialog } from '../../ui'

export interface UnsavedChangesDialogProps {
  isOpen: boolean
  title?: string
  onClose: () => void
  onDiscard?: () => void
  onSave?: () => void | Promise<void>
}

export const UnsavedChangesDialog: React.FC<UnsavedChangesDialogProps> = ({
  isOpen,
  title,
  onClose,
  onDiscard,
  onSave
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={title || 'Unsaved Changes'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onDiscard?.()
            }}
          >
            Discard Changes
          </Button>
          <Button
            variant="primary"
            onClick={async () => {
              await onSave?.()
            }}
          >
            Save Changes
          </Button>
        </>
      }
    >
      <div className="py-sm">
        <p className="text-xs text-text-secondary leading-relaxed">
          You have unsaved changes in the Song Editor. Would you like to save them before
          proceeding?
        </p>
      </div>
    </Dialog>
  )
}
