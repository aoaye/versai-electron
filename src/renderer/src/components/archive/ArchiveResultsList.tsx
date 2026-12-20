import { useDiagnosticsMode } from '../../hooks/useDiagnosticsMode'
import React, { useMemo } from 'react'
import { VirtualList, type RowComponentProps } from '../ui/VirtualList'
import type {
  ArchivedServiceSummary,
  ArchiveSearchHit,
  ArchiveSourceKey
} from '../../../../shared/serviceArchive'
import { isArchiveSourceKey } from '../../../../shared/serviceArchive'
import { ARCHIVE_SOURCE_KEY_LABEL, archiveServiceTitle } from './labels'
import { Button } from '../ui'

export interface ArchiveResultsListProps {
  hits: readonly ArchiveSearchHit[]
  loading: boolean
  appending: boolean
  error: string | null
  hasNextPage: boolean
  selectedChunkId: string | null
  services: readonly ArchivedServiceSummary[]
  onSelectHit: (chunkId: string) => void
  onLoadMore: () => void
}

interface RowProps {
  hits: readonly ArchiveSearchHit[]
  selectedChunkId: string | null
  services: readonly ArchivedServiceSummary[]
  onSelectHit: (chunkId: string) => void
}

const ROW_HEIGHT = 88

function renderSnippet(
  snippet: string,
  spans: readonly { start: number; end: number }[] | undefined
): React.ReactNode {
  if (!spans || spans.length === 0) return snippet
  const parts: React.ReactNode[] = []
  let cursor = 0
  const ordered = [...spans].sort((a, b) => a.start - b.start)
  for (const span of ordered) {
    const start = Math.max(cursor, span.start)
    const end = Math.min(snippet.length, span.end)
    if (end <= start) continue
    if (start > cursor) {
      parts.push(snippet.slice(cursor, start))
    }
    parts.push(
      <mark
        key={`${start}-${end}`}
        className="rounded-[2px] bg-action-primary/25 px-[1px] text-text-primary"
      >
        {snippet.slice(start, end)}
      </mark>
    )
    cursor = end
  }
  if (cursor < snippet.length) parts.push(snippet.slice(cursor))
  return parts
}

function ArchiveResultRow({
  index,
  style,
  hits,
  selectedChunkId,
  services,
  onSelectHit
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const diagnostics = useDiagnosticsMode()
  const hit = hits[index]
  if (!hit) return null
  const service = services.find((s) => s.serviceRunId === hit.serviceRunId)
  const sourceKey = isArchiveSourceKey(hit.sourceKey)
    ? ARCHIVE_SOURCE_KEY_LABEL[hit.sourceKey as ArchiveSourceKey]
    : hit.sourceKey
  const runTitle = service ? archiveServiceTitle(service) : hit.serviceRunId
  const isSelected = selectedChunkId === hit.chunkId
  return (
    <div style={style} className="px-2xs">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onSelectHit(hit.chunkId)}
        role="option"
        aria-selected={isSelected}
        data-testid="archive-result-row"
        data-chunk-id={hit.chunkId}
        className={[
          'group flex h-auto w-full flex-col items-stretch gap-[2px] rounded-md border px-xs py-2xs text-left transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary/70',
          isSelected
            ? 'border-action-primary/60 bg-action-primary/10 text-text-primary hover:bg-action-primary/10'
            : 'border-border-subtle bg-background-elevated/40 text-text-secondary hover:border-border-strong hover:bg-background-elevated'
        ].join(' ')}
      >
        <div className="flex items-center justify-between gap-xs">
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-text-primary">
            {runTitle}
          </span>
          <span
            className="shrink-0 rounded-sm bg-background-secondary px-[6px] py-[1px] text-[8px] font-bold uppercase tracking-wide text-text-muted"
            aria-label={`Source: ${sourceKey}`}
          >
            {sourceKey}
          </span>
        </div>
        <p className="line-clamp-2 text-[10px] font-normal leading-snug text-text-secondary">
          {renderSnippet(hit.snippet, hit.matchedSpans)}
        </p>
        {diagnostics && (
          <div className="flex items-center justify-between text-[9px] font-normal text-text-muted">
            <span>Score: {hit.score.toFixed(3)}</span>
            {hit.postFilterPartial ? (
              <span className="text-action-warning">Post-filtered</span>
            ) : null}
          </div>
        )}
      </Button>
    </div>
  )
}

export function ArchiveResultsList({
  hits,
  loading,
  appending,
  error,
  hasNextPage,
  selectedChunkId,
  services,
  onSelectHit,
  onLoadMore
}: ArchiveResultsListProps): React.ReactElement {
  const rowProps = useMemo(
    () => ({ hits, selectedChunkId, services, onSelectHit }),
    [hits, selectedChunkId, services, onSelectHit]
  )
  if (loading) {
    return (
      <p
        className="p-md text-[10px] text-text-muted"
        role="status"
        data-testid="archive-results-loading"
      >
        Searching archive…
      </p>
    )
  }
  if (error) {
    return (
      <p
        className="p-md text-[10px] text-action-danger"
        role="alert"
        data-testid="archive-results-error"
      >
        {error}
      </p>
    )
  }
  if (hits.length === 0) {
    return (
      <p className="p-md text-[10px] text-text-muted" data-testid="archive-results-empty">
        No matches. Type a query, or select filters to narrow the archive.
      </p>
    )
  }
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      role="listbox"
      aria-label="Archive search results"
      data-testid="archive-results-list"
    >
      <div className="flex min-h-0 flex-1">
        <VirtualList
          rowCount={hits.length}
          rowHeight={ROW_HEIGHT}
          defaultHeight={360}
          rowProps={rowProps}
          rowComponent={ArchiveResultRow}
        />
      </div>
      {hasNextPage ? (
        <div className="shrink-0 border-t border-border-subtle p-2xs text-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 text-[10px]"
            disabled={appending}
            onClick={onLoadMore}
            data-testid="archive-results-load-more"
            aria-label="Load more archive results"
          >
            {appending ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
