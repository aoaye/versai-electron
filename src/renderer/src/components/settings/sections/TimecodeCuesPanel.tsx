import { updateIntegration } from './updateIntegration'
import React, { useCallback, useEffect, useState } from 'react'
import { Badge, Button, InfoTooltip, Label, Switch } from '../../ui'
import { SettingsFieldLabel, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import type {
  TimecodeCuesProfile,
  TimecodeCuesRuntimeStatus
} from '../../../../../shared/timecodeCues'

export interface TimecodeCuesPanelProps {
  matchingIds: Set<string> | null
}

type StatusPayload = {
  profile: TimecodeCuesProfile
  status: TimecodeCuesRuntimeStatus
  settingsEnabled: boolean
  adminAllowed: boolean
}

export const TimecodeCuesPanel: React.FC<TimecodeCuesPanelProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [payload, setPayload] = useState<StatusPayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const res = await window.api?.timecodeCues?.getStatus?.()
      if (res?.success && res.data) {
        setPayload(res.data as StatusPayload)
        setError(null)
      } else if (res?.error?.message) {
        setError(res.error.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read timecode cues status')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const profile = payload?.profile
  const status = payload?.status
  const adminAllowed = payload?.adminAllowed === true
  const firstSequenceId = profile?.sequences[0]?.sequenceId ?? null
  const activeRunId = status?.activeServiceRunId ?? null

  const setAppEnabled = (enabled: boolean): Promise<void> =>
    updateIntegration({ timecodeCues: { enabled } }, refresh, setError)

  const setProfileEnabled = async (enabled: boolean): Promise<void> => {
    const res = await window.api?.timecodeCues?.setEnabled?.(enabled)
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to update timecode cues profile')
      return
    }
    await refresh()
  }

  const arm = async (): Promise<void> => {
    if (!firstSequenceId) {
      setError('Add a demo sequence first')
      return
    }
    if (!activeRunId) {
      setError('No ACTIVE service run — start a service before arming')
      return
    }
    const res = await window.api?.timecodeCues?.armSequence?.({
      sequenceId: firstSequenceId,
      serviceRunId: activeRunId
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to arm sequence')
      return
    }
    await refresh()
  }

  const disarm = async (): Promise<void> => {
    const res = await window.api?.timecodeCues?.disarmSequence?.(firstSequenceId ?? undefined)
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to disarm sequence')
      return
    }
    await refresh()
  }

  const addDemoSequence = async (): Promise<void> => {
    const res = await window.api?.timecodeCues?.upsertSequence?.({
      sequenceId: 'seq-demo',
      title: 'Demo sequence',
      armed: false,
      armedServiceRunId: null,
      cues: [
        {
          id: 'cue-demo-1',
          title: 'Demo take',
          commandId: 'live.take',
          params: {},
          target: { kind: 'none', id: null },
          trigger: { kind: 'service_time', serviceUs: 5_000_000 },
          armState: 'disarmed',
          idempotencyKey: 'timecode:seq-demo:cue-demo-1',
          latePolicy: 'fire_within_grace',
          seekPolicy: 'suppress_refire',
          lossPolicy: 'suspend_sequence',
          graceUs: 100_000,
          catchUpPolicy: 'none'
        }
      ]
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Sequence rejected')
      return
    }
    await refresh()
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-status-danger break-words">
          {error}
        </p>
      )}
      <SettingsRow id="timecode-cues-enable" visible={show('timecode-cues-enable')}>
        <div className="flex items-center justify-between gap-sm">
          <div className="flex items-center gap-xs flex-wrap">
            <Label className="text-xs font-semibold text-text-secondary">Time-coded cues</Label>
            <Badge variant="neutral" size="xs" data-testid="timecode-cues-phase">
              Phase: {status?.phase ?? '—'}
              {status?.lastError ? ` · ${status.lastError}` : ''}
            </Badge>
          </div>
          <div className="flex items-center gap-xs shrink-0">
            <InfoTooltip
              side="left"
              label="Time-coded cues information"
              content="Armed sequences follow the internal service clock. Enabling does not arm sequences automatically."
            />
            <Switch
              checked={payload?.settingsEnabled === true}
              disabled={!adminAllowed}
              onCheckedChange={(v) => void setAppEnabled(v)}
              aria-label="Time-coded cues"
              data-testid="timecode-cues-settings-enabled"
            />
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="timecode-cues-arm" visible={show('timecode-cues-arm')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <div className="flex items-center gap-xs flex-wrap">
              <Label className="text-xs font-semibold text-text-secondary">Profile enabled</Label>
              <Badge variant={activeRunId ? 'success' : 'neutral'} size="xs">
                {activeRunId ? `Run ${activeRunId}` : 'No active service run'}
              </Badge>
            </div>
            <div className="flex items-center gap-xs shrink-0">
              <InfoTooltip
                side="left"
                label="Profile enabled information"
                content={
                  adminAllowed
                    ? 'Enables configured time-coded cue sequences.'
                    : 'Administration requires the timecode cues capability. Saved profiles remain on disk if access is revoked.'
                }
              />
              <Switch
                checked={profile?.enabled === true}
                disabled={!adminAllowed}
                onCheckedChange={(v) => void setProfileEnabled(v)}
                aria-label="Timecode cues profile enabled"
              />
            </div>
          </div>
          <div className="flex gap-sm">
            <Button
              type="button"
              size="sm"
              disabled={
                !adminAllowed ||
                payload?.settingsEnabled !== true ||
                profile?.enabled !== true ||
                !firstSequenceId ||
                !activeRunId
              }
              onClick={() => void arm()}
              data-testid="timecode-cues-arm"
            >
              Arm sequence
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!adminAllowed}
              onClick={() => void disarm()}
              data-testid="timecode-cues-disarm"
            >
              Disarm
            </Button>
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="timecode-cues-sequences" visible={show('timecode-cues-sequences')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel
              label="Sequences"
              tooltip="Timed cue lists triggered by the active service clock."
            />
            {adminAllowed ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="shrink-0"
                onClick={() => void addDemoSequence()}
              >
                Add demo sequence
              </Button>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2xs text-xs text-text-secondary">
            {(profile?.sequences ?? []).map((s) => (
              <li key={s.sequenceId}>
                {s.title} ({s.sequenceId}) · {s.cues.length} cue(s)
                {s.armed ? ' · armed' : ''}
              </li>
            ))}
            {!profile?.sequences.length ? (
              <li className="text-text-muted">No sequences yet.</li>
            ) : null}
          </ul>
        </div>
      </SettingsRow>
    </>
  )
}
