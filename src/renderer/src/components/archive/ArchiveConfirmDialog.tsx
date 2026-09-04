import React from 'react'
import { Button, Modal } from '../ui'
import type { ArchiveActionKind, ArchiveConfirmation } from '../../stores/archiveStore'

export interface ArchiveConfirmDialogProps {
  pending: ArchiveConfirmation | null
  onCancel: () => void
  onConfirm: () => void
}

const TITLES: Record<ArchiveActionKind, string> = {
  delete: 'Delete archived data?',
  'export-md': 'Export notes as Markdown?',
  'export-json': 'Export notes as JSON?',
  reindex: 'Reindex archive sources?',
  'export-collection-self-contained': 'Include private source text in export?',
  'maintenance-full-rebuild': 'Rebuild the entire archive index?',
  'maintenance-compact': 'Compact archive storage?'
}

function describe(pending: ArchiveConfirmation): React.ReactNode {
  switch (pending.kind) {
    case 'delete':
      return (
        <>
          <p>
            This permanently deletes transcript segments and derived analysis for
            <span className="font-semibold text-text-primary"> {pending.runLabel}</span> (run id
            <span className="tabular-nums"> {pending.serviceRunId}</span>).
          </p>
          <p className="mt-xs text-[10px] text-text-muted">
            Preview and Live are not affected. This cannot be undone.
          </p>
        </>
      )
    case 'export-md':
    case 'export-json': {
      const format = pending.kind === 'export-md' ? 'Markdown (.md)' : 'JSON (.json)'
      return (
        <p>
          Export accepted / current notes for
          <span className="font-semibold text-text-primary"> {pending.runLabel}</span> as {format}?
        </p>
      )
    }
    case 'reindex': {
      const scope =
        pending.sourceKeys && pending.sourceKeys.length > 0
          ? pending.sourceKeys.join(', ')
          : 'all sources'
      return (
        <p>
          Enqueue archive reindex ({scope}) for
          <span className="font-semibold text-text-primary"> {pending.runLabel}</span>? Existing
          entries stay searchable while the job runs.
        </p>
      )
    }
    case 'export-collection-self-contained': {
      const format = pending.exportFormat === 'markdown' ? 'Markdown' : 'JSON'
      return (
        <>
          <p>
            Include resolved private source text in the {format} export of
            <span className="font-semibold text-text-primary"> {pending.collectionName}</span>?
          </p>
          <p className="mt-xs text-[10px] text-text-muted">
            Reference-only exports never carry private transcript text. Self-contained exports embed
            source text for items whose archive allows export. The scope is recorded in the
            manifest. Exports are always local — nothing is uploaded.
          </p>
        </>
      )
    }
    case 'maintenance-full-rebuild':
      return (
        <>
          <p>
            Rebuild the entire archive index from canonical retained records. The prior generation
            stays searchable until each new generation activates.
          </p>
          <p className="mt-xs text-[10px] text-text-muted">
            Deleted / tombstoned services are never reindexed — their source text is gone. Live and
            Preview are not affected. This can take several minutes on large archives.
          </p>
        </>
      )
    case 'maintenance-compact':
      return (
        <>
          <p>Run VACUUM to reclaim SQLite freelist space and truncate the WAL.</p>
          <p className="mt-xs text-[10px] text-text-muted">
            VersAI cannot guarantee physical erasure. Freelist pages, WAL contents, filesystem
            residuals, and earlier <span className="tabular-nums">.versai</span> backups may still
            hold deleted rows. The audit report documents each residual.
          </p>
        </>
      )
    default:
      return null
  }
}

export function ArchiveConfirmDialog({
  pending,
  onCancel,
  onConfirm
}: ArchiveConfirmDialogProps): React.ReactElement | null {
  if (!pending) return null
  const dangerous = pending.kind === 'delete'
  return (
    <Modal
      isOpen
      onClose={onCancel}
      title={TITLES[pending.kind]}
      size="sm"
      footer={
        <div className="flex w-full items-center justify-end gap-sm">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant={dangerous ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            data-testid="archive-confirm-submit"
          >
            {pending.kind === 'delete'
              ? 'Delete'
              : pending.kind === 'reindex'
                ? 'Enqueue'
                : pending.kind === 'export-collection-self-contained'
                  ? 'Export with private text'
                  : pending.kind === 'maintenance-full-rebuild'
                    ? 'Rebuild'
                    : pending.kind === 'maintenance-compact'
                      ? 'Compact'
                      : 'Export'}
          </Button>
        </div>
      }
    >
      <div
        className="text-sm text-text-secondary"
        data-testid="archive-confirm-dialog"
        data-kind={pending.kind}
      >
        {describe(pending)}
      </div>
    </Modal>
  )
}
