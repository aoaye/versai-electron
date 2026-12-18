import React, { useCallback, useEffect, useState } from 'react'
import { Badge, Button, Checkbox, InfoTooltip, Label, Tabs, Textarea } from '../../ui'
import { SettingsFieldLabel, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { useSettingsStore } from '../../../stores'
import type {
  AutomationImportPreview,
  AutomationWorkspaceSnapshot
} from '../../../../../shared/automationWorkspace'

export interface AutomationWorkspacePanelProps {
  matchingIds: Set<string> | null
}

type SnapshotPayload = AutomationWorkspaceSnapshot & { adminAllowed?: boolean }
type WorkspaceTab = 'overview' | 'diagnostics'

export const AutomationWorkspacePanel: React.FC<AutomationWorkspacePanelProps> = ({
  matchingIds
}) => {
  const advancedMode = useSettingsStore((s) => s.advancedMode)
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const showAdvanced = Boolean(advancedMode) || matchingIds !== null
  const showAdvancedRow = (id: string): boolean => showAdvanced && show(id)

  const [snapshot, setSnapshot] = useState<SnapshotPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview')
  const [dryRunDetail, setDryRunDetail] = useState<string | null>(null)
  const [importJson, setImportJson] = useState('')
  const [preview, setPreview] = useState<AutomationImportPreview | null>(null)
  const [acceptedDiffIds, setAcceptedDiffIds] = useState<Set<string>>(new Set())
  const [importMessage, setImportMessage] = useState<string | null>(null)

  const revision = React.useRef(0)
  const replaceImport = (value: string): void => {
    revision.current++
    setImportJson(value)
    setPreview(null)
    setAcceptedDiffIds(new Set())
    setImportMessage(null)
  }

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const res = await window.api?.automationWorkspace?.getSnapshot?.()
      if (res?.success && res.data) {
        setSnapshot(res.data as SnapshotPayload)
        setError(null)
      } else if (res?.error?.message) {
        setError(res.error.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load automation snapshot')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const runDryRun = async (): Promise<void> => {
    setDryRunDetail(null)
    const cue = await window.api?.automationWorkspace?.dryRunCueTick?.()
    if (cue?.success && cue.data && typeof cue.data === 'object') {
      const data = cue.data as {
        fires?: unknown[]
        wouldExecute?: unknown[]
        sequenceId?: string
      }
      setDryRunDetail(
        `Cue dry-run: sequence ${data.sequenceId || '(none)'} — ${data.fires?.length ?? 0} fire(s), ${data.wouldExecute?.length ?? 0} would-execute (no live side effects).`
      )
    } else {
      setDryRunDetail(cue?.error?.message ?? 'Dry-run failed')
    }
    const lookId = snapshot?.lighting.looks[0]?.lookId
    if (lookId) {
      const cmd = await window.api?.automationWorkspace?.dryRunCommand?.({
        commandId: 'lighting.apply_look',
        params: { lookId },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: `dry_run:ui:${Date.now()}`,
        source: 'automation',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      })
      if (cmd?.success && cmd.data && typeof cmd.data === 'object') {
        const r = cmd.data as { ok?: boolean; detail?: string; message?: string }
        setDryRunDetail((prev) =>
          `${prev ?? ''}\nCommand dry-run lighting.apply_look: ${r.ok ? r.detail : r.message}`.trim()
        )
      }
    }
  }

  const runPreviewImport = async (): Promise<void> => {
    setImportMessage(null)
    let raw: unknown
    try {
      raw = JSON.parse(importJson)
    } catch {
      setImportMessage('Import JSON is not valid JSON.')
      setPreview(null)
      return
    }
    const request = ++revision.current
    setPreview(null)
    setAcceptedDiffIds(new Set())
    const res = await window.api?.automationWorkspace?.previewImport?.(raw)
    if (request !== revision.current) return
    if (res?.success && res.data) {
      const p = res.data as AutomationImportPreview
      setPreview(p)
      setAcceptedDiffIds(new Set())
      setImportMessage(
        p.ok
          ? `Preview ok — ${p.diffs.filter((d) => d.requiresAcceptance).length} change(s) need review.`
          : `Preview failed: ${p.errors.join('; ')}`
      )
    } else {
      setImportMessage(res?.error?.message ?? 'Preview failed')
      setPreview(null)
    }
  }

  const runApplyImport = async (): Promise<void> => {
    setImportMessage(null)
    let raw: unknown
    try {
      raw = JSON.parse(importJson)
    } catch {
      setImportMessage('Import JSON is not valid JSON.')
      return
    }
    const res = await window.api?.automationWorkspace?.applyImport?.({
      raw,
      acceptedDiffIds: [...acceptedDiffIds],
      previewToken: preview?.previewToken ?? null
    })
    if (res?.success && res.data && typeof res.data === 'object') {
      const data = res.data as { ok?: boolean; errors?: string[]; appliedDiffIds?: string[] }
      if (data.ok) {
        setImportMessage(`Applied: ${(data.appliedDiffIds ?? []).join(', ') || 'ok'}`)
        setPreview(null)
        setAcceptedDiffIds(new Set())
        await refresh()
      } else {
        setImportMessage((data.errors ?? ['Apply blocked']).join('; '))
      }
    } else {
      setImportMessage(res?.error?.message ?? 'Apply failed')
    }
  }

  const toggleDiff = (id: string): void => {
    setAcceptedDiffIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (!showAdvanced) {
    return (
      <p
        className="text-2xs text-text-muted pt-xs border-t border-border-subtle"
        data-testid="automation-advanced-mode-hint"
      >
        Automation Workspace (live inspection, dry-run simulation, and JSON import/export) is
        available when Advanced / Production Mode is enabled in Workspace settings.
      </p>
    )
  }

  const conflictCount = snapshot?.conflicts.length ?? 0
  const showOverview = matchingIds !== null || activeTab === 'overview'
  const showDiagnostics = matchingIds !== null || activeTab === 'diagnostics'

  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-status-danger break-words">
          {error}
        </p>
      )}
      <SettingsRow
        id="automation-workspace-inspect"
        visible={showAdvancedRow('automation-workspace-inspect')}
      >
        <div
          className="flex flex-col gap-sm pt-sm border-t border-border-subtle"
          data-testid="automation-workspace-panel"
        >
          <div className="flex items-center justify-between gap-sm flex-wrap">
            <div className="flex items-center gap-xs flex-wrap">
              <Label className="text-xs font-semibold text-text-secondary">
                Automation workspace
              </Label>
              {snapshot ? (
                <Badge variant={conflictCount > 0 ? 'warning' : 'neutral'} size="xs">
                  {conflictCount === 0 ? 'No conflicts' : `${conflictCount} conflict(s)`}
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-xs shrink-0">
              <InfoTooltip
                side="left"
                label="Automation workspace information"
                content="Read-only inspection of connections, MIDI mappings, lighting looks, cue sequences, conflicts, and armed state."
              />
              <Button type="button" size="sm" variant="ghost" onClick={() => void refresh()}>
                Refresh
              </Button>
            </div>
          </div>

          {matchingIds === null ? (
            <Tabs
              variant="pill"
              size="sm"
              activeId={activeTab}
              onChange={(id) => setActiveTab(id as WorkspaceTab)}
              items={[
                { id: 'overview', label: 'Overview' },
                {
                  id: 'diagnostics',
                  label:
                    conflictCount > 0
                      ? `Feedback & Conflicts (${conflictCount})`
                      : 'Feedback & Conflicts'
                }
              ]}
            />
          ) : null}

          {snapshot ? (
            <>
              {showOverview ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm">
                  <div className="bg-background-field border border-border-subtle rounded-md p-sm flex flex-col gap-2xs">
                    <div className="flex items-center justify-between gap-xs">
                      <SettingsFieldLabel
                        align="inline"
                        label="Connections"
                        tooltip="Live Local Control server sockets and paired external controllers such as Stream Deck / Companion."
                      />
                      <Badge
                        variant={snapshot.localControl.listening ? 'success' : 'neutral'}
                        size="xs"
                      >
                        {snapshot.localControl.listening ? 'Listening' : 'Idle'}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      API {snapshot.localControl.settingsEnabled ? 'on' : 'off'} ·{' '}
                      {snapshot.localControl.activeConnections} socket(s) ·{' '}
                      {snapshot.localControl.pairedClientCount} paired
                    </p>
                  </div>

                  <div className="bg-background-field border border-border-subtle rounded-md p-sm flex flex-col gap-2xs">
                    <div className="flex items-center justify-between gap-xs">
                      <SettingsFieldLabel
                        align="inline"
                        tooltipSide="left"
                        label="Mappings"
                        tooltip="MIDI controller bindings mapping notes, CCs, or transport messages to VersAI actions."
                      />
                      <Badge
                        variant={snapshot.capabilities.midiAllowed ? 'info' : 'neutral'}
                        size="xs"
                      >
                        {snapshot.capabilities.midiAllowed ? 'Entitled' : 'Locked'}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {snapshot.midi.mappingCount} mapping(s) · {snapshot.midi.deviceCount}{' '}
                      device(s)
                    </p>
                  </div>

                  <div className="bg-background-field border border-border-subtle rounded-md p-sm flex flex-col gap-2xs">
                    <div className="flex items-center justify-between gap-xs">
                      <SettingsFieldLabel
                        align="inline"
                        label="Looks & Arm State"
                        tooltip="Saved Art-Net / sACN lighting looks and whether lighting output is currently armed for live execution."
                      />
                      <Badge variant={snapshot.lighting.armed ? 'warning' : 'neutral'} size="xs">
                        {snapshot.lighting.armed ? 'Armed' : 'Disarmed'}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {snapshot.lighting.lookCount} look(s) · {snapshot.lighting.endpointCount}{' '}
                      endpoint(s) · {snapshot.lighting.phase}
                    </p>
                  </div>

                  <div className="bg-background-field border border-border-subtle rounded-md p-sm flex flex-col gap-2xs">
                    <div className="flex items-center justify-between gap-xs">
                      <SettingsFieldLabel
                        align="inline"
                        tooltipSide="left"
                        label="Sequences & Arm State"
                        tooltip="Time-coded cue sequences that follow the active service clock when armed."
                      />
                      <Badge variant={snapshot.cues.armed ? 'warning' : 'neutral'} size="xs">
                        {snapshot.cues.armed ? 'Armed' : 'Disarmed'}
                      </Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {snapshot.cues.sequenceCount} sequence(s) · {snapshot.cues.phase}
                    </p>
                  </div>
                </div>
              ) : null}

              {showDiagnostics ? (
                <div className="flex flex-col gap-sm bg-background-field border border-border-subtle rounded-md p-sm">
                  <div className="flex flex-col gap-2xs">
                    <SettingsFieldLabel
                      label="Feedback paths"
                      tooltip="Outbound status signals sent back to connected MIDI or Companion controllers."
                    />
                    {snapshot.feedbackPaths.length === 0 ? (
                      <p className="text-xs text-text-muted">No feedback paths configured.</p>
                    ) : (
                      <ul
                        className="flex flex-col gap-2xs text-xs text-text-secondary"
                        data-testid="automation-workspace-feedback"
                      >
                        {snapshot.feedbackPaths.slice(0, 12).map((f) => (
                          <li key={f.id}>
                            Feedback ({f.source}): {f.title} — {f.detail}
                          </li>
                        ))}
                        {snapshot.feedbackPaths.length > 12 ? (
                          <li className="text-text-muted">
                            …and {snapshot.feedbackPaths.length - 12} more
                          </li>
                        ) : null}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-col gap-2xs pt-xs border-t border-border-subtle">
                    <SettingsFieldLabel
                      label="Conflicts"
                      tooltip="Overlapping bindings, missing ports, or incompatible states detected across automation profiles."
                    />
                    {snapshot.conflicts.length === 0 ? (
                      <p className="text-xs text-text-muted">No conflicts detected.</p>
                    ) : (
                      <ul
                        className="list-disc pl-md text-xs text-text-secondary"
                        data-testid="automation-workspace-conflicts"
                      >
                        {snapshot.conflicts.map((c) => (
                          <li key={c.id}>
                            [{c.severity}] {c.title}: {c.detail}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-xs text-text-muted">Loading snapshot…</p>
          )}
        </div>
      </SettingsRow>

      <SettingsRow
        id="automation-workspace-dry-run"
        visible={showAdvancedRow('automation-workspace-dry-run')}
      >
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel
              label="Dry-run simulation"
              tooltip="Validates cue resolution and scheduling without sending MIDI out, lighting UDP, or firing live cues."
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="shrink-0"
              data-testid="automation-workspace-dry-run"
              onClick={() => void runDryRun()}
            >
              Dry-run
            </Button>
          </div>
          {dryRunDetail ? (
            <pre className="text-xs whitespace-pre-wrap text-text-secondary">{dryRunDetail}</pre>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow
        id="automation-workspace-import"
        visible={showAdvancedRow('automation-workspace-import')}
      >
        <div className="flex flex-col gap-sm">
          <SettingsFieldLabel
            label="Import / export"
            tooltip="Secrets are stripped on export. Applying an imported bundle requires reviewing and accepting each profile change."
          />
          <div className="flex gap-sm flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={async () => {
                const res = await window.api?.automationWorkspace?.exportBundle?.()
                if (res?.success && res.data) {
                  replaceImport(JSON.stringify(res.data, null, 2))
                  setImportMessage('Exported current profiles into the editor (secrets excluded).')
                } else {
                  setImportMessage(res?.error?.message ?? 'Export failed')
                }
              }}
            >
              Export to editor
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void runPreviewImport()}
            >
              Preview import
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="automation-workspace-apply"
              disabled={
                !preview?.ok ||
                preview.diffs.some((d) => d.requiresAcceptance && !acceptedDiffIds.has(d.id))
              }
              onClick={() => void runApplyImport()}
            >
              Apply with accepted diffs
            </Button>
          </div>
          <Textarea
            className="min-h-[120px] w-full font-mono text-xs"
            data-testid="automation-workspace-import-json"
            value={importJson}
            onChange={(e) => replaceImport(e.target.value)}
            placeholder='{"version":1,"midi":{...},"lighting":{...},"timecodeCues":{...}}'
          />
          {preview?.diffs.length ? (
            <ul className="flex flex-col gap-2xs" data-testid="automation-workspace-import-diffs">
              {preview.diffs.map((d) => (
                <li key={d.id} className="flex items-start gap-sm text-xs">
                  {d.requiresAcceptance ? (
                    <label className="flex items-start gap-2xs cursor-pointer">
                      <Checkbox
                        checked={acceptedDiffIds.has(d.id)}
                        onCheckedChange={() => toggleDiff(d.id)}
                        data-testid={`automation-import-accept-${d.id}`}
                      />
                      <span>
                        <span className="font-semibold text-text-primary">{d.title}</span> —{' '}
                        {d.detail}
                      </span>
                    </label>
                  ) : (
                    <span className="text-text-muted">
                      {d.title} — {d.detail}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {importMessage ? (
            <p
              className="text-xs text-text-secondary"
              data-testid="automation-workspace-import-msg"
            >
              {importMessage}
            </p>
          ) : null}
        </div>
      </SettingsRow>
    </>
  )
}
