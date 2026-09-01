import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  AUDIO_SOURCE_BUSES,
  clickSharesMainHardware,
  isAudioRoutingActivationAllowed,
  normaliseAudioRoutingLibrary,
  reconcileProfileWithDevice,
  resetProfileRoutesToStereoMain,
  upsertAudioRoutingProfile,
  type AudioRoutingEngineStatus,
  type AudioRoutingLibrary,
  type AudioRoutingProfile,
  type AudioSourceBusId
} from '../../../../shared/audioRouting'
import { getAudioRoutingEngine } from '../../audio/audioRoutingEngine'
import { useCapabilityDecision } from '../../stores/entitlementStore'
import { CapabilityLockHint } from '../capabilities/CapabilityLockHint'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch
} from '../ui'

export interface AudioRoutingMatrixProps {
  library: AudioRoutingLibrary
  onChange: (library: AudioRoutingLibrary) => void
}

type OutputDeviceOption = { deviceId: string; label: string; groupId: string }

async function listOutputDevices(): Promise<OutputDeviceOption[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audiooutput')
    .map((d) => ({
      deviceId: d.deviceId,
      label: d.label || `Output ${d.deviceId.slice(0, 6)}`,
      groupId: d.groupId
    }))
}

/**
 * One-device multichannel routing matrix (VRS-181).
 * Entitlement-gated via audio.routing.multichannel; never creates aggregate multi-device outputs.
 */
