import React from 'react'
import { DotsThree } from '@phosphor-icons/react'
import { Button, Dropdown, type DropdownItem } from '../ui'
import type { ArchiveIndexChrome } from '../../stores/archiveStore'
import { ARCHIVE_ERASE_LIMITATION_MESSAGES } from '../../../../shared/serviceArchive'

export interface ArchiveIndexStatusProps {
  chrome: ArchiveIndexChrome
  onReconcile?: () => void
  onRunAudit?: () => void
  onRunRebuild?: () => void
  onRunCompact?: () => void
  onCancelMaintenance?: (requestId: string) => void
}

function partialLabel(chrome: ArchiveIndexChrome): string | null {
  const partial = chrome.partial
  if (!partial) return null
  const notes: string[] = []
  if (partial.semantic) notes.push(`semantic: ${partial.semanticOutcome}`)
  if (partial.exactMatrixSkipped) notes.push('exact matrix skipped')
  if (partial.postFiltered) notes.push('post-filtered')
  return notes.length > 0 ? notes.join(' · ') : null
}

function auditSummary(chrome: ArchiveIndexChrome): string | null {
  const audit = chrome.auditReport
  if (!audit) return null
  const t = audit.totals
  const parts = [`${t.archivedServices} archives`, `${t.chunks} chunks`, `${t.ftsRows} fts`]
  if (t.missingServices > 0) parts.push(`missing ${t.missingServices}`)
  if (t.staleChunks > 0) parts.push(`stale ${t.staleChunks}`)
  if (t.orphanChunks > 0) parts.push(`orphan ${t.orphanChunks}`)
  if (t.corruptChunks > 0) parts.push(`corrupt ${t.corruptChunks}`)
  if (t.futureVersionChunks > 0) parts.push(`future-version ${t.futureVersionChunks}`)
  return parts.join(' · ')
}

function maintenanceLabel(chrome: ArchiveIndexChrome): string | null {
  const record = chrome.maintenance
  if (!record) return null
  const progress = record.progress
  const detail =
    progress.totalRuns > 0
      ? ` — ${progress.processedRuns}/${progress.totalRuns} runs, ${progress.processedSources}/${progress.totalSources} sources`
      : ''
  return `${record.kind} — ${record.status}${detail}`
}

export function ArchiveIndexStatus({
  chrome,
  onReconcile,
  onRunAudit,
  onRunRebuild,
  onRunCompact,
  onCancelMaintenance
}: ArchiveIndexStatusProps): React.ReactElement {
  const jobs = chrome.jobs
  const running = jobs.filter((j) => j.status === 'running' || j.status === 'pending').length
  const paused = jobs.filter((j) => j.status === 'paused').length
  const failed = jobs.filter((j) => j.status === 'failed').length
  const partial = partialLabel(chrome)
  const audit = auditSummary(chrome)
  const maint = maintenanceLabel(chrome)
  const cancelId =
    chrome.maintenance &&
    (chrome.maintenance.status === 'running' || chrome.maintenance.status === 'paused')
      ? chrome.maintenance.requestId
      : null
  const compact = chrome.maintenance?.compactResult ?? null
  const limitations = chrome.maintenance?.limitations ?? chrome.auditReport?.limitations ?? null
  const maintenanceItems: DropdownItem[] = []
  if (onReconcile) {
    maintenanceItems.push({
      id: 'reconcile',
      label: 'Reconcile index',
      onClick: onReconcile
    })
  }
  if (onRunAudit) {
    maintenanceItems.push({
      id: 'audit',
      label: chrome.auditRunning ? 'Auditing…' : 'Run integrity audit',
      onClick: onRunAudit,
      disabled: chrome.auditRunning
    })
  }
  if (onRunRebuild) {
    maintenanceItems.push({
      id: 'rebuild',
      label: chrome.maintenanceInFlight ? 'Rebuild running…' : 'Full archive rebuild',
      onClick: onRunRebuild,
      disabled: chrome.maintenanceInFlight,
      separatorBefore: maintenanceItems.length > 0
    })
  }
  if (onRunCompact) {
    maintenanceItems.push({
      id: 'compact',
      label: 'Compact storage',
      onClick: onRunCompact,
      disabled: chrome.maintenanceInFlight
    })
  }

  return (
    <div
      className="flex flex-col gap-2xs border-t border-border-subtle px-2xs py-2xs text-[9px] text-text-muted"
      data-testid="archive-index-status"
      aria-label="Archive index status"
    >
      <div className="flex flex-wrap items-center gap-xs">
        <span className="font-semibold uppercase tracking-wide">Index</span>
        <span>
          Gen: <span className="tabular-nums">{chrome.generationId ?? '—'}</span>
        </span>
        <span>Model: {chrome.modelId ?? '—'}</span>
        <span>Profile: {chrome.profileVersion || '—'}</span>
        {partial ? <span className="text-action-warning">{partial}</span> : null}
        <span>
          Jobs — running {running} · paused {paused} · failed {failed}
        </span>
        {cancelId && onCancelMaintenance ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onCancelMaintenance(cancelId)}
            className="h-auto rounded-sm border border-border-strong px-2xs py-[1px] text-[9px] font-semibold uppercase tracking-wide text-action-warning hover:border-action-warning hover:bg-transparent"
            aria-label="Cancel archive maintenance"
            data-testid="archive-maintenance-cancel"
          >
            Cancel
          </Button>
        ) : null}
        {maintenanceItems.length > 0 ? (
          <div className="ml-auto">
            <Dropdown
              align="right"
              items={maintenanceItems}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 rounded-sm border border-border-subtle text-text-secondary hover:border-border-strong hover:bg-transparent"
                  aria-label="Index maintenance actions"
                  title="Index maintenance actions"
                  data-testid="archive-maintenance-menu"
                >
                  <DotsThree size={14} weight="bold" />
                </Button>
              }
            />
          </div>
        ) : null}
      </div>
      {audit ? (
        <div data-testid="archive-audit-summary">
          <span className="font-semibold uppercase tracking-wide">Audit</span> <span>{audit}</span>
        </div>
      ) : null}
      {maint ? (
        <div data-testid="archive-maintenance-summary">
          <span className="font-semibold uppercase tracking-wide">Maintenance</span>{' '}
          <span>{maint}</span>
        </div>
      ) : null}
      {compact ? (
        <div data-testid="archive-compact-result">
          <span className="font-semibold uppercase tracking-wide">Compact</span>{' '}
          <span>
            vacuum {compact.vacuumRan ? 'ran' : 'skipped'} · Δbytes {compact.bytesReclaimed} · wal{' '}
            {compact.walCheckpointed ?? 'n/a'}
          </span>
        </div>
      ) : null}
      {limitations && limitations.length > 0 ? (
        <div data-testid="archive-erase-limitations" className="text-[9px] text-text-muted">
          <span className="font-semibold uppercase tracking-wide">Limits</span>{' '}
          <ul className="ml-md list-disc">
            {limitations.map((l) => (
              <li key={l.code}>{l.summary || ARCHIVE_ERASE_LIMITATION_MESSAGES[l.code]}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
