import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  personSchema,
  participantDisplayLabelSchema,
  type Person,
  type ReviewClusterIdentityInput
} from '../../../../shared/speakerIdentity'
import { Button, Input, Modal } from '../ui'

type PersonSummary = Pick<Person, 'id' | 'displayName' | 'role' | 'status'>
const directorySchema = personSchema
  .pick({ id: true, displayName: true, role: true, status: true })
  .strip()
  .array()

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

type Directory = { status: 'loading' | 'error' } | { status: 'ready'; people: PersonSummary[] }

function useDirectory(props: PersonPickerDialogProps): [Directory, () => void] {
  const [attempt, setAttempt] = useState(0)
  const [directory, setDirectory] = useState<Directory>({ status: 'loading' })
  useEffect(() => {
    if (props.mode !== 'archive') return
    let current = true
    async function load(): Promise<void> {
      try {
        const response = await window.api.speakerIdentity.listPersons()
        const result = response.success && directorySchema.safeParse(response.data)
        if (current)
          setDirectory(
            result && result.success
              ? { status: 'ready', people: result.data }
              : { status: 'error' }
          )
      } catch {
        if (current) setDirectory({ status: 'error' })
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [attempt, props.mode])
  return [
    props.mode === 'legacy' ? { status: 'ready', people: props.persons } : directory,
    () => {
      setDirectory({ status: 'loading' })
      setAttempt((n) => n + 1)
    }
  ]
}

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
  const matches = active.filter(
    (person) =>
      person.displayName.toLowerCase().includes(term) || person.id.toLowerCase().includes(term)
  )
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

const pageSize = 50

function PersonResults({
  matches,
  linkedId,
  busy,
  onLink
}: {
  matches: PersonSummary[]
  linkedId: string | null
  busy: boolean
  onLink: (id: string) => void
}): React.ReactElement {
  const [start, setStart] = useState(0)
  const offset = start < matches.length ? start : 0
  const page = matches.slice(offset, offset + pageSize)
  const list = useRef<HTMLUListElement>(null)
  function move(next: number): void {
    setStart(next)
    list.current?.focus()
    if (list.current) list.current.scrollTop = 0
  }
  return (
    <>
      <ul
        ref={list}
        tabIndex={-1}
        className="max-h-64 divide-y divide-border-subtle overflow-auto"
        aria-label="Existing people"
        data-testid="speaker-person-picker-list"
      >
        {page.map((person) => (
          <li key={person.id}>
            <Button
              type="button"
              variant="ghost"
              wrapLabel
              size="sm"
              className="w-full justify-between py-xs text-left"
              onClick={() => onLink(person.id)}
              disabled={busy || linkedId === person.id}
              data-testid={`speaker-person-picker-select-${person.id}`}
            >
              <span className="min-w-0 text-text-primary">
                {person.displayName}
                <span className="block text-xs text-text-secondary">
                  {person.role.replaceAll('_', ' ')} · {person.id}
                </span>
              </span>
              <span className="text-action-primary">
                {linkedId === person.id ? 'Linked' : 'Link'}
              </span>
            </Button>
          </li>
        ))}
      </ul>
      {matches.length > pageSize && (
        <div className="flex items-center justify-between gap-xs">
          <Button size="sm" disabled={busy || offset === 0} onClick={() => move(offset - pageSize)}>
            Previous
          </Button>
          <span role="status">
            {offset + 1}–{offset + page.length} of {matches.length}
          </span>
          <Button
            size="sm"
            disabled={busy || offset + pageSize >= matches.length}
            onClick={() => move(offset + pageSize)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  )
}
