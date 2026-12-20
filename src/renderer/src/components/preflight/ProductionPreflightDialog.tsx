import React, { useState } from 'react'
import { Badge, Button, InfoTooltip, Modal } from '../ui'
import { useProductionPreflightStore } from '../../stores/productionPreflightStore'
import type { PreflightCheckResult } from '../../../../shared/preflight'

function statusBadge(severity: PreflightCheckResult['severity']): {
  label: string
  variant: 'success' | 'warning' | 'danger' | 'neutral'
  dotClass: string
} {
  switch (severity) {
    case 'ready':
      return { label: 'Ready', variant: 'success', dotClass: 'bg-action-success' }
    case 'warning':
      return { label: 'Warning', variant: 'warning', dotClass: 'bg-action-warning' }
    case 'blocked_for_capability':
      return { label: 'Blocked', variant: 'danger', dotClass: 'bg-action-danger' }
    case 'unavailable':
      return { label: 'Unavailable', variant: 'danger', dotClass: 'bg-action-danger' }
    default:
      return { label: 'Unknown', variant: 'neutral', dotClass: 'bg-text-muted' }
  }
}

/**
 * Production preflight before Start Service.
 * Non-blocking for Core Audience; records acknowledged warnings on the run freeze.
 */
export const ProductionPreflightDialog: React.FC<{ onCheckPlan?: () => void }> = ({
  onCheckPlan
}) => {
  const open = useProductionPreflightStore((s) => s.open)
  const report = useProductionPreflightStore((s) => s.report)
  const busy = useProductionPreflightStore((s) => s.busy)
  const pendingTitle = useProductionPreflightStore((s) => s.pendingTitle)
  const close = useProductionPreflightStore((s) => s.close)
  const confirmStart = useProductionPreflightStore((s) => s.confirmStart)
  const refresh = useProductionPreflightStore((s) => s.refresh)

  const [detailsOpen, setDetailsOpen] = useState(false)

  const handleClose = (): void => {
    setDetailsOpen(false)
    close()
  }

  const isStartFlow = pendingTitle != null

  const readyCount = report?.results.filter((r) => r.severity === 'ready').length ?? 0
  const warningCount = report?.results.filter((r) => r.severity === 'warning').length ?? 0
  const attentionCount =
    report?.results.filter(
      (r) => r.severity === 'unavailable' || r.severity === 'blocked_for_capability'
    ).length ?? 0
  const hasWarnings = warningCount + attentionCount > 0

  return (
    <Modal
      isOpen={open}
      onClose={handleClose}
      title="Production preflight"
      size="md"
      footer={
        <>
          {!isStartFlow && onCheckPlan && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                handleClose()
                onCheckPlan()
              }}
            >
              Check plan
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={handleClose}>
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
              {hasWarnings ? 'Start with warnings' : 'Start Service'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-md text-sm text-text-secondary">
        {report ? (
          <>
            <div
              data-testid="production-preflight-summary"
              className="flex flex-wrap items-center justify-between gap-xs rounded-md border border-border-subtle bg-background-secondary/50 px-sm py-xs"
            >
              <span className="text-xs font-semibold text-text-primary">
                {hasWarnings
                  ? `Core slides ready · ${warningCount + attentionCount} optional check(s) need attention`
                  : 'All checks ready to start'}
              </span>
              <div className="flex items-center gap-2xs">
                <span className="rounded-pill border border-action-success/30 bg-action-success/10 px-xs py-[1px] text-[10px] font-semibold text-action-success tabular-nums">
                  {readyCount} Ready
                </span>
                {warningCount > 0 ? (
                  <span className="rounded-pill border border-action-warning/30 bg-action-warning/10 px-xs py-[1px] text-[10px] font-semibold text-action-warning tabular-nums">
                    {warningCount} Warning
                  </span>
                ) : null}
                {attentionCount > 0 ? (
                  <span className="rounded-pill border border-action-danger/30 bg-action-danger/10 px-xs py-[1px] text-[10px] font-semibold text-action-danger tabular-nums">
                    {attentionCount} Attention
                  </span>
                ) : null}
              </div>
            </div>

            <ul
              className="flex flex-col gap-2xs m-0 p-0 list-none"
              data-testid="production-preflight-results"
            >
              {report.results.map((r) => {
                const badge = statusBadge(r.severity)
                return (
                  <li
                    key={r.id}
                    className="flex flex-col gap-[3px] border border-border-subtle rounded-md px-sm py-1.5"
                    data-preflight-id={r.id}
                    data-preflight-severity={r.severity}
                  >
                    <div className="flex items-center justify-between gap-sm">
                      <div className="flex items-center gap-xs min-w-0">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${badge.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-text-primary truncate">
                          {r.title}
                        </span>
                        <InfoTooltip content={r.detail} label={`${r.title} details`} />
                      </div>
                      <Badge variant={badge.variant} className="shrink-0">
                        {badge.label}
                      </Badge>
                    </div>
                    {detailsOpen ? (
                      <span className="text-[11px] text-text-muted pl-4">{r.detail}</span>
                    ) : null}
                  </li>
                )
              })}
            </ul>

            <div className="flex items-center justify-between border-t border-border-subtle pt-xs">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-xs text-[11px] text-text-secondary"
                aria-expanded={detailsOpen}
                data-testid="production-preflight-details-toggle"
                onClick={() => setDetailsOpen((v) => !v)}
              >
                {detailsOpen ? 'Hide details' : 'Show details'}
              </Button>
            </div>

            {detailsOpen ? (
              <div
                className="flex flex-col gap-2xs rounded-md bg-background-secondary/40 p-xs text-[11px] text-text-muted"
                data-testid="production-preflight-recording-policy"
              >
                <span className="font-semibold text-text-primary">Local recording</span>
                <p className="m-0">
                  Policy default: {report.recording.policyDefault ? 'record' : 'do not record'}.
                  Retention {report.recording.retentionDays}d · Cap {report.recording.maxGb} GB. Use
                  Start Recording from the header for per-run recording control.
                </p>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-text-muted">Collecting checks…</p>
        )}
      </div>
    </Modal>
  )
}
