import React from 'react'
import { Button, Dialog } from '../../ui'
import type { ExportDegradationReport } from '../../../../../shared/songModel'

export interface SongExportDegradationDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  report: ExportDegradationReport | null
  targetName: string
}

export const SongExportDegradationDialog: React.FC<SongExportDegradationDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  report,
  targetName
}) => {
  const items = report?.items ?? []
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Export warning"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Export anyway
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm py-xs">
        <p className="text-xs text-text-secondary leading-relaxed">
          Exporting to <span className="font-semibold text-text-primary">{targetName}</span> will
          drop or approximate the features below because the target format cannot represent them.
        </p>
        {items.length === 0 ? (
          <p className="text-[11px] text-text-muted italic">
            No degradations detected — safe to export.
          </p>
        ) : (
          <ul className="flex flex-col gap-2xs">
            {items.slice(0, 30).map((item, idx) => (
              <li key={idx} className="text-[11px] text-text-secondary leading-snug">
                <span className="font-mono text-amber-500 font-semibold">{item.feature}</span>
                <span className="text-text-muted"> — {item.reason}</span>
              </li>
            ))}
            {items.length > 30 ? (
              <li className="text-[11px] text-text-muted italic">…and {items.length - 30} more</li>
            ) : null}
          </ul>
        )}
      </div>
    </Dialog>
  )
}
