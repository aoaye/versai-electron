import React, { useEffect } from 'react'
import { Button } from '../ui'
import { useArchiveStore } from '../../stores/archiveStore'
import { formatArchiveDate } from './labels'

/**
 * Compact list of saved archive queries (VRS-272). Clicking a saved query
 * loads its text + filters into the search state and runs the search. The
 * store surfaces incompatible-version errors verbatim via `actionNotice`.
 */
export function ArchiveSavedQueriesPanel(): React.ReactElement {
  const savedQueries = useArchiveStore((s) => s.savedQueries)
  const loading = useArchiveStore((s) => s.savedQueriesLoading)
  const error = useArchiveStore((s) => s.savedQueriesError)
  const activeId = useArchiveStore((s) => s.activeSavedQueryId)
  const refresh = useArchiveStore((s) => s.refreshSavedQueries)
  const apply = useArchiveStore((s) => s.applySavedQuery)
  const remove = useArchiveStore((s) => s.deleteSavedQuery)

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <section
      className="flex min-h-0 flex-col gap-2xs rounded-sm border border-border-subtle bg-background-elevated p-xs"
      aria-label="Saved archive queries"
      data-testid="archive-saved-queries-panel"
    >
      <header className="flex items-center justify-between">
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
          Saved queries
        </h3>
        <span className="text-[9px] text-text-muted">{savedQueries.length}</span>
      </header>
      {error ? (
        <p className="text-[10px] text-action-danger" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="text-[10px] text-text-muted" role="status">
          Loading…
        </p>
      ) : savedQueries.length === 0 ? (
        <p className="text-[10px] text-text-muted">
          No saved queries yet. Use “Save query” after composing a search.
        </p>
      ) : (
        <ul className="flex flex-col gap-2xs" role="list">
          {savedQueries.map((query) => {
            const isActive = query.id === activeId
            return (
              <li
                key={query.id}
                className={[
                  'flex items-start justify-between gap-2xs rounded-sm border px-2xs py-[2px] text-[10px]',
                  isActive
                    ? 'border-action-primary/60 bg-action-primary/10 text-text-primary'
                    : 'border-border-subtle bg-background text-text-secondary hover:border-border-strong'
                ].join(' ')}
                data-testid="archive-saved-query-item"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-auto min-w-0 flex-1 flex-col items-start justify-start px-2xs py-[2px] text-left text-[10px] hover:bg-transparent"
                  onClick={() => void apply(query.id)}
                  aria-label={`Load saved query ${query.name}`}
                  title={query.text || '(empty text)'}
                  data-testid="archive-saved-query-load"
                >
                  <span className="block truncate font-semibold text-text-primary">
                    {query.name}
                  </span>
                  <span className="text-[9px] text-text-muted">
                    {query.text ? query.text.slice(0, 60) : '(empty text)'} ·{' '}
                    {formatArchiveDate(query.updatedAt)}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-5 px-2xs text-[9px] text-action-danger"
                  onClick={() => void remove(query.id)}
                  aria-label={`Delete saved query ${query.name}`}
                  data-testid="archive-saved-query-delete"
                >
                  Delete
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
