import { updateIntegration } from './updateIntegration'
import React, { useCallback, useEffect, useState } from 'react'
import { Badge, Button, InfoTooltip, Label, Switch } from '../../ui'
import { SettingsFieldLabel, SettingsRow, SettingsToggleRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import type {
  LightingControlProfile,
  LightingRuntimeStatus
} from '../../../../../shared/lightingControl'

export interface LightingControlPanelProps {
  matchingIds: Set<string> | null
}

type StatusPayload = {
  profile: LightingControlProfile
  status: LightingRuntimeStatus
  settingsEnabled: boolean
  adminAllowed: boolean
}

export const LightingControlPanel: React.FC<LightingControlPanelProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [payload, setPayload] = useState<StatusPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmTest, setConfirmTest] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const res = await window.api?.lightingControl?.getStatus?.()
      if (res?.success && res.data) {
        setPayload(res.data as StatusPayload)
        setError(null)
      } else if (res?.error?.message) {
        setError(res.error.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read lighting status')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const profile = payload?.profile
  const status = payload?.status
  const adminAllowed = payload?.adminAllowed === true

  const setAppEnabled = (enabled: boolean): Promise<void> =>
    updateIntegration({ lightingControl: { enabled } }, refresh, setError)

  const setProfileEnabled = async (enabled: boolean): Promise<void> => {
    const res = await window.api?.lightingControl?.setEnabled?.(enabled)
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to update lighting profile')
      return
    }
    await refresh()
  }

  const setArmed = async (armed: boolean): Promise<void> => {
    const res = await window.api?.lightingControl?.setArmed?.(armed)
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to arm lighting')
      return
    }
    await refresh()
  }

  const addDemoEndpoint = async (): Promise<void> => {
    const res = await window.api?.lightingControl?.upsertEndpoint?.({
      endpointId: 'ep-artnet-0',
      protocol: 'artnet',
      universe: 0,
      host: '127.0.0.1',
      port: 6454,
      priority: 100,
      interfaceId: null,
      label: 'Art-Net loopback'
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Endpoint rejected')
      return
    }
    const look = await window.api?.lightingControl?.upsertLook?.({
      lookId: 'look-test',
      title: 'Test look',
      patches: [
        {
          endpointId: 'ep-artnet-0',
          channels: { '1': 255, '2': 0, '3': 0 },
          fadeMs: 0
        }
      ]
    })
    if (!look?.success) {
      setError(look?.error?.message ?? 'Unable to save the lighting test look.')
      return
    }
    await refresh()
  }

  const startTest = async (): Promise<void> => {
    if (!confirmTest) {
      setError('Confirm test output first — it is conspicuous and time-bounded')
      return
    }
    setConfirmTest(false)
    const res = await window.api?.lightingControl?.startTest?.({
      lookId: 'look-test',
      confirmed: true,
      durationMs: 10_000
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Test blocked')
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
      <SettingsRow id="lighting-control-enable" visible={show('lighting-control-enable')}>
        <div className="flex flex-col gap-xs">
          <div className="flex items-center justify-between gap-sm">
            <div className="flex items-center gap-xs flex-wrap">
              <Label className="text-xs font-semibold text-text-secondary">Lighting control</Label>
              <Badge variant="neutral" size="xs" data-testid="lighting-control-phase">
                Phase: {status?.phase ?? '—'}
                {status?.lastError ? ` · ${status.lastError}` : ''}
              </Badge>
            </div>
            <div className="flex items-center gap-xs shrink-0">
              <InfoTooltip
                side="left"
                label="Lighting control information"
                content="Guarded Art-Net / sACN looks (distinct from Audience blackout; disarmed by default)."
              />
              <Switch
                checked={payload?.settingsEnabled === true}
                disabled={!adminAllowed}
                onCheckedChange={(v) => void setAppEnabled(v)}
                aria-label="Lighting control"
                data-testid="lighting-control-settings-enabled"
              />
            </div>
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="lighting-control-arm" visible={show('lighting-control-arm')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel
              label="Profile enabled"
              tooltip={
                adminAllowed
                  ? 'Enables saved Art-Net / sACN endpoints and looks.'
                  : 'Mapping administration requires the lighting integration capability. Saved profiles remain on disk if access is revoked.'
              }
            />
            <Switch
              checked={profile?.enabled === true}
              disabled={!adminAllowed}
              onCheckedChange={(v) => void setProfileEnabled(v)}
              aria-label="Lighting profile enabled"
            />
          </div>
          <div className="flex items-center justify-between gap-sm">
            <div className="flex items-center gap-xs">
              <SettingsFieldLabel align="inline" label="Armed" />
              <Badge variant={profile?.armed ? 'warning' : 'neutral'} size="xs">
                {profile?.armed ? 'Armed' : 'Disarmed'}
              </Badge>
            </div>
            <Switch
              checked={profile?.armed === true}
              disabled={
                !adminAllowed || payload?.settingsEnabled !== true || profile?.enabled !== true
              }
              onCheckedChange={(v) => void setArmed(v)}
              aria-label="Lighting armed"
              data-testid="lighting-control-armed"
            />
          </div>
        </div>
      </SettingsRow>

      <SettingsToggleRow
        id="lighting-control-fail-safe"
        visible={show('lighting-control-fail-safe')}
        htmlFor="lighting-control-fail-safe-toggle"
        label="Fail-safe (hold last frame)"
        tooltip={`On adapter failure: Release blacks out fixtures; Hold keeps the last frame. Current: ${profile?.failSafe === 'hold' ? 'hold' : 'release'}.`}
        checked={profile?.failSafe === 'hold'}
        disabled={!adminAllowed}
        onCheckedChange={(hold) =>
          void window.api?.lightingControl?.setFailSafe?.(hold ? 'hold' : 'release').then((res) => {
            if (!res.success) {
              setError(res.error?.message ?? 'Could not set the lighting fail-safe.')
              return
            }
            void refresh()
          })
        }
        testId="lighting-control-fail-safe"
      />

      <SettingsRow id="lighting-control-endpoints" visible={show('lighting-control-endpoints')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel align="inline" label="Endpoints & looks" />
            {adminAllowed ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void addDemoEndpoint()}
              >
                Add loopback Art-Net + test look
              </Button>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2xs text-xs text-text-secondary">
            {(profile?.endpoints ?? []).map((e) => (
              <li key={e.endpointId}>
                {e.label ?? e.endpointId} · {e.protocol} u{e.universe}
              </li>
            ))}
            {(profile?.looks ?? []).map((l) => (
              <li key={l.lookId}>
                Look: {l.title} ({l.lookId})
              </li>
            ))}
            {!profile?.endpoints.length ? (
              <li className="text-text-muted">No endpoints yet.</li>
            ) : null}
          </ul>
        </div>
      </SettingsRow>

      <SettingsRow id="lighting-control-test" visible={show('lighting-control-test')}>
        <div className="flex flex-col gap-sm">
          <SettingsFieldLabel
            label="Guarded test"
            tooltip="Conspicuous 10s test output (max 30s). Requires confirmation and is blocked during Live unless armed."
          />
          <label className="text-xs text-text-secondary flex items-center justify-between gap-sm">
            <span>I confirm test output may light fixtures</span>
            <Switch
              checked={confirmTest}
              onCheckedChange={setConfirmTest}
              data-testid="lighting-control-test-confirm"
            />
          </label>
          <div className="flex gap-sm">
            <Button
              type="button"
              size="sm"
              disabled={!adminAllowed || !confirmTest}
              onClick={() => void startTest()}
              data-testid="lighting-control-start-test"
            >
              Start 10s test
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                void window.api?.lightingControl?.stopTest?.().then((res) => {
                  if (!res.success) {
                    setError(res.error?.message ?? 'Could not stop the lighting test.')
                    return
                  }
                  void refresh()
                })
              }
            >
              Stop test
            </Button>
          </div>
        </div>
      </SettingsRow>
    </>
  )
}
