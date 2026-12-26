import React, { useState, useRef } from 'react'
import { Button } from '../ui'
import type { PersonSummary } from './useDirectory'
const pageSize = 50

export function PersonResults({
  action = 'Link',
  matches,
  linkedId,
  busy,
  onLink
}: {
  action?: string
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
                {linkedId === person.id ? 'Linked' : action}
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
