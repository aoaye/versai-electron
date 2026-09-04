import React, { useCallback, useState } from 'react'
import { Button, Input, Modal } from '../ui'
import { useArchiveStore } from '../../stores/archiveStore'

/**
 * Save-query dialog (VRS-272). Persists the current search text + filters
 * under a user-chosen name. Reopen uses the shared Zod-validated payload; the
 * store applies the returned inputs to search state.
 */
export function ArchiveSaveQueryDialog(): React.ReactElement | null {
  const isOpen = useArchiveStore((s) => s.savedQueryDialogOpen)

  // Remounting on open/close discards local state without a useEffect setState.
  if (!isOpen) return null
  return <ArchiveSaveQueryDialogBody />
}

function ArchiveSaveQueryDialogBody(): React.ReactElement {
  const searchText = useArchiveStore((s) => s.searchText)
  const searchFilters = useArchiveStore((s) => s.searchFilters)
  const close = useArchiveStore((s) => s.closeSavedQueryDialog)
  const create = useArchiveStore((s) => s.createSavedQuery)

  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = useCallback(async () => {
    if (submitting) return
    const trimmed = name.trim()
    if (trimmed.length === 0) return
    setSubmitting(true)
    const created = await create(trimmed)
    setSubmitting(false)
    if (created) close()
  }, [create, name, submitting, close])

  const filterSummary = [
    searchFilters.sourceKeys.length > 0 ? `sources: ${searchFilters.sourceKeys.join(', ')}` : null,
    searchFilters.dateFrom ? `from: ${searchFilters.dateFrom}` : null,
    searchFilters.dateTo ? `to: ${searchFilters.dateTo}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Modal
      isOpen
      onClose={close}
      title="Save this query"
      size="sm"
      footer={
        <div className="flex w-full items-center justify-end gap-sm">
          <Button variant="secondary" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleSubmit()}
            disabled={submitting || name.trim().length === 0}
            data-testid="archive-save-query-submit"
          >
            {submitting ? 'Saving…' : 'Save query'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-xs text-sm" data-testid="archive-save-query-dialog">
        <label className="flex flex-col gap-2xs text-[11px] text-text-secondary">
          Name
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Weekly sermon research"
            maxLength={200}
            data-testid="archive-save-query-name"
          />
        </label>
        <div className="rounded-sm border border-border-subtle bg-background-elevated p-xs text-[10px] text-text-muted">
          <p>
            <span className="font-semibold text-text-primary">Text:</span>{' '}
            {searchText.trim().length > 0 ? searchText : <em>(empty)</em>}
          </p>
          {filterSummary ? <p className="mt-2xs">Filters — {filterSummary}</p> : null}
          <p className="mt-2xs">
            Saved queries store typed filters plus a schema version. Loading a query never runs an
            upload.
          </p>
        </div>
      </div>
    </Modal>
  )
}
