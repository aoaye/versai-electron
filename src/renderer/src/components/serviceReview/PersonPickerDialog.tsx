import React, { useMemo, useRef, useState } from 'react'
import {
  participantDisplayLabelSchema,
  type Person,
  type ReviewClusterIdentityInput
} from '../../../../shared/speakerIdentity'
import { Button, Input, Modal } from '../ui'

import { useDirectory, filterPeople, type PersonSummary } from './useDirectory'
import { PersonResults } from './PersonDirectory'
type Change = ReviewClusterIdentityInput['change']

export type PersonPickerDialogProps = {
  isOpen: boolean
  onClose: () => void
} & (
  | {
      mode: 'archive'
      speakerLabel: string
      linkedPersonId: string | null
      onReview: (change: Change) => Promise<boolean>
    }
  | {
      mode: 'legacy'
      persons: Person[]
      busy: boolean
      onSelectPerson: (person: PersonSummary) => Promise<boolean>
      onCreatePerson: (input: { displayName: string }) => Promise<Person | null>
    }
)

// A separate session discards drafts and late directory responses on close.
export function PersonPickerDialog(props: PersonPickerDialogProps): React.ReactElement | null {
  return props.isOpen ? <PickerSession {...props} /> : null
}

function PickerSession(props: PersonPickerDialogProps): React.ReactElement {
  const [directory, retry] = useDirectory(props)
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const locked = useRef(false)
  const dialog = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const busy = saving || (props.mode === 'legacy' && props.busy)
  const linkedId = props.mode === 'archive' ? props.linkedPersonId : null
  const people = directory.status === 'ready' ? directory.people : undefined
  const active = useMemo(
    () => people?.filter((person) => person.status === 'ACTIVE') ?? [],
    [people]
  )
  const linked = active.find((person) => person.id === linkedId)
  const term = query.trim().toLowerCase()
  const matches = filterPeople(active, term)
  const descriptionId = React.useId()

  async function submit(change: Change): Promise<void> {
    if (locked.current || busy || !people) return
    if (props.mode === 'archive' && (change.kind === 'create' || change.kind === 'link')) {
      const label =
        change.kind === 'create'
          ? change.displayName
          : active.find((p) => p.id === change.personId)?.displayName
      if (!participantDisplayLabelSchema.safeParse(label).success) {
        setError('That name is reserved for automatic labels. Choose a different name.')
        return
      }
    }
    locked.current = true
    dialog.current?.focus()
    setSaving(true)
    setError('')
    let created: Person | null = null
    let saved = false
    try {
      if (props.mode === 'archive') {
        saved = await props.onReview(change)
      } else {
        if (change.kind === 'create') {
          created = await props.onCreatePerson({ displayName: change.displayName })
        }
        const person =
          change.kind === 'link' ? active.find((p) => p.id === change.personId) : created
        if (person && dialog.current) saved = await props.onSelectPerson(person)
      }
    } catch {
      // The bridge may reject when the workspace changes.
    }
    if (!dialog.current) return
    if (saved) {
      props.onClose()
      return
    }
    locked.current = false
    setSaving(false)
    if (created) {
      setCreating(false)
      setName('')
      setQuery(created.id)
      setError('Person created. Select them to retry linking.')
    } else {
      setError(
        'Could not save this change. Reopen the picker to refresh the speaker and try again.'
      )
    }
  }

  return (
    <Modal
      isOpen
      onClose={busy ? undefined : props.onClose}
      title="Link speaker to a person"
      contentProps={{
        ref: dialog,
        'data-testid': 'speaker-person-picker',
        ...{ 'data-emergency-shortcuts-only': '' },
        'aria-describedby': descriptionId,
        onOpenAutoFocus(event) {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null
          event.preventDefault()
          search.current?.focus()
        },
        onCloseAutoFocus(event) {
          event.preventDefault()
          opener.current?.focus({ preventScroll: true })
        },
        onEscapeKeyDown(event) {
          event.preventDefault()
          event.stopPropagation()
          if (!busy && !locked.current) props.onClose()
        }
      }}
      footer={
        <>
          {linkedId ? (
            <Button
              size="sm"
              disabled={busy || !people}
              onClick={() => void submit({ kind: 'unlink' })}
              data-testid="speaker-person-picker-unlink"
            >
              Unlink and keep service name
            </Button>
          ) : null}
          <Button
            className="ml-auto"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={props.onClose}
            aria-label="Close person picker"
          >
            Close
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm">
        <p id={descriptionId} className="break-words">
          {props.mode === 'archive' ? (
            <>
              Linking replaces “{props.speakerLabel}” in this service with the person’s display
              name.{' '}
            </>
          ) : null}
          Linking does not enroll a voice.
        </p>
        {linkedId && (
          <p className="break-words font-medium" data-testid="speaker-person-picker-linked">
            Linked to{' '}
            {linked
              ? `${linked.displayName} · ${linked.role} · `
              : people
                ? 'unavailable person · '
                : ''}
            {linkedId}
          </p>
        )}
        <div className="flex gap-xs">
          <Button
            size="sm"
            variant={creating ? 'ghost' : 'secondary'}
            aria-pressed={!creating}
            disabled={busy}
            onClick={() => setCreating(false)}
            data-testid="speaker-person-picker-tab-select"
          >
            Find person
          </Button>
          <Button
            size="sm"
            variant={creating ? 'secondary' : 'ghost'}
            aria-pressed={creating}
            disabled={busy || !people}
            onClick={() => setCreating(true)}
            data-testid="speaker-person-picker-tab-create"
          >
            Create person
          </Button>
        </div>
        {creating ? (
          <form
            className="flex flex-col gap-sm"
            onSubmit={(event) => {
              event.preventDefault()
              if (name.trim()) void submit({ kind: 'create', displayName: name.trim() })
            }}
          >
            <Input
              autoFocus
              label="Display name"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
              data-testid="speaker-person-picker-name"
            />
            <Button
              className="self-end"
              variant="primary"
              type="submit"
              disabled={busy || !name.trim()}
              data-testid="speaker-person-picker-create"
            >
              Create person and link
            </Button>
          </form>
        ) : (
          <>
            <Input
              ref={search}
              label="Search people"
              placeholder="Name or ID"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              disabled={busy}
              data-testid="speaker-person-picker-search"
            />
            {directory.status === 'loading' && <p role="status">Loading people…</p>}
            {directory.status === 'error' && (
              <div role="alert">
                Could not load people.{' '}
                <Button size="sm" onClick={retry} data-testid="speaker-person-picker-retry">
                  Try again
                </Button>
              </div>
            )}
            {people && !matches.length && <p role="status">No people found.</p>}
            <PersonResults
              key={term}
              matches={matches}
              linkedId={linkedId}
              busy={busy}
              onLink={(personId) => void submit({ kind: 'link', personId })}
            />
          </>
        )}
        {saving && <p role="status">Saving…</p>}
        {error && (
          <p role="alert" className="text-action-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
