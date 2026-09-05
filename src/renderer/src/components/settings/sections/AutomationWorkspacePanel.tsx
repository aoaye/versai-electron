import React, { useCallback, useEffect, useState } from 'react'
import { Button, Checkbox, Textarea } from '../../ui'
import { SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import type {
  AutomationImportPreview,
  AutomationWorkspaceSnapshot
} from '../../../../../shared/automationWorkspace'

export interface AutomationWorkspacePanelProps {
  matchingIds: Set<string> | null
}

type SnapshotPayload = AutomationWorkspaceSnapshot & { adminAllowed?: boolean }

export const AutomationWorkspacePanel: React.FC<AutomationWorkspacePanelProps> = ({
  matchingIds
}) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [snapshot, setSnapshot] = useState<SnapshotPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dryRunDetail, setDryRunDetail] = useState<string | null>(null)
  const [importJson, setImportJson] = useState('')
  const [preview, setPreview] = useState<AutomationImportPreview | null>(null)
  const [acceptedDiffIds, setAcceptedDiffIds] = useState<Set<string>>(new Set())
  const [importMessage, setImportMessage] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    const res = await window.api.automationWorkspace.getSnapshot()
    if (res.success && res.data) {
      setSnapshot(res.data as SnapshotPayload)
      setError(null)
    } else if (res.error?.message) {
      setError(res.error.message)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const runDryRun = async (): Promise<void> => {
    setDryRunDetail(null)
    const cue = await window.api.automationWorkspace.dryRunCueTick()
    if (cue.success && cue.data && typeof cue.data === 'object') {
      const data = cue.data as {
        fires?: unknown[]
        wouldExecute?: unknown[]
        sequenceId?: string
      }
      setDryRunDetail(
        `Cue dry-run: sequence ${data.sequenceId || '(none)'} — ${data.fires?.length ?? 0} fire(s), ${data.wouldExecute?.length ?? 0} would-execute (no live side effects).`
      )
    } else {
      setDryRunDetail(cue.error?.message ?? 'Dry-run failed')
    }
    // Also dry-run a lighting apply if a look exists.
    const lookId = snapshot?.lighting.looks[0]?.lookId
    if (lookId) {
      const cmd = await window.api.automationWorkspace.dryRunCommand({
        commandId: 'lighting.apply_look',
        params: { lookId },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: `dry_run:ui:${Date.now()}`,
        source: 'automation',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      })
      if (cmd.success && cmd.data && typeof cmd.data === 'object') {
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
    const res = await window.api.automationWorkspace.previewImport(raw)
    if (res.success && res.data) {
      const p = res.data as AutomationImportPreview
      setPreview(p)
      setAcceptedDiffIds(new Set())
      setImportMessage(
        p.ok
          ? `Preview ok — ${p.diffs.filter((d) => d.requiresAcceptance).length} change(s) need review.`
          : `Preview failed: ${p.errors.join('; ')}`
      )
    } else {
      setImportMessage(res.error?.message ?? 'Preview failed')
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
    const res = await window.api.automationWorkspace.applyImport({
      raw,
      acceptedDiffIds: [...acceptedDiffIds],
      previewToken: preview?.previewToken ?? null
    })
    if (res.success && res.data && typeof res.data === 'object') {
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
      setImportMessage(res.error?.message ?? 'Apply failed')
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

  return (
    <>
      <SettingsRow id="automation-workspace-inspect" visible={show('automation-workspace-inspect')}>
        <div className="flex flex-col gap-sm" data-testid="automation-workspace-panel">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Automation workspace</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => void refresh()}>
              Refresh
            </Button>
          </div>
          <p className="text-[11px] text-text-muted">
            Inspect connections, mappings, looks, sequences, conflicts, and armed state. Enable/arm
            controls stay in the strips above.
          </p>
          {snapshot ? (
            <div className="flex flex-col gap-2xs text-[11px] text-text-secondary">
              <p>
                Local Control: {snapshot.localControl.settingsEnabled ? 'on' : 'off'} · listening{' '}
                {snapshot.localControl.listening ? 'yes' : 'no'} ·{' '}
                {snapshot.localControl.activeConnections} socket(s) ·{' '}
                {snapshot.localControl.pairedClientCount} paired
              </p>
              <p>
                MIDI: {snapshot.midi.mappingCount} mapping(s) · {snapshot.midi.deviceCount}{' '}
                device(s) · entitled {snapshot.capabilities.midiAllowed ? 'yes' : 'no'}
              </p>
              <p>
                Lighting: {snapshot.lighting.lookCount} look(s) · {snapshot.lighting.endpointCount}{' '}
                endpoint(s) · phase {snapshot.lighting.phase} · armed{' '}
                {snapshot.lighting.armed ? 'yes' : 'no'}
              </p>
              <p>
                Cues: {snapshot.cues.sequenceCount} sequence(s) · phase {snapshot.cues.phase} ·
                armed {snapshot.cues.armed ? 'yes' : 'no'}
              </p>
              {snapshot.feedbackPaths.length === 0 ? (
                <p className="text-text-muted">No feedback paths configured.</p>
              ) : (
                <ul className="flex flex-col gap-2xs" data-testid="automation-workspace-feedback">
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
              {snapshot.conflicts.length === 0 ? (
                <p className="text-text-muted">No conflicts detected.</p>
              ) : (
                <ul className="list-disc pl-md" data-testid="automation-workspace-conflicts">
                  {snapshot.conflicts.map((c) => (
                    <li key={c.id}>
                      [{c.severity}] {c.title}: {c.detail}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-text-muted">Loading snapshot…</p>
          )}
          {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
        </div>
      </SettingsRow>

      <SettingsRow id="automation-workspace-dry-run" visible={show('automation-workspace-dry-run')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Dry-run simulation</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="automation-workspace-dry-run"
              onClick={() => void runDryRun()}
            >
              Dry-run
            </Button>
          </div>
          <p className="text-[11px] text-text-muted">
            Validates production resolution/scheduling without MIDI out, lighting UDP, or live cue
            fire.
          </p>
          {dryRunDetail ? (
            <pre className="text-[11px] whitespace-pre-wrap text-text-secondary">
              {dryRunDetail}
            </pre>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="automation-workspace-import" visible={show('automation-workspace-import')}>
        <div className="flex flex-col gap-sm">
          <span className="text-sm font-semibold text-text-primary">Import / export</span>
          <p className="text-[11px] text-text-muted">
            Secrets are stripped. Apply requires reviewing and accepting each profile change.
          </p>
          <div className="flex gap-sm flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={async () => {
                const res = await window.api.automationWorkspace.exportBundle()
                if (res.success && res.data) {
                  setImportJson(JSON.stringify(res.data, null, 2))
                  setImportMessage('Exported current profiles into the editor (secrets excluded).')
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
              disabled={!preview?.ok}
              onClick={() => void runApplyImport()}
            >
              Apply with accepted diffs
            </Button>
          </div>
          <Textarea
            className="min-h-[120px] w-full font-mono text-[11px]"
            data-testid="automation-workspace-import-json"
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='{"version":1,"midi":{...},"lighting":{...},"timecodeCues":{...}}'
          />
          {preview?.diffs.length ? (
            <ul className="flex flex-col gap-2xs" data-testid="automation-workspace-import-diffs">
              {preview.diffs.map((d) => (
                <li key={d.id} className="flex items-start gap-sm text-[11px]">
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
              className="text-[11px] text-text-secondary"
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
