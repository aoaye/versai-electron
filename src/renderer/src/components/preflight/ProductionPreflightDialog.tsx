import React from 'react'
import { Button, Modal } from '../ui'
import { useProductionPreflightStore } from '../../stores/productionPreflightStore'
import type { PreflightCheckResult } from '../../../../shared/preflight'

function severityClass(severity: PreflightCheckResult['severity']): string {
  switch (severity) {
    case 'ready':
      return 'text-text-secondary'
    case 'warning':
      return 'text-action-warning'
    case 'blocked_for_capability':
      return 'text-text-primary'
    case 'unavailable':
      return 'text-status-warning'
    default:
      return 'text-text-muted'
  }
}

/**
 * Production preflight before Start Service (VRS-182).
 * Non-blocking for Core Audience; records acknowledged warnings on the run freeze.
 */
export const ProductionPreflightDialog: React.FC = () => {
  const open = useProductionPreflightStore((s) => s.open)
  const report = useProductionPreflightStore((s) => s.report)
  const busy = useProductionPreflightStore((s) => s.busy)
  const pendingTitle = useProductionPreflightStore((s) => s.pendingTitle)
  const close = useProductionPreflightStore((s) => s.close)
  const confirmStart = useProductionPreflightStore((s) => s.confirmStart)
  const refresh = useProductionPreflightStore((s) => s.refresh)

  const isStartFlow = pendingTitle != null

  const warnings =
    report?.results.filter(
      (r) =>
        r.severity === 'warning' ||
        r.severity === 'unavailable' ||
        r.severity === 'blocked_for_capability'
    ) ?? []

  return (
    <Modal
      isOpen={open}
      onClose={() => close()}
      title="Production preflight"
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => close()}>
            {isStartFlow ? 'Cancel' : 'Close'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void refresh()}
            data-testid="production-preflight-refresh"
          >
            Refresh
          </Button>
          {isStartFlow ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busy || !report}
              data-testid="production-preflight-confirm"
              onClick={() => void confirmStart()}
            >
              {warnings.length > 0 ? 'Start with warnings' : 'Start Service'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-md text-sm text-text-secondary">
        <p className="text-xs text-text-muted">
          Checks configured professional outputs. Optional failures never block core Audience
          slides. Starting Service freezes allowed local capabilities for this run.
        </p>

        {report ? (
          <ul
            className="flex flex-col gap-2xs m-0 p-0 list-none"
            data-testid="production-preflight-results"
          >
            {report.results.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-[2px] border border-border-subtle rounded-md px-sm py-xs"
                data-preflight-id={r.id}
                data-preflight-severity={r.severity}
              >
                <span className={`text-xs font-semibold ${severityClass(r.severity)}`}>
                  {r.title}
                  <span className="ml-2xs font-medium opacity-70">({r.severity})</span>
                </span>
                <span className="text-[11px] text-text-muted">{r.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-text-muted">Collecting checks…</p>
        )}

        {report ? (
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-sm">
            <span className="text-xs font-semibold text-text-primary">Local recording</span>
            <p
              className="text-[11px] text-text-muted"
              data-testid="production-preflight-recording-policy"
            >
              Policy default: {report.recording.policyDefault ? 'record' : 'do not record'}.
              Retention {report.recording.retentionDays}d · Cap {report.recording.maxGb} GB. Use
              Start Recording from the header to begin capture — that flow keeps the per-run
              override (VRS-141).
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
