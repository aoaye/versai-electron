import React from 'react'
import type {
  ArchiveSearchFacetBucket,
  ArchiveSearchFacets,
  ArchiveSourceKey
} from '../../../../shared/serviceArchive'
import { isArchiveSourceKey } from '../../../../shared/serviceArchive'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import { Button } from '../ui'
import { ARCHIVE_SOURCE_KEY_LABEL, archiveServiceTitle } from './labels'

export interface ArchiveFacetPanelProps {
  facets: ArchiveSearchFacets
  services: readonly ArchivedServiceSummary[]
  selectedSourceKeys: readonly ArchiveSourceKey[]
  onToggleSourceKey: (key: ArchiveSourceKey) => void
  onSelectService?: (serviceRunId: string) => void
}

function labelForServiceRun(
  bucket: ArchiveSearchFacetBucket,
  services: readonly ArchivedServiceSummary[]
): string {
  const summary = services.find((s) => s.serviceRunId === bucket.key)
  if (!summary) return bucket.key
  return archiveServiceTitle(summary)
}

export function ArchiveFacetPanel({
  facets,
  services,
  selectedSourceKeys,
  onToggleSourceKey,
  onSelectService
}: ArchiveFacetPanelProps): React.ReactElement | null {
  const hasSourceFacets = facets.sourceKey.length > 0
  const hasRunFacets = facets.serviceRunId.length > 0
  if (!hasSourceFacets && !hasRunFacets) return null

  return (
    <section
      className="flex min-h-0 flex-col gap-2xs border-t border-border-subtle pt-2xs"
      data-testid="archive-facets"
      aria-label="Search facets"
    >
      {hasSourceFacets ? (
        <div className="flex flex-col gap-[2px]">
          <span className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">
            Sources
          </span>
          <div className="flex flex-wrap gap-[4px]">
            {facets.sourceKey.map((bucket) => {
              if (!isArchiveSourceKey(bucket.key)) return null
              const isActive = selectedSourceKeys.includes(bucket.key)
              return (
                <Button
                  key={bucket.key}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onToggleSourceKey(bucket.key as ArchiveSourceKey)}
                  aria-pressed={isActive}
                  data-testid="archive-facet-source"
                  className={[
                    'flex h-auto items-center gap-[3px] rounded-sm border px-2xs py-[1px] text-[9px] font-semibold uppercase tracking-wide transition-colors',
                    isActive
                      ? 'border-action-primary/60 bg-action-primary/15 text-action-primary hover:bg-action-primary/15'
                      : 'border-border-subtle bg-background-elevated text-text-secondary hover:border-border-strong hover:bg-background-elevated'
                  ].join(' ')}
                >
                  <span>{ARCHIVE_SOURCE_KEY_LABEL[bucket.key as ArchiveSourceKey]}</span>
                  <span className="font-normal tabular-nums text-text-muted">{bucket.count}</span>
                </Button>
              )
            })}
          </div>
        </div>
      ) : null}
      {hasRunFacets ? (
        <div className="flex flex-col gap-[2px]">
          <span className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">
            Services
          </span>
          <div className="flex flex-wrap gap-[4px]">
            {facets.serviceRunId.slice(0, 8).map((bucket) => (
              <Button
                key={bucket.key}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onSelectService?.(bucket.key)}
                className="flex h-auto items-center gap-[3px] rounded-sm border border-border-subtle bg-background-elevated px-2xs py-[1px] text-[9px] font-normal text-text-secondary hover:border-border-strong hover:bg-background-elevated"
                aria-label={`Open ${labelForServiceRun(bucket, services)}`}
                data-testid="archive-facet-service"
              >
                <span className="max-w-[140px] truncate">
                  {labelForServiceRun(bucket, services)}
                </span>
                <span className="tabular-nums text-text-muted">{bucket.count}</span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
