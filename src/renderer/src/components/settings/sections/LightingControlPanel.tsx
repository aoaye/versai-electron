import React, { useCallback, useEffect, useState } from 'react'
import { Button, Switch } from '../../ui'
import { SettingsRow } from './SettingsSectionChrome'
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
    const res = await window.api.lightingControl.getStatus()
    if (res.success && res.data) {
      setPayload(res.data as StatusPayload)
      setError(null)
    } else if (res.error?.message) {
      setError(res.error.message)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const profile = payload?.profile
  const status = payload?.status
  const adminAllowed = payload?.adminAllowed === true

  const setAppEnabled = async (enabled: boolean): Promise<void> => {
    await window.api.settings.update({ lightingControl: { enabled } })
    await refresh()
  }

  const setProfileEnabled = async (enabled: boolean): Promise<void> => {
    const res = await window.api.lightingControl.setEnabled(enabled)
    if (!res.success) {
      setError(res.error?.message ?? 'Unable to update lighting profile')
      return
    }
    await refresh()
  }

  const setArmed = async (armed: boolean): Promise<void> => {
    const res = await window.api.lightingControl.setArmed(armed)
    if (!res.success) {
      setError(res.error?.message ?? 'Unable to arm lighting')
      return
    }
    await refresh()
  }

  const addDemoEndpoint = async (): Promise<void> => {
    const res = await window.api.lightingControl.upsertEndpoint({
      endpointId: 'ep-artnet-0',
      protocol: 'artnet',
      universe: 0,
      host: '127.0.0.1',
      port: 6454,
      priority: 100,
      interfaceId: null,
      label: 'Art-Net loopback'
    })
    if (!res.success) {
      setError(res.error?.message ?? 'Endpoint rejected')
      return
    }
    await window.api.lightingControl.upsertLook({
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
    await refresh()
  }

  const startTest = async (): Promise<void> => {
    if (!confirmTest) {
      setError('Confirm test output first — it is conspicuous and time-bounded')
      return
    }
    const res = await window.api.lightingControl.startTest({
      lookId: 'look-test',
      confirmed: true,
      durationMs: 10_000
    })
    if (!res.success) {
      setError(res.error?.message ?? 'Test blocked')
      return
    }
    setConfirmTest(false)
    await refresh()
  }

  return (
    <>
      <SettingsRow id="lighting-control-enable" visible={show('lighting-control-enable')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <div>
              <p className="text-sm font-semibold text-text-primary">Lighting control</p>
              <p className="text-[11px] text-text-muted">
                Guarded Art-Net / sACN looks via the production command registry. Disarmed by
                default. Direct DMX is not production-claimed. Distinct from Audience blackout.
              </p>
            </div>
            <Switch
              checked={payload?.settingsEnabled === true}
              disabled={!adminAllowed}
              onCheckedChange={(v) => void setAppEnabled(v)}
              data-testid="lighting-control-settings-enabled"
            />
          </div>
          <p className="text-[11px] text-text-muted" data-testid="lighting-control-phase">
            Phase: {status?.phase ?? '—'}
            {status?.lastError ? ` · ${status.lastError}` : ''}
          </p>
          {status && !status.productionClaimed ? (
            <p className="text-[11px] text-text-muted">
              Production UDP is unclaimed until sustained NIC matrix PASS — loopback hosts only.
            </p>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="lighting-control-arm" visible={show('lighting-control-arm')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Profile enabled</span>
            <Switch
              checked={profile?.enabled === true}
              disabled={!adminAllowed}
              onCheckedChange={(v) => void setProfileEnabled(v)}
            />
          </div>
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Armed</span>
            <Switch
              checked={profile?.armed === true}
              disabled={
                !adminAllowed || payload?.settingsEnabled !== true || profile?.enabled !== true
              }
              onCheckedChange={(v) => void setArmed(v)}
              data-testid="lighting-control-armed"
            />
          </div>
          {!adminAllowed ? (
            <p className="text-[11px] text-text-muted">
              Mapping administration requires the lighting integration capability. Profiles remain
              on disk if access is revoked.
            </p>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="lighting-control-fail-safe" visible={show('lighting-control-fail-safe')}>
        <div className="flex items-center justify-between gap-sm">
          <div>
            <p className="text-sm font-semibold text-text-primary">Fail-safe</p>
            <p className="text-[11px] text-text-muted">
              On adapter failure: release blacks out fixtures; hold keeps the last frame. Current:{' '}
              {profile?.failSafe === 'hold' ? 'hold' : 'release'}.
            </p>
          </div>
          <Switch
            checked={profile?.failSafe === 'hold'}
            disabled={!adminAllowed}
            onCheckedChange={(hold) =>
              void window.api.lightingControl.setFailSafe(hold ? 'hold' : 'release').then(refresh)
            }
            data-testid="lighting-control-fail-safe"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="lighting-control-endpoints" visible={show('lighting-control-endpoints')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Endpoints & looks</span>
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
          <ul className="flex flex-col gap-2xs text-[11px] text-text-secondary">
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
          <span className="text-sm font-semibold text-text-primary">Guarded test</span>
          <p className="text-[11px] text-text-muted">
            Conspicuous, max 30s, requires confirmation. Unavailable during Live unless armed.
          </p>
          <label className="text-[11px] text-text-secondary flex items-center justify-between gap-sm">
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
              disabled={!adminAllowed}
              onClick={() => void startTest()}
              data-testid="lighting-control-start-test"
            >
              Start 10s test
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void window.api.lightingControl.stopTest().then(refresh)}
            >
              Stop test
            </Button>
          </div>
          {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
        </div>
      </SettingsRow>
    </>
  )
}
