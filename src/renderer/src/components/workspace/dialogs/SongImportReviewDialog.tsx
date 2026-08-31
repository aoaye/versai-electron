import React from 'react'
import { Button, Dialog } from '../../ui'
import type { ImportCapabilityReport, ImportReportItem } from '../../../../../shared/songModel'

export interface SongImportReviewDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  reports: ImportCapabilityReport[]
  songCount: number
}

const STATUS_STYLES: Record<ImportReportItem['status'], { label: string; className: string }> = {
  retained: { label: 'Retained', className: 'text-emerald-500' },
  normalized: { label: 'Normalized', className: 'text-sky-500' },
  unsupported: { label: 'Unsupported', className: 'text-amber-500' },
  discarded: { label: 'Discarded', className: 'text-rose-500' }
}

function ReportSection({
  label,
  items,
  variant
}: {
  label: string
  items: ImportReportItem[]
  variant: ImportReportItem['status']
}): React.ReactElement | null {
  if (items.length === 0) return null
  const style = STATUS_STYLES[variant]
  return (
    <div className="flex flex-col gap-2xs">
      <span className={`text-[10px] font-bold uppercase tracking-wider ${style.className}`}>
        {label} ({items.length})
      </span>
      <ul className="flex flex-col gap-3xs">
        {items.slice(0, 20).map((item, idx) => (
          <li key={idx} className="text-[11px] text-text-secondary leading-snug">
            <span className="font-mono text-text-primary">{item.field}</span>
            {item.reason ? <span className="text-text-muted"> — {item.reason}</span> : null}
            {typeof item.line === 'number' ? (
              <span className="text-text-muted/60"> (line {item.line})</span>
            ) : null}
          </li>
        ))}
        {items.length > 20 ? (
          <li className="text-[11px] text-text-muted italic">…and {items.length - 20} more</li>
        ) : null}
      </ul>
    </div>
  )
}

export const SongImportReviewDialog: React.FC<SongImportReviewDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  reports,
  songCount
}) => {
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Review import"
      size="lg"
      footer={
        <>
          <div className="text-[10px] text-text-muted">
            {songCount} song{songCount === 1 ? '' : 's'} · {reports.length} file
            {reports.length === 1 ? '' : 's'}
          </div>
          <div className="flex gap-sm ml-auto">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onConfirm}>
              Import
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-md py-xs">
        <p className="text-xs text-text-secondary leading-relaxed">
          Review how each source file maps onto the canonical song model. Items marked{' '}
          <span className="text-emerald-500 font-semibold">Retained</span> round-trip cleanly.{' '}
          <span className="text-amber-500 font-semibold">Unsupported</span> and{' '}
          <span className="text-rose-500 font-semibold">Discarded</span> items are lost on import.
        </p>
        {reports.map((report, ri) => (
          <div
            key={ri}
            className="rounded-md border border-border-subtle bg-background-field/40 p-sm flex flex-col gap-sm"
          >
            <div className="flex items-baseline gap-xs">
              <span className="text-xs font-bold text-text-primary">{report.sourceFileName}</span>
              <span className="text-[10px] uppercase tracking-wider text-text-muted">
                {report.format}
              </span>
            </div>
            <ReportSection label="Retained" items={report.retained} variant="retained" />
            <ReportSection label="Normalized" items={report.normalized} variant="normalized" />
            <ReportSection label="Unsupported" items={report.unsupported} variant="unsupported" />
            <ReportSection label="Discarded" items={report.discarded} variant="discarded" />
            {report.items.length === 0 ? (
              <p className="text-[11px] text-text-muted italic">
                No mappings recorded — content imported as-is.
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </Dialog>
  )
}
