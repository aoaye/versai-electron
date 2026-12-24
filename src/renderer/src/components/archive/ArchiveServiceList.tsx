import React from 'react'
import type { ArchiveContextMatch } from '../../../../shared/serviceArchive/contextMatches'
import { formatElapsedMs } from '../../../../shared/timeFormat'
import { Button } from '../ui'
import { VirtualList, type RowComponentProps } from '../ui/VirtualList'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import { archiveServiceSecondary, archiveServiceTitle } from './labels'

interface RowProps {
  services: readonly ArchivedServiceSummary[]
  selectedServiceRunId: string | null
  onSelect: (serviceRunId: string, match?: ArchiveContextMatch) => void
  snippetsByRunId?: ReadonlyMap<string, string>
  matches: ReadonlyMap<string, readonly ArchiveContextMatch[]>
}

export interface ArchiveServiceListProps extends RowProps {
  loading: boolean
  error: string | null
  filtered: boolean
  searchStatus: string | null
}

const ROW_HEIGHT = 68
const MATCH_HEIGHT = 32

function rowHeight(index: number, { services, matches }: RowProps): number {
  const runId = services[index]?.serviceRunId
  return ROW_HEIGHT + MATCH_HEIGHT * (runId ? (matches.get(runId)?.length ?? 0) : 0)
}

function ArchiveServiceRow({
  index,
  style,
  services,
  selectedServiceRunId,
  onSelect,
  matches,
  snippetsByRunId
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const service = services[index]
  if (!service) return null
  const isSelected = selectedServiceRunId === service.serviceRunId
  const snippet = snippetsByRunId?.get(service.serviceRunId)
  const secondary = archiveServiceSecondary(service)
  return (
    <div style={style} className="px-2xs py-[2px]">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={isSelected}
        data-testid="archive-service-row"
        data-service-run-id={service.serviceRunId}
        onClick={() => onSelect(service.serviceRunId)}
        className={[
          'group flex h-[64px] w-full flex-col items-start justify-center gap-[3px] rounded-md border px-xs py-2xs text-left transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary/70',
          isSelected
            ? 'border-action-primary/60 bg-action-primary/10 text-text-primary hover:bg-action-primary/10'
            : 'border-transparent bg-transparent text-text-secondary hover:border-border-subtle hover:bg-background-elevated/80'
        ].join(' ')}
      >
        <div className="flex w-full items-center justify-between gap-xs">
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-primary">
            {archiveServiceTitle(service)}
          </span>
          {service.series && (
            <span className="shrink-0 truncate max-w-[90px] rounded-full bg-background-secondary px-2 py-[1px] text-[9px] font-medium text-text-secondary">
              {service.series}
            </span>
          )}
        </div>
        <span className="text-[10px] font-normal text-text-muted">{secondary || '—'}</span>
        {snippet && (
          <span className="w-full truncate text-[9px] font-normal text-text-secondary/90">
            {snippet}
          </span>
        )}
      </Button>
      {matches.get(service.serviceRunId)?.map((match, i) => {
        const us = match.startServiceUs
        const label = `${match.kind} · ${match.label}`
        const time = us == null ? null : formatElapsedMs(us / 1000)
        return (
          <div
            key={i}
            className="flex h-8 items-center gap-1 px-xs text-[11px] text-text-secondary"
            data-testid="archive-context-match"
            data-service-run-id={service.serviceRunId}
          >
            <span className="min-w-0 flex-1 truncate first-letter:uppercase" title={label}>
              {label}
            </span>
            {us != null && (
              <Button
                variant="ghost"
                size="xs"
                className="shrink-0 px-1 text-[11px] text-action-primary"
                data-testid="archive-context-jump"
                title={`Jump to ${time} from the start of the service`}
                aria-label={`Jump to ${label} at ${time} in ${archiveServiceTitle(service)}`}
                onClick={() => onSelect(service.serviceRunId, match)}
              >
                Jump {time}
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function ArchiveServiceList({
  services,
  loading,
  error,
  selectedServiceRunId,
  onSelect,
  filtered,
  searchStatus,
  matches,
  snippetsByRunId
}: ArchiveServiceListProps): React.ReactElement {
  if (loading) {
    return (
      <p
        className="p-md text-[11px] text-text-muted"
        role="status"
        data-testid="archive-service-list-loading"
      >
        Loading past services…
      </p>
    )
  }
  if (error) {
    return (
      <p
        className="p-md text-[11px] text-action-danger"
        role="alert"
        data-testid="archive-service-list-error"
      >
        {error}
      </p>
    )
  }
  if (services.length === 0) {
    return (
      <p
        role="status"
        className="p-md text-[11px] text-text-muted"
        data-testid="archive-service-list-empty"
      >
        {searchStatus ??
          (filtered
            ? 'No matching services.'
            : 'No past services yet. Finished services appear here automatically.')}
      </p>
    )
  }
  return (
    <div
      className="flex min-h-0 flex-1"
      role="group"
      aria-label="Past services"
      data-testid="archive-service-list"
    >
      <VirtualList
        className="flex-1"
        rowCount={services.length}
        rowHeight={rowHeight}
        overscanCount={6}
        rowComponent={ArchiveServiceRow}
        rowProps={{ services, selectedServiceRunId, onSelect, snippetsByRunId, matches }}
      />
    </div>
  )
}
