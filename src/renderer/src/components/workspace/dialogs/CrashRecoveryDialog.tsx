import React from 'react'
import { Button, Dialog } from '../../ui'

export interface CrashRecoveryDialogProps {
  isOpen: boolean
  onClose: () => void
  projectName: string
  savedAtLabel: string
  itemCount?: number
  onDiscard?: () => void
  onRestore?: () => void
}

export const CrashRecoveryDialog: React.FC<CrashRecoveryDialogProps> = ({
  isOpen,
  onClose,
  projectName,
  savedAtLabel,
  itemCount,
  onDiscard,
  onRestore
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Restore Previous Session?"
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              onDiscard?.()
            }}
          >
            Discard
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onRestore?.()
            }}
          >
            Restore
          </Button>
        </>
      }
    >
      <div className="py-sm flex flex-col gap-sm">
        <p className="text-xs text-text-secondary leading-relaxed">
          VersAI closed unexpectedly. You can restore your last autosaved session, or discard it and
          continue normally.
        </p>
        <div className="text-xs text-text-muted space-y-xs">
          <p>
            <span className="text-text-secondary font-medium">Project:</span>{' '}
            {projectName || 'Untitled session'}
          </p>
          <p>
            <span className="text-text-secondary font-medium">Last saved:</span> {savedAtLabel}
          </p>
          {itemCount != null && (
            <p>
              <span className="text-text-secondary font-medium">Items:</span> {itemCount}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
