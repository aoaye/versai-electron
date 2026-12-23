import React from 'react'
import { Button, Dialog } from '../../ui'

export interface CrashRecoveryDialogProps {
  isOpen: boolean
  projectName: string
  savedAtLabel: string
  draftCount?: number
  itemCount?: number
  onDiscard?: () => void
  onRestore?: () => void
}

export const CrashRecoveryDialog: React.FC<CrashRecoveryDialogProps> = ({
  isOpen,
  projectName,
  savedAtLabel,
  itemCount,
  draftCount,
  onDiscard,
  onRestore
}) => {
  const restore = React.useRef<HTMLButtonElement>(null)
  return (
    <Dialog
      isOpen={isOpen}
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          restore.current?.focus()
        }
      }}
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
            ref={restore}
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
          Restore the last autosave in Preview. Recovered songs and decks open as unsaved copies.
          Live stays unchanged. Discard removes the recovery drafts.
        </p>
        <div className="text-xs text-text-muted space-y-xs">
          <p>
            <span className="text-text-secondary font-medium">Project:</span>{' '}
            {projectName || 'Untitled session'}
          </p>
          <p>
            <span className="text-text-secondary font-medium">Last saved:</span> {savedAtLabel}
          </p>
          {draftCount ? <p>Unsaved drafts: {draftCount}</p> : null}
          {itemCount != null && (
            <p>
              <span className="text-text-secondary font-medium">Plan items:</span> {itemCount}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
