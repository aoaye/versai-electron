import { QRCodeSVG } from 'qrcode.react'
import React, { useCallback, useEffect, useState } from 'react'
import { Badge, Button, InfoTooltip, Label } from '../../ui'
import {
  SettingsDisclosure,
  SettingsSectionChrome,
  SettingsGroup,
  SettingsRow,
  SettingsFieldLabel,
  SettingsToggleRow
} from './SettingsSectionChrome'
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

function Integration({
  title,
  prefix,
  matchingIds,
  children
}: LocalControlSectionProps & {
  title: string
  prefix: string
  children: React.ReactNode
}): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(false)
  if (matchingIds && !Array.from(matchingIds).some((id) => id.startsWith(prefix))) return null
  return (
    <SettingsGroup>
      {!matchingIds && (
        <SettingsDisclosure
          label={title}
          expanded={expanded}
          onToggle={() => setExpanded(!expanded)}
        />
      )}
      {matchingIds || expanded ? children : null}
    </SettingsGroup>
  )
}

export const LocalControlSection: React.FC<LocalControlSectionProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const [enabled, setEnabled] = useState(false)
  const [bindMode, setBindMode] = useState<'loopback' | 'lan'>('loopback')
  const [lanInfo, setLanInfo] = useState<LanInfo | null>(null)
  const [showLanDetails, setShowLanDetails] = useState(false)
  const [pairingCode, setPairingCode] = useState<string | null>(null)
  const [pairingExpiresAtMs, setPairingExpiresAtMs] = useState<number | null>(null)
  const [clients, setClients] = useState<ClientRow[]>([])
  const [connections, setConnections] = useState<
    Array<{ clientId: string | null; scopes: string[]; authenticated: boolean }>
  >([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!pairingExpiresAtMs) return
    const id = window.setTimeout(
      () => {
        setPairingCode(null)
        setPairingExpiresAtMs(null)
      },
      Math.max(0, pairingExpiresAtMs - Date.now())
    )
    return () => window.clearTimeout(id)
  }, [pairingExpiresAtMs])

  const refresh = useCallback(async (): Promise<void> => {
    setError(null)
    try {
      const settings = await window.api?.settings?.get?.()
      if (settings?.success && settings.data?.localControl) {
        setEnabled(settings.data.localControl.enabled === true)
        setBindMode(settings.data.localControl.bindMode === 'lan' ? 'lan' : 'loopback')
      }
      const lan = await window.api?.localControl?.getLanExposureInfo?.()
      if (lan?.success) setLanInfo(lan.data as LanInfo)
      else {
        setLanInfo(null)
        setError(lan?.error?.message ?? 'Unable to verify network addresses.')
      }
      const listed = await window.api?.localControl?.listClients?.()
      if (listed?.success) setClients((listed.data as ClientRow[]) ?? [])
      const status = await window.api?.localControl?.getStatus?.()
      if (status?.success && status.data && typeof status.data === 'object') {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh local control status')
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  const setServiceEnabled = async (next: boolean): Promise<void> => {
    try {
      const res = await window.api?.settings?.update?.({
        localControl: {
          enabled: next,
          bindMode: 'loopback',
          ...(!next ? { lanExposureAcknowledgedAtMs: null } : {})
        } as import('../../../../../shared/localControl').LocalControlSettings
      })
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to update local control setting')
        return
      }
      setPairingCode(null)
      setPairingExpiresAtMs(null)
      setShowLanDetails(false)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update local control setting')
    }
  }

  const acknowledgeAndEnableLan = async (): Promise<void> => {
    try {
      if (!lanInfo || !showLanDetails) return
      const ack = await window.api.localControl.acknowledgeLanExposure()
      if (!ack.success) {
        setError(ack.error?.message ?? 'Failed to acknowledge LAN exposure')
        return
      }
      const res = await window.api.localControl.enableLan()
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to enable LAN exposure')
        return
      }
      setPairingCode(null)
      setPairingExpiresAtMs(null)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enable LAN exposure')
    }
  }

  const disableLan = async (): Promise<void> => {
    try {
      const res = await window.api?.localControl?.disableLan?.()
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to disable LAN exposure')
        return
      }
      setPairingCode(null)
      setPairingExpiresAtMs(null)
      setShowLanDetails(false)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disable LAN exposure')
    }
  }

  const startPairing = async (
    scopes: 'full' | 'observe' | 'stage' | 'presenter' | 'director'
  ): Promise<void> => {
    try {
      const result = await window.api?.localControl?.startPairing?.(
        scopes === 'stage' || scopes === 'presenter' || scopes === 'director'
          ? {
              scopes:
                scopes === 'director'
                  ? ['browser_stage', 'slide_navigation', 'browser_director']
                  : scopes === 'stage'
                    ? ['browser_stage']
                    : ['browser_stage', 'slide_navigation'],
              credentialExpiresAtMs: Date.now() + 12 * 3600_000,
              displayNameHint:
                scopes === 'director'
                  ? 'Director'
                  : scopes === 'stage'
                    ? 'Browser Stage'
                    : 'Presenter'
            }
          : { scopes }
      )
      if (!result?.success || !result.data) {
        setError(result?.error?.message ?? 'Failed to start pairing')
        return
      }
      setPairingCode(result.data.code)
      setPairingExpiresAtMs(result.data.expiresAtMs)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start pairing')
    }
  }

  const cancelPairing = async (): Promise<void> => {
    try {
      const res = await window.api?.localControl?.cancelPairing?.()
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to cancel pairing')
        return
      }
      setPairingCode(null)
      setPairingExpiresAtMs(null)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel pairing')
    }
  }

  const revoke = async (clientId: string): Promise<void> => {
    try {
      const res = await window.api?.localControl?.revokeClient?.(clientId)
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to revoke client')
        return
      }
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke client')
    }
  }

  const revokeAll = async (): Promise<void> => {
    try {
      const res = await window.api?.localControl?.revokeAll?.()
      if (res && !res.success) {
        setError(res.error?.message ?? 'Failed to revoke clients')
        return
      }
      setPairingCode(null)
      setPairingExpiresAtMs(null)
      setShowLanDetails(false)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke clients')
    }
  }

  const lanDetailsVisible = bindMode === 'lan' || showLanDetails
  const authenticatedCount = connections.filter((c) => c.authenticated).length

  return (
    <SettingsSectionChrome
      title="Local Control"
      description="Control VersAI from external hardware like Stream Deck / Companion, MIDI, or lighting consoles."
    >
      <SettingsGroup
        visible={
          show('local-control-enable') ||
          show('local-control-lan') ||
          show('local-control-pairing') ||
          show('local-control-clients')
        }
      >
        {error && (
          <p role="alert" className="text-xs text-status-danger break-words">
            {error}
          </p>
        )}
        <SettingsToggleRow
          id="local-control-enable"
          visible={show('local-control-enable')}
          htmlFor="local-control-enabled-toggle"
          label="Enable local control API"
          tooltip="Starts the local server for Stream Deck / Companion (this computer only by default). Outputs are unaffected when off."
          checked={enabled}
          onCheckedChange={(checked) => void setServiceEnabled(checked)}
          testId="local-control-enabled"
        />

        <SettingsRow id="local-control-lan" visible={show('local-control-lan')}>
          <div className="flex flex-col gap-sm bg-background-field border border-border-subtle rounded-md p-md">
            <div className="flex items-center justify-between gap-sm flex-wrap">
              <div className="flex items-center gap-xs flex-wrap">
                <Label className="text-xs font-semibold text-text-secondary">LAN exposure</Label>
                <Badge variant={bindMode === 'lan' ? 'warning' : 'neutral'} size="xs">
                  {bindMode === 'lan' ? 'LAN enabled' : 'Loopback only'}
                </Badge>
              </div>
              <div className="flex items-center gap-xs shrink-0">
                <InfoTooltip
                  side="left"
                  label="LAN exposure information"
                  content="Allow controllers on your local network to connect. Leave off unless remote hardware requires LAN access."
                />
                {bindMode !== 'lan' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowLanDetails((prev) => !prev)}
                    data-testid="local-control-lan-details-toggle"
                  >
                    {showLanDetails ? 'Hide network details' : 'Review LAN access'}
                  </Button>
                ) : null}
              </div>
            </div>

            {lanDetailsVisible && lanInfo ? (
              <div
                className="flex flex-col gap-2xs text-2xs text-text-secondary font-mono break-words bg-background-secondary/50 border border-border-subtle rounded-md p-sm"
                data-testid="local-control-lan-details"
              >
                {bindMode !== 'lan' && (
                  <strong className="font-sans text-text-primary">
                    Enabling LAN starts local control on all network interfaces. Only continue on a
                    trusted network.
                  </strong>
                )}
                <span>Mode: {lanInfo.bindMode}</span>
                <span>
                  Current bind: {lanInfo.host}:{lanInfo.port}
                </span>
                <span>Addresses: {lanInfo.addresses.join(', ')}</span>
                {lanInfo.firewallGuidance ? (
                  <span className="font-sans text-text-muted whitespace-pre-wrap pt-2xs">
                    {lanInfo.firewallGuidance}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-sm">
              {bindMode === 'lan' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void disableLan()}
                >
                  Disable LAN (keep loopback)
                </Button>
              ) : lanDetailsVisible && lanInfo ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void acknowledgeAndEnableLan()}
                  data-testid="local-control-enable-lan"
                >
                  Confirm addresses & enable LAN
                </Button>
              ) : null}
            </div>
          </div>
        </SettingsRow>

        <SettingsRow id="local-control-pairing" visible={show('local-control-pairing')}>
          <div className="flex flex-col gap-sm">
            <SettingsFieldLabel
              label="Pairing"
              tooltip="Generate a temporary pairing code for Companion or a local controller. Full control allows live cues; read-only allows status polling."
            />
            <div className="flex flex-wrap gap-sm">
              <Button
                type="button"
                size="sm"
                disabled={!enabled}
                onClick={() => void startPairing('full')}
              >
                Pair full control
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!enabled}
                onClick={() => void startPairing('observe')}
              >
                Pair read-only
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => void cancelPairing()}>
                Cancel
              </Button>
            </div>
            {!enabled && (
              <p className="text-xs text-text-muted">
                Enable the local control API before pairing.
              </p>
            )}
            {enabled && lanInfo && (
              <details>
                <summary className="cursor-pointer font-semibold">
                  Mobile remote &amp; browser Stage
                </summary>
                <p className="my-sm">
                  Use a trusted private network. This connection is unencrypted. Scan the address,
                  then enter a one-time code. Access lasts up to 12 hours. Revoke devices below.
                </p>
                {bindMode !== 'lan' ? (
                  <p>Enable LAN access for other devices.</p>
                ) : (
                  lanInfo.addresses
                    .filter((a) => a !== '127.0.0.1')
                    .map((a) => {
                      const url = 'http://' + a + ':' + lanInfo.port + '/stage'
                      return (
                        <div key={a} className="editor-tools mb-sm">
                          <QRCodeSVG size={132} marginSize={4} value={url} />
                          <span className="break-all">{url}</span>
                        </div>
                      )
                    })
                )}
                <div className="editor-tools">
                  <Button size="sm" onClick={() => void startPairing('stage')}>
                    Pair Stage viewer
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void startPairing('presenter')}
                  >
                    Pair presenter · next and previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void startPairing('director')}
                  >
                    Pair director · navigation, freeze, clear and blackout
                  </Button>
                </div>
              </details>
            )}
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
            <div className="flex items-center justify-between gap-sm flex-wrap">
              <div className="flex items-center gap-xs flex-wrap">
                <SettingsFieldLabel align="inline" label="Connections & clients" />
                <Badge variant={authenticatedCount > 0 ? 'success' : 'neutral'} size="xs">
                  {connections.length} live · {authenticatedCount} auth
                </Badge>
              </div>
              <div className="flex gap-sm">
                <Button type="button" size="sm" variant="ghost" onClick={() => void refresh()}>
                  Refresh
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void revokeAll()}
                >
                  Revoke all
                </Button>
              </div>
            </div>
            {clients.length === 0 ? (
              <p className="text-xs text-text-muted">No paired clients.</p>
            ) : (
              <ul className="flex flex-col gap-2xs">
                {clients.map((client) => (
                  <li
                    key={client.clientId}
                    className="flex items-center justify-between gap-sm text-xs border border-border-subtle rounded-md px-sm py-2xs"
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
          </div>
        </SettingsRow>
      </SettingsGroup>

      <Integration title="MIDI controllers" prefix="midi-control-" matchingIds={matchingIds}>
        <MidiControlPanel matchingIds={matchingIds} />
      </Integration>
      <Integration title="Lighting" prefix="lighting-control-" matchingIds={matchingIds}>
        <LightingControlPanel matchingIds={matchingIds} />
      </Integration>
      <Integration title="Timecode cues" prefix="timecode-cues-" matchingIds={matchingIds}>
        <TimecodeCuesPanel matchingIds={matchingIds} />
      </Integration>
      <Integration
        title="Automation workspace"
        prefix="automation-workspace-"
        matchingIds={matchingIds}
      >
        <AutomationWorkspacePanel matchingIds={matchingIds} />
      </Integration>
    </SettingsSectionChrome>
  )
}