export const AudioRoutingMatrix: React.FC<AudioRoutingMatrixProps> = ({ library, onChange }) => {
  const {
    allowed: hasCapability,
    explanation,
    lockMessage
  } = useCapabilityDecision(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)
  const [devices, setDevices] = useState<OutputDeviceOption[]>([])
  const [status, setStatus] = useState<AudioRoutingEngineStatus | null>(null)
  const [toneArmed, setToneArmed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const profile = useMemo(
    () => library.profiles.find((p) => p.id === library.activeProfileId) ?? library.profiles[0]!,
    [library]
  )

  const refreshDevices = useCallback(async () => {
    const list = await listOutputDevices()
    setDevices(list)
  }, [])

  useEffect(() => {
    const unsub = getAudioRoutingEngine().subscribe(setStatus)
    return () => {
      unsub()
      if (holdTimer.current) clearTimeout(holdTimer.current)
      getAudioRoutingEngine().stopTestTone()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void listOutputDevices().then((list) => {
      if (!cancelled) setDevices(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const commitProfile = (next: AudioRoutingProfile): void => {
    onChange(upsertAudioRoutingProfile(library, next))
  }

  const setEnabled = async (enabled: boolean): Promise<void> => {
    if (enabled && !isAudioRoutingActivationAllowed(hasCapability)) {
      setNotice(lockMessage || 'Multichannel routing requires audio.routing.multichannel')
      return
    }
    if (enabled && !profile.device) {
      setNotice('Select one output device first')
      return
    }
    if (enabled && devices.length > 1 && !profile.device) {
      setNotice('v1 routes through one physical interface only — pick a single device')
      return
    }
    const next = { ...profile, enabled, remapNeeded: false }
    commitProfile(next)
    if (enabled) {
      const st = await getAudioRoutingEngine().activate(next)
      if (st.phase === 'failed' || st.phase === 'unavailable') {
        setNotice(st.detail)
        commitProfile({ ...next, enabled: false, remapNeeded: true })
      } else {
        setNotice(null)
      }
    } else {
      await getAudioRoutingEngine().deactivate('disabled')
      setNotice(null)
    }
  }

  const selectDevice = (deviceId: string): void => {
    if (deviceId === '__none__') {
      commitProfile({ ...profile, device: null, enabled: false })
      void getAudioRoutingEngine().deactivate('device cleared')
      return
    }
    const d = devices.find((x) => x.deviceId === deviceId)
    if (!d) return
    // Channel count unknown until context opens — default 2, operator can edit.
    const identity = {
      deviceId: d.deviceId,
      label: d.label,
      groupId: d.groupId,
      channelCount: profile.device?.deviceId === d.deviceId ? profile.device.channelCount : 2
    }
    const reconciled = reconcileProfileWithDevice(profile, identity)
    commitProfile(reconciled)
    if (reconciled.enabled) getAudioRoutingEngine().updateProfile(reconciled)
  }

  const setChannelCount = (count: number): void => {
    if (!profile.device) return
    const device = { ...profile.device, channelCount: Math.min(16, Math.max(2, count)) }
    const next = reconcileProfileWithDevice({ ...profile, device }, device)
    commitProfile(next)
    if (next.enabled) getAudioRoutingEngine().updateProfile(next)
  }

  const toggleRoute = (sourceBus: AudioSourceBusId, hardwareChannel: number): void => {
    const existing = profile.routes.find(
      (r) => r.sourceBus === sourceBus && r.hardwareChannel === hardwareChannel
    )
    let routes = profile.routes
    if (existing) {
      routes = routes.filter((r) => r.id !== existing.id)
    } else {
      routes = [
        ...routes,
        {
          id: `${sourceBus}-hw${hardwareChannel}`,
          sourceBus,
          hardwareChannel,
          gain: 1,
          muted: false,
          stereoPairId: null
        }
      ]
    }
    const next = { ...profile, routes, revision: profile.revision + 1 }
    commitProfile(next)
    if (next.enabled) getAudioRoutingEngine().updateProfile(next)
  }

  const isMapped = (bus: AudioSourceBusId, ch: number): boolean =>
    profile.routes.some((r) => r.sourceBus === bus && r.hardwareChannel === ch && !r.muted)

  const hwCount = profile.device?.channelCount ?? 2
  const sharesMain = clickSharesMainHardware(profile.routes)

  const onTonePointerDown = (): void => {
    holdTimer.current = setTimeout(() => {
      setToneArmed(true)
      const ok = getAudioRoutingEngine().startTestTone('MAIN_L')
      if (!ok) setNotice('Activate routing before test tone')
    }, 800)
  }

  const onTonePointerUp = (): void => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current)
      holdTimer.current = null
    }
    if (!toneArmed) {
      setNotice('Hold Test tone to confirm')
    }
  }

  return (
    <div className="flex flex-col gap-2xs" data-testid="audio-routing-matrix">
      <p className="text-[10px] text-text-muted">
        One physical multichannel interface. Capability:{' '}
        <code className="text-[9px]">{AUDIO_ROUTING_MULTICHANNEL_CAPABILITY}</code>. Click/Cue never
        mix into Main buses — only explicit matrix cells reach hardware.
      </p>

      <div className="flex flex-wrap items-center gap-sm">
        <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
          Profile
          <Select
            value={library.activeProfileId}
            onValueChange={(id) => {
              const next = normaliseAudioRoutingLibrary({ ...library, activeProfileId: id })
              onChange(next)
              const active =
                next.profiles.find((p) => p.id === next.activeProfileId) ?? next.profiles[0]
              if (active?.enabled && active.device) {
                void getAudioRoutingEngine().activate(active)
              } else {
                void getAudioRoutingEngine().deactivate('profile switched')
              }
            }}
          >
            <SelectTrigger className="h-8 w-44 text-xs" data-testid="audio-routing-profile">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {library.profiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
          Output device
          <Select
            value={profile.device?.deviceId ?? '__none__'}
            onValueChange={selectDevice}
            onOpenChange={(open) => {
              if (open) void refreshDevices()
            }}
          >
            <SelectTrigger className="h-8 w-56 text-xs" data-testid="audio-routing-device">
              <SelectValue placeholder="Select device" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Not selected</SelectItem>
              {devices.map((d) => (
                <SelectItem key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-2xs text-[10px] text-text-muted">
          HW channels
          <Input
            type="number"
            min={2}
            max={16}
            className="h-8 w-20 text-xs"
            value={hwCount}
            disabled={!profile.device}
            onChange={(e) => setChannelCount(Number(e.target.value))}
            data-testid="audio-routing-channel-count"
          />
        </label>

        <div className="flex items-center gap-2xs self-end pb-1">
          <Switch
            checked={!!profile.enabled}
            disabled={!profile.enabled && !isAudioRoutingActivationAllowed(hasCapability)}
            onCheckedChange={(v) => void setEnabled(v)}
            aria-label="Enable multichannel routing"
            aria-describedby={!explanation.available ? 'audio-routing-lock' : undefined}
            data-testid="audio-routing-enable"
            data-capability-gate={AUDIO_ROUTING_MULTICHANNEL_CAPABILITY}
          />
          <span className="text-[10px] text-text-muted">Enable routing</span>
        </div>
      </div>

      {devices.length > 1 && (
        <p className="text-[10px] text-text-muted">
          Multiple outputs detected — v1 uses a single selected interface (no aggregate device).
        </p>
      )}

      {profile.remapNeeded && (
        <p className="text-[10px] text-status-warning" role="status">
          Device identity changed — review the matrix before service.
        </p>
      )}

      {sharesMain && (
        <p className="text-[10px] text-status-warning" role="status">
          Click/Cue share hardware channels with Main — intentional only if your I/O requires it.
        </p>
      )}

      {notice && (
        <p
          className="text-[10px] text-status-warning"
          role="status"
          data-testid="audio-routing-notice"
        >
          {notice}
        </p>
      )}
      <CapabilityLockHint id="audio-routing-lock" explanation={explanation} />

      <div className="overflow-x-auto border border-border-subtle rounded-md">
        <table className="text-[9px] w-full border-collapse">
          <thead>
            <tr className="bg-background-elevated">
              <th className="p-1 text-left text-text-muted font-medium">Bus \\ HW</th>
              {Array.from({ length: hwCount }, (_, i) => (
                <th key={i} className="p-1 text-center text-text-muted font-medium">
                  {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AUDIO_SOURCE_BUSES.map((bus) => (
              <tr key={bus} className="border-t border-border-subtle">
                <td className="p-1 font-semibold text-text-secondary whitespace-nowrap">{bus}</td>
                {Array.from({ length: hwCount }, (_, ch) => (
                  <td key={ch} className="p-1 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`h-6 w-6 p-0 rounded border text-[9px] ${
                        isMapped(bus, ch)
                          ? 'bg-action-accent text-white border-transparent hover:bg-action-accent'
                          : 'border-border-subtle text-text-muted hover:bg-background-elevated'
                      }`}
                      aria-label={`Toggle ${bus} to channel ${ch + 1}`}
                      onClick={() => toggleRoute(bus, ch)}
                    >
                      {isMapped(bus, ch) ? '●' : '○'}
                    </Button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2xs items-center">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 text-xs"
          onClick={() => {
            const next = resetProfileRoutesToStereoMain(profile)
            commitProfile(next)
            if (next.enabled) getAudioRoutingEngine().updateProfile(next)
          }}
        >
          Reset to stereo Main
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 text-xs"
          onPointerDown={onTonePointerDown}
          onPointerUp={onTonePointerUp}
          onPointerLeave={onTonePointerUp}
          data-testid="audio-routing-test-tone"
        >
          {status?.testToneActive ? 'Tone active…' : 'Hold: Test tone'}
        </Button>
        {status?.testToneActive && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 text-xs text-status-danger"
            onClick={() => {
              getAudioRoutingEngine().stopTestTone()
              setToneArmed(false)
            }}
          >
            Stop tone
          </Button>
        )}
      </div>

      <p className="text-[10px] text-text-muted" data-testid="audio-routing-status">
        Status: <span className="font-semibold text-text-secondary">{status?.phase ?? '…'}</span>
        {status?.detail ? ` — ${status.detail}` : ''}
        {status?.sampleRate ? ` · ${status.sampleRate} Hz` : ''}
        {status?.latencyMs != null ? ` · ~${status.latencyMs} ms` : ''}
      </p>

      {status?.outputMeters && status.outputMeters.length > 0 && (
        <div className="flex gap-2xs items-end h-8" aria-hidden>
          {status.outputMeters.map((m, i) => (
            <div
              key={i}
              className="w-2 bg-background-elevated border border-border-subtle rounded-sm overflow-hidden h-full flex flex-col justify-end"
            >
              <div
                className="w-full bg-action-accent"
                style={{ height: `${Math.round(Math.min(1, m) * 100)}%` }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
