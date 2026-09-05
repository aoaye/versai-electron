import React, { useCallback, useEffect, useState } from 'react'
import { Button, Switch } from '../../ui'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import type { LocalControlPermissionScope } from '../../../../../shared/localControl'
import { MidiControlPanel } from './MidiControlPanel'
import { LightingControlPanel } from './LightingControlPanel'
import { TimecodeCuesPanel } from './TimecodeCuesPanel'
import { AutomationWorkspacePanel } from './AutomationWorkspacePanel'

export interface LocalControlSectionProps {
  matchingIds: Set<string> | null
}

type LanInfo = {
  bindMode: string
  host: string
  port: number
  addresses: string[]
  firewallGuidance: string
  acknowledgedAtMs: number | null
}

type ClientRow = {
  clientId: string
  displayName: string
  scopes: LocalControlPermissionScope[]
  revokedAtMs: number | null
}

export const LocalControlSection: React.FC<LocalControlSectionProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [enabled, setEnabled] = useState(false)
  const [bindMode, setBindMode] = useState<'loopback' | 'lan'>('loopback')
  const [lanInfo, setLanInfo] = useState<LanInfo | null>(null)
  const [pairingCode, setPairingCode] = useState<string | null>(null)
  const [pairingExpiresAtMs, setPairingExpiresAtMs] = useState<number | null>(null)
  const [clients, setClients] = useState<ClientRow[]>([])
  const [connections, setConnections] = useState<
    Array<{ clientId: string | null; scopes: string[]; authenticated: boolean }>
  >([])
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    setError(null)
    const settings = await window.api.settings.get()
    if (settings.success && settings.data?.localControl) {
      setEnabled(settings.data.localControl.enabled === true)
      setBindMode(settings.data.localControl.bindMode === 'lan' ? 'lan' : 'loopback')
    }
    const lan = await window.api.localControl.getLanExposureInfo()
    if (lan.success) setLanInfo(lan.data as LanInfo)
    const listed = await window.api.localControl.listClients()
    if (listed.success) setClients((listed.data as ClientRow[]) ?? [])
    const status = await window.api.localControl.getStatus()
    if (status.success && status.data && typeof status.data === 'object') {
      const connectionsRaw = (status.data as { connections?: unknown }).connections
      if (Array.isArray(connectionsRaw)) {
        setConnections(
          connectionsRaw as Array<{
            clientId: string | null
            scopes: string[]
            authenticated: boolean
          }>
        )
      }
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const setServiceEnabled = async (next: boolean): Promise<void> => {
    await window.api.settings.update({
      localControl: {
        enabled: next,
        bindMode
      } as import('../../../../../shared/localControl').LocalControlSettings
    })
    await refresh()
  }

  const acknowledgeAndEnableLan = async (): Promise<void> => {
    await window.api.localControl.acknowledgeLanExposure()
    await window.api.localControl.enableLan()
    setPairingCode(null)
    await refresh()
  }

  const disableLan = async (): Promise<void> => {
    await window.api.localControl.disableLan()
    await refresh()
  }

  const startPairing = async (scopes: 'full' | 'observe'): Promise<void> => {
    const result = await window.api.localControl.startPairing({ scopes })
    if (!result.success || !result.data) {
      setError(result.error?.message ?? 'Failed to start pairing')
      return
    }
    setPairingCode(result.data.code)
    setPairingExpiresAtMs(result.data.expiresAtMs)
    await refresh()
  }

  const revoke = async (clientId: string): Promise<void> => {
    await window.api.localControl.revokeClient(clientId)
    await refresh()
  }

  const revokeAll = async (): Promise<void> => {
    await window.api.localControl.revokeAll()
    await refresh()
  }

  return (
    <SettingsSectionChrome
      title="Local Control"
      description="Pair Companion and other local automation clients. Off by default; LAN requires explicit confirmation."
    >
      <SettingsRow id="local-control-enable" visible={show('local-control-enable')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm text-text-primary">Enable local control API (loopback)</span>
            <Switch
              checked={enabled}
              onCheckedChange={(checked) => void setServiceEnabled(checked)}
              data-testid="local-control-enabled"
            />
          </div>
          <p className="text-[11px] text-text-muted">
            Default bind is loopback only. Presentation outputs are unaffected when this is
            disabled.
          </p>
        </div>
      </SettingsRow>

      <SettingsRow id="local-control-lan" visible={show('local-control-lan')}>
        <div className="flex flex-col gap-sm bg-background-field border border-border-subtle rounded-md p-md">
          <span className="text-sm font-semibold text-text-primary">LAN exposure</span>
          {lanInfo ? (
            <div className="flex flex-col gap-2xs text-[11px] text-text-secondary font-mono">
              <span>Mode: {lanInfo.bindMode}</span>
              <span>
                Bind: {lanInfo.host}:{lanInfo.port}
              </span>
              <span>Addresses: {lanInfo.addresses.join(', ')}</span>
              <span className="font-sans text-text-muted whitespace-pre-wrap">
                {lanInfo.firewallGuidance}
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-sm">
            {bindMode === 'lan' ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => void disableLan()}>
                Disable LAN (keep loopback)
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => void acknowledgeAndEnableLan()}
                data-testid="local-control-enable-lan"
              >
                Confirm addresses & enable LAN
              </Button>
            )}
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="local-control-pairing" visible={show('local-control-pairing')}>
        <div className="flex flex-col gap-sm">
          <span className="text-sm font-semibold text-text-primary">Pairing</span>
          <div className="flex flex-wrap gap-sm">
            <Button type="button" size="sm" onClick={() => void startPairing('full')}>
              Pair full control
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void startPairing('observe')}
            >
              Pair read-only
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void window.api.localControl.cancelPairing()}
            >
              Cancel
            </Button>
          </div>
          {pairingCode ? (
            <p
              className="text-sm font-mono text-text-primary"
              data-testid="local-control-pairing-code"
            >
              Code: {pairingCode}
              {pairingExpiresAtMs
                ? ` (expires ${new Date(pairingExpiresAtMs).toLocaleTimeString()})`
                : ''}
            </p>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="local-control-clients" visible={show('local-control-clients')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-sm font-semibold text-text-primary">Connections & clients</span>
            <div className="flex gap-sm">
              <Button type="button" size="sm" variant="ghost" onClick={() => void refresh()}>
                Refresh
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => void revokeAll()}>
                Revoke all
              </Button>
            </div>
          </div>
          <p className="text-[11px] text-text-muted">
            Live sockets: {connections.length} ({connections.filter((c) => c.authenticated).length}{' '}
            authenticated)
          </p>
          {clients.length === 0 ? (
            <p className="text-[11px] text-text-muted">No paired clients.</p>
          ) : (
            <ul className="flex flex-col gap-2xs">
              {clients.map((client) => (
                <li
                  key={client.clientId}
                  className="flex items-center justify-between gap-sm text-[11px] border border-border-subtle rounded-md px-sm py-2xs"
                >
                  <span className="text-text-secondary">
                    {client.displayName} · {client.scopes.join(', ')}
                    {client.revokedAtMs ? ' · revoked' : ''}
                  </span>
                  {!client.revokedAtMs ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void revoke(client.clientId)}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
        </div>
      </SettingsRow>

      <MidiControlPanel matchingIds={matchingIds} />
      <LightingControlPanel matchingIds={matchingIds} />
      <TimecodeCuesPanel matchingIds={matchingIds} />
      <AutomationWorkspacePanel matchingIds={matchingIds} />
    </SettingsSectionChrome>
  )
}
