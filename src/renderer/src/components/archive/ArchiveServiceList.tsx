import React from 'react'
import { Button } from '../ui'
import { VirtualList, type RowComponentProps } from '../ui/VirtualList'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import { ARCHIVE_LIFECYCLE_LABEL, archiveServiceSecondary, archiveServiceTitle } from './labels'

export interface ArchiveServiceListProps {
  services: readonly ArchivedServiceSummary[]
  loading: boolean
  error: string | null
  selectedServiceRunId: string | null
  onSelect: (serviceRunId: string) => void
}

interface RowProps {
  services: readonly ArchivedServiceSummary[]
  selectedServiceRunId: string | null
  onSelect: (serviceRunId: string) => void
}

const ROW_HEIGHT = 64

function ArchiveServiceRow({
  index,
  style,
  services,
  selectedServiceRunId,
  onSelect
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const service = services[index]
  if (!service) return null
  const isSelected = selectedServiceRunId === service.serviceRunId
  const lifecycleLabel = ARCHIVE_LIFECYCLE_LABEL[service.lifecycleState]
  const isTombstoned =
    service.lifecycleState === 'TOMBSTONED' || service.lifecycleState === 'DELETED'
  return (
    <div style={style} className="px-2xs">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        role="option"
        aria-selected={isSelected}
        data-testid="archive-service-row"
        data-service-run-id={service.serviceRunId}
        onClick={() => onSelect(service.serviceRunId)}
        className={[
          'group flex h-auto w-full flex-col items-start gap-[2px] rounded-md border px-xs py-2xs text-left transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary/70',
          isSelected
            ? 'border-action-primary/60 bg-action-primary/10 text-text-primary hover:bg-action-primary/10'
            : 'border-border-subtle bg-background-elevated/40 text-text-secondary hover:border-border-strong hover:bg-background-elevated'
        ].join(' ')}
      >
        <div className="flex w-full items-center justify-between gap-xs">
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-text-primary">
            {archiveServiceTitle(service)}
          </span>
          <span
            className={[
              'shrink-0 rounded-sm px-[6px] py-[1px] text-[8px] font-bold uppercase tracking-wide',
              isTombstoned
                ? 'bg-action-danger/15 text-action-danger'
                : 'bg-background-secondary text-text-muted'
            ].join(' ')}
            title={`Lifecycle: ${lifecycleLabel}`}
            aria-label={`Lifecycle: ${lifecycleLabel}`}
          >
            {lifecycleLabel}
          </span>
        </div>
        <span className="text-[9px] font-normal text-text-muted">
          {archiveServiceSecondary(service)}
        </span>
      </Button>
    </div>
  )
}

export function ArchiveServiceList({
  services,
  loading,
  error,
  selectedServiceRunId,
  onSelect
}: ArchiveServiceListProps): React.ReactElement {
  if (loading) {
    return (
      <p
        className="p-md text-[10px] text-text-muted"
        role="status"
        data-testid="archive-service-list-loading"
      >
        Loading archived services…
      </p>
    )
  }
  if (error) {
    return (
      <p
        className="p-md text-[10px] text-action-danger"
        role="alert"
        data-testid="archive-service-list-error"
      >
        {error}
      </p>
    )
  }
  if (services.length === 0) {
    return (
      <p className="p-md text-[10px] text-text-muted" data-testid="archive-service-list-empty">
        No archived services yet. Retained runs appear here after a service ends with a saved
        transcript.
      </p>
    )
  }
  return (
    <div
      className="flex min-h-0 flex-1"
      role="listbox"
      aria-label="Archived services"
      data-testid="archive-service-list"
    >
      <VirtualList
        rowCount={services.length}
        rowHeight={ROW_HEIGHT}
        defaultHeight={320}
        rowProps={{ services, selectedServiceRunId, onSelect }}
        rowComponent={ArchiveServiceRow}
      />
    </div>
  )
}
