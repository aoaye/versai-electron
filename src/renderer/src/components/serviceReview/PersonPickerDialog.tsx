import React, { useMemo, useState } from 'react'
import type { Person } from '../../../../shared/speakerIdentity'
import { Button, Input, Modal } from '../ui'

export interface PersonPickerDialogProps {
  isOpen: boolean
  persons: Person[]
  busy: boolean
  onClose: () => void
  onSelectPerson: (personId: string) => void
  onCreatePerson: (input: { displayName: string }) => Promise<Person | null>
}

/**
 * Explicit person picker: reviewer must choose "create" or "select". Suggestions
 * never turn into a person through this dialog — VRS-278 keeps
 * `acceptSuggestion` as the only path from model output to identity.
 */
export function PersonPickerDialog({
  isOpen,
  persons,
  busy,
  onClose,
  onSelectPerson,
  onCreatePerson
}: PersonPickerDialogProps): React.ReactElement | null {
  const [tab, setTab] = useState<'select' | 'create'>('select')
  const [query, setQuery] = useState('')
  const [displayName, setDisplayName] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return persons
    return persons.filter((p) => p.displayName.toLowerCase().includes(q))
  }, [persons, query])

  if (!isOpen) return null

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Link speaker to a person"
      size="md"
      contentProps={{ 'data-testid': 'speaker-person-picker' }}
      footer={
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close person picker">
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-md">
        <div
          role="tablist"
          aria-label="Select or create person"
          className="flex items-center gap-2xs border-b border-border-subtle"
        >
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-278: native tab button carries role="tab" for a11y; Button doesn't yet expose role. */}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'select'}
            className={`px-xs py-2xs text-[10px] font-semibold uppercase tracking-wide ${tab === 'select' ? 'border-b-2 border-action-primary text-text-primary' : 'text-text-muted'}`}
            onClick={() => setTab('select')}
            data-testid="speaker-person-picker-tab-select"
          >
            Select
          </button>
          {/* eslint-disable-next-line no-restricted-syntax -- vrs-278: native tab button carries role="tab" for a11y. */}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            className={`px-xs py-2xs text-[10px] font-semibold uppercase tracking-wide ${tab === 'create' ? 'border-b-2 border-action-primary text-text-primary' : 'text-text-muted'}`}
            onClick={() => setTab('create')}
            data-testid="speaker-person-picker-tab-create"
          >
            Create
          </button>
        </div>

        {tab === 'select' ? (
          <div className="flex flex-col gap-2xs" role="tabpanel">
            <label htmlFor="speaker-person-picker-search" className="sr-only">
              Search people
            </label>
            <Input
              id="speaker-person-picker-search"
              type="text"
              className="px-2xs py-[2px] text-[10px]"
              placeholder="Search…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={busy}
              data-testid="speaker-person-picker-search"
            />
            <ul
              className="max-h-64 space-y-[2px] overflow-auto rounded-sm border border-border-subtle"
              role="listbox"
              aria-label="Existing people"
              data-testid="speaker-person-picker-list"
            >
              {filtered.length === 0 ? (
                <li className="px-xs py-2xs text-[10px] text-text-muted">No people found.</li>
              ) : (
                filtered.map((person) => (
                  <li key={person.id} role="option" aria-selected="false">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto w-full justify-start px-xs py-2xs text-left text-[10px]"
                      onClick={() => {
                        onSelectPerson(person.id)
                        onClose()
                      }}
                      disabled={busy}
                      data-testid={`speaker-person-picker-select-${person.id}`}
                    >
                      <span className="font-medium text-text-primary">{person.displayName}</span>
                      <span className="ml-2xs text-text-muted">
                        {person.role} · {person.status.toLowerCase()}
                      </span>
                    </Button>
                  </li>
                ))
              )}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-2xs" role="tabpanel">
            <label htmlFor="speaker-person-picker-name" className="text-[10px] text-text-secondary">
              Display name
            </label>
            <Input
              id="speaker-person-picker-name"
              type="text"
              className="px-2xs py-[2px] text-[10px]"
              placeholder="e.g. Pastor Grace"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={busy}
              data-testid="speaker-person-picker-name"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={busy || displayName.trim().length === 0}
                onClick={async () => {
                  const trimmed = displayName.trim()
                  if (!trimmed) return
                  const person = await onCreatePerson({ displayName: trimmed })
                  if (person) {
                    setDisplayName('')
                    onSelectPerson(person.id)
                    onClose()
                  }
                }}
                aria-label="Create person and link"
                data-testid="speaker-person-picker-create"
              >
                Create & link
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
