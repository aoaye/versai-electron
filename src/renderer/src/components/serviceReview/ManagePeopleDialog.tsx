import React, { useState, useRef, useMemo, useEffect } from 'react'
import {
  directoryPersonSchema,
  type DirectoryChange,
  type DirectoryPerson
} from '../../../../shared/speakerIdentity/directory'
import { participantDisplayLabelSchema } from '../../../../shared/speakerIdentity'
import { Button, Input, Modal } from '../ui'
import { filterPeople, useDirectory } from './useDirectory'
import { PersonResults } from './PersonDirectory'

function Identity({
  person,
  label
}: {
  person: DirectoryPerson
  label: string
}): React.JSX.Element {
  return (
    <div className="rounded border border-border-subtle p-sm [overflow-wrap:anywhere]">
      <p className="text-xs text-text-secondary">{label}</p>
      <strong>{person.displayName}</strong>
      <p className="text-xs text-text-secondary">
        {person.role.replaceAll('_', ' ')} · {person.id}
      </p>
    </div>
  )
}

export function ManagePeopleDialog({
  onClose,
  onSaved
}: {
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const [directory, reload] = useDirectory({ mode: 'archive' })
  const [source, setSource] = useState<DirectoryPerson>()
  const [keep, setKeep] = useState<DirectoryPerson>()
  // The dialog recenters on selection. A second pointer tap can land on
  // Confirm at the same screen position as the former directory row.
  const [readyToMerge, setReadyToMerge] = useState<DirectoryPerson>()
  useEffect(() => {
    if (!keep) return
    const timer = setTimeout(() => setReadyToMerge(keep), 500)
    return () => clearTimeout(timer)
  }, [keep])
  const [choosing, setChoosing] = useState(false)
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const lock = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const people = useMemo(
    () =>
      directory.status === 'ready'
        ? directory.people.filter((p) => p.status === 'ACTIVE' && p.id !== source?.id)
        : [],
    [directory, source]
  )
  const term = query.trim().toLowerCase()
  const matches = filterPeople(people, term)
  const valid = participantDisplayLabelSchema.safeParse(name.trim()).success
  useEffect(() => {
    if (!busy) (field.current ?? root.current)?.focus()
  }, [source, choosing, keep, busy, error])

  function reset(): void {
    setSource(undefined)
    setChoosing(false)
    setKeep(undefined)
    setQuery('')
    setError(false)
  }

  function choose(id: string): void {
    const parsed = directoryPersonSchema.safeParse(people.find((p) => p.id === id))
    if (!parsed.success) {
      setError(true)
      return
    }
    if (choosing) {
      setReadyToMerge(undefined)
      setKeep(parsed.data)
    } else {
      setSource(parsed.data)
      setName(parsed.data.displayName)
    }
    setQuery('')
  }

  async function save(change: DirectoryChange): Promise<void> {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    root.current?.focus()
    try {
      const result = await window.api.speakerIdentity.changeDirectoryPerson(change)
      if (result.success) {
        if (root.current) onSaved()
        return
      }
    } catch {
      /* Require a fresh choice, including after a lost response. */
    }
    lock.current = false
    setBusy(false)
    setError(true)
  }

  return (
    <Modal
      isOpen
      title="Manage people"
      onClose={busy ? undefined : onClose}
      contentProps={{
        ref: root,
        ...{ 'data-emergency-shortcuts-only': '' },
        onOpenAutoFocus(e) {
          e.preventDefault()
          opener.current = document.activeElement as HTMLElement
          field.current?.focus()
        },
        onCloseAutoFocus(e) {
          e.preventDefault()
          opener.current?.focus({ preventScroll: true })
        },
        onEscapeKeyDown(e) {
          e.preventDefault()
          e.stopPropagation()
          if (!lock.current) onClose()
        }
      }}
      footer={
        <>
          {source && !error && (
            <Button disabled={busy} size="sm" variant="ghost" onClick={reset}>
              Back to people
            </Button>
          )}
          <Button disabled={busy} size="sm" className="ml-auto" onClick={onClose}>
            {source ? 'Cancel' : 'Close'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm">
        {error || directory.status === 'error' ? (
          <div role="alert">
            Could not verify the current directory. Reload and check both records before trying
            again.{' '}
            <Button
              size="sm"
              onClick={() => {
                reset()
                reload()
              }}
            >
              Reload people
            </Button>
          </div>
        ) : (
          <>
            {source && (
              <Identity person={source} label={choosing ? 'Merge from' : 'Saved person'} />
            )}
            {!source || (choosing && !keep) ? (
              <>
                <p>
                  {source
                    ? 'Choose the record to keep. You can review both records before merging.'
                    : 'Find a person to rename or merge across services. Service-specific labels stay unchanged.'}
                </p>
                <Input
                  ref={field}
                  label={source ? 'Find person to keep' : 'Search people'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name or ID"
                />
                {directory.status === 'loading' ? (
                  <p role="status">Loading people…</p>
                ) : matches.length ? (
                  <PersonResults
                    key={term}
                    matches={matches}
                    linkedId={null}
                    busy={busy}
                    onLink={choose}
                    action={source ? 'Review' : 'Manage'}
                  />
                ) : (
                  <p role="status">No people found.</p>
                )}
              </>
            ) : keep && !participantDisplayLabelSchema.safeParse(keep.displayName).success ? (
              <>
                <Identity person={keep} label="Unavailable destination" />
                <p role="alert">
                  This name is reserved for automatic labels. Rename the destination in People or
                  choose a different person.
                </p>
                <Button onClick={() => setKeep(undefined)}>Choose another person</Button>
              </>
            ) : keep ? (
              <>
                <Identity person={keep} label="Keep this person" />
                <p>
                  All links move to the person you keep. Service labels and assignment history stay
                  unchanged. The other record will be retired, its voice consent revoked and pending
                  suggestions withdrawn. This cannot be undone.
                </p>
                <Button
                  disabled={busy || readyToMerge !== keep}
                  variant="danger"
                  onClick={(event) => {
                    if (event.detail > 1 || readyToMerge !== keep) return
                    void save({ kind: 'merge', source, keep, confirmed: true })
                  }}
                >
                  Confirm merge
                </Button>
              </>
            ) : (
              <>
                <Input
                  ref={field}
                  label="Display name"
                  value={name}
                  maxLength={120}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                />
                {!valid && (
                  <p role="alert">Enter a name that is not reserved for automatic labels.</p>
                )}
                <p>
                  Renaming updates the directory and archive search. Existing service labels stay
                  unchanged.
                </p>
                <div className="flex flex-wrap gap-xs">
                  <Button
                    variant="primary"
                    disabled={busy || !valid || name.trim() === source.displayName}
                    onClick={() => void save({ kind: 'rename', source, name: name.trim() })}
                  >
                    Save name
                  </Button>
                  <Button disabled={busy} onClick={() => setChoosing(true)}>
                    Merge into another person…
                  </Button>
                </div>
              </>
            )}
            {busy && <p role="status">Saving…</p>}
          </>
        )}
      </div>
    </Modal>
  )
}
