import React from 'react'
import { Button, Dialog } from '../../ui'

export interface UnsavedChangesDialogProps {
  isOpen: boolean
  title?: string
  exitItems?: string[]
  busy?: boolean
  error?: string
  onClose: () => void
  onDiscard?: () => void
  onSave?: () => void | Promise<void>
}

export const UnsavedChangesDialog: React.FC<UnsavedChangesDialogProps> = ({
  isOpen,
  title,
  exitItems,
  busy,
  error,
  onClose,
  onDiscard,
  onSave
}) => {
  const feedback = React.useRef<HTMLParagraphElement>(null)
  React.useLayoutEffect(() => {
    if (isOpen && (busy || error)) feedback.current?.focus()
  }, [isOpen, busy, error])
  return (
    <Dialog
      isOpen={isOpen}
      contentProps={{
        'data-kbd-scope': 'unsaved-changes',
        onKeyDown: (event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault()
            event.stopPropagation()
          }
        }
      }}
      onClose={onClose}
      title={title || 'Unsaved Changes'}
      footer={
        <>
          <Button disabled={busy} variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            variant="danger"
            onClick={() => {
              onDiscard?.()
            }}
          >
            {exitItems ? 'Discard and close' : 'Discard Changes'}
          </Button>
          <Button
            disabled={busy}
            variant="primary"
            onClick={async () => {
              await onSave?.()
            }}
          >
            {busy ? 'Saving…' : exitItems ? 'Save and close' : 'Save Changes'}
          </Button>
        </>
      }
    >
      <div className="py-sm">
        {exitItems ? (
          <>
            <p>Closing without saving will discard unsaved changes to these items.</p>
            <ul className="mt-sm list-disc pl-lg text-text-secondary">
              {exitItems.map((item, index) => (
                <li className="break-words" key={index}>
                  {item}
                </li>
              ))}
            </ul>
            {(busy || error) && (
              <p
                ref={feedback}
                tabIndex={-1}
                role={busy ? 'status' : 'alert'}
                className={busy ? 'mt-sm' : 'mt-sm text-danger'}
              >
                {busy ? 'Saving changes…' : error}
              </p>
            )}
          </>
        ) : (
          <p>Would you like to save your changes before proceeding?</p>
        )}
      </div>
    </Dialog>
  )
}
