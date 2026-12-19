import React, { useCallback, useEffect, useState } from 'react'
import { Button, useToast } from '../../ui'
import type { DiagnosticStatus, DiagnosticCheckLevel } from '../../../../../shared/diagnostics'
import { exportDiagnostics, openLogsFolder } from '../../../diagnostics/log'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'

export interface DiagnosticsSectionProps {
  matchingIds: Set<string> | null
  /** When true, refresh status on mount / when hub opens. */
  isActive: boolean
}

export const DiagnosticsSection: React.FC<DiagnosticsSectionProps> = ({
  matchingIds,
  isActive
}) => {
  const { toast } = useToast()
  const [diagnosticStatus, setDiagnosticStatus] = useState<DiagnosticStatus | null>(null)
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false)
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)

  const refreshDiagnostics = useCallback(async () => {
    setDiagnosticsBusy(true)
    try {
      const res = await window.api.diagnostics.status()
      if (res.success && res.data) {
        setDiagnosticStatus(res.data)
      } else if (res.error?.message) {
        toast(`Status check failed: ${res.error.message}`, 'danger')
      }
    } finally {
      setDiagnosticsBusy(false)
    }
  }, [toast])

  useEffect(() => {
    if (!isActive) return
    void Promise.resolve().then(() => refreshDiagnostics())
  }, [isActive, refreshDiagnostics])

  return (
    <SettingsSectionChrome
      title="Diagnostics"
      description="Pre-service checks for displays, database, media folders, FFmpeg, and logs."
    >
      <SettingsRow id="system-diagnostics" visible={show('system-diagnostics')}>
        <span className="text-xs font-semibold text-text-secondary">
          System status & diagnostics
        </span>
        <p className="text-xs text-text-muted">
          Pre-service checks for displays, database, media folders, FFmpeg, and logs. Export a zip
          for support without including your full library or media files.
        </p>
        <div className="flex flex-col gap-2xs mt-2xs" data-testid="diagnostics-status-list">
          {(diagnosticStatus?.checks ?? []).map((check) => {
            const levelStyles: Record<DiagnosticCheckLevel, string> = {
              ok: 'text-status-success',
              warn: 'text-status-warning',
              fail: 'text-status-danger'
            }
            const levelLabel: Record<DiagnosticCheckLevel, string> = {
              ok: 'OK',
              warn: 'WARN',
              fail: 'FAIL'
            }
            return (
              <div
                key={check.id}
                className="flex items-start gap-xs text-xs border border-border-subtle rounded-md px-sm py-2xs bg-background-field"
                data-testid={`diagnostics-check-${check.id}`}
                data-level={check.level}
              >
                <span
                  className={`font-bold uppercase tracking-wide w-12 shrink-0 ${levelStyles[check.level]}`}
                >
                  {levelLabel[check.level]}
                </span>
                <div className="flex flex-col gap-3xs min-w-0">
                  <span className="font-semibold text-text-primary">{check.label}</span>
                  {check.detail ? (
                    <span
                      className="text-text-muted font-mono select-text [overflow-wrap:anywhere]"
                      title={check.detail}
                    >
                      {check.detail}
                    </span>
                  ) : null}
                </div>
              </div>
            )
          })}
          {!diagnosticStatus && (
            <span className="text-xs text-text-muted">
              {diagnosticsBusy ? 'Checking system status…' : 'No status yet — click Refresh.'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-sm mt-2xs">
          <Button
            variant="secondary"
            size="sm"
            disabled={diagnosticsBusy}
            onClick={() => {
              void refreshDiagnostics()
            }}
            data-testid="diagnostics-refresh"
          >
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={diagnosticsBusy}
            onClick={async () => {
              setDiagnosticsBusy(true)
              try {
                const result = await exportDiagnostics()
                if (result.success) {
                  toast('Diagnostics exported', 'success')
                } else if (!result.canceled) {
                  toast(`Export failed: ${result.error ?? 'Unknown error'}`, 'danger')
                }
              } finally {
                setDiagnosticsBusy(false)
              }
            }}
            data-testid="diagnostics-export"
          >
            Export diagnostics
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              const ok = await openLogsFolder()
              if (!ok) toast('Could not open logs folder', 'danger')
            }}
            data-testid="diagnostics-open-logs"
          >
            Open logs folder
          </Button>
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
