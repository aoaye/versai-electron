import { updateIntegration } from './updateIntegration'
import React, { useMemo, useState } from 'react'
import {
  Badge,
  Button,
  InfoTooltip,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch
} from '../../ui'
import { SettingsFieldLabel, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { useMidiControlPanelState } from '../../../hooks/useMidiControl'
import { getMidiControlRuntime } from '../../../midiControl/midiControlRuntime'

export interface MidiControlPanelProps {
  matchingIds: Set<string> | null
}

const LEARN_COMMANDS = [
  'live.take',
  'live.next',
  'live.previous',
  'live.clear',
  'live.blackout',
  'timer.start',
  'timer.stop'
] as const

const FEEDBACK_EVENTS = [
  { id: '', label: 'None' },
  { id: 'feedback.automation_available', label: 'Automation available (boolean → CC)' }
] as const

export const MidiControlPanel: React.FC<MidiControlPanelProps> = ({ matchingIds }) => {
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const { status, refresh } = useMidiControlPanelState()
  const [commandId, setCommandId] = useState<string>('live.next')
  const [error, setError] = useState<string | null>(null)
  const [attachPortId, setAttachPortId] = useState<string>('')
  const [feedbackEventId, setFeedbackEventId] = useState<string>('')
  const [feedbackOutputPortId, setFeedbackOutputPortId] = useState<string>('')
  const [feedbackCc, setFeedbackCc] = useState<string>('7')

  const inputPorts = useMemo(
    () => (status?.ports ?? []).filter((p) => p.role === 'input'),
    [status?.ports]
  )
  const outputPorts = useMemo(
    () => (status?.ports ?? []).filter((p) => p.role === 'output'),
    [status?.ports]
  )

  const setAppEnabled = (enabled: boolean): Promise<void> =>
    updateIntegration({ midiControl: { enabled } }, refresh, setError)

  const setProfileEnabled = async (enabled: boolean): Promise<void> => {
    const res = await window.api?.midiControl?.setEnabled?.(enabled)
    if (res && !res.success) {
      setError(res.error?.message ?? 'Unable to update MIDI profile')
      return
    }
    await refresh()
  }

  const startLearn = async (): Promise<void> => {
    const res = await window.api?.midiControl?.startLearn?.()
    if (res && !res.success) {
      setError(res.error?.message ?? 'Learn blocked')
      return
    }
    await refresh()
  }

  const cancelLearn = async (): Promise<void> => {
    const result = await window.api?.midiControl?.cancelLearn?.()
    if (!result?.success) {
      setError(result?.error?.message ?? 'Unable to cancel MIDI learn.')
      return
    }
    setError(null)
    await refresh()
  }

  const confirmLearn = async (): Promise<void> => {
    const cc = Number.parseInt(feedbackCc, 10)
    if (feedbackEventId && !feedbackOutputPortId) {
      setError('Select a MIDI output port for feedback')
      return
    }
    const res = await window.api?.midiControl?.confirmLearn?.({
      commandId,
      feedbackEventId: feedbackEventId || null,
      feedbackOut:
        feedbackEventId && feedbackOutputPortId && Number.isFinite(cc)
          ? { kind: 'cc', channel: 1, data1: cc }
          : null,
      feedbackOutputPortId: feedbackEventId ? feedbackOutputPortId || null : null
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Confirm failed')
      return
    }
    setError(null)
    setFeedbackEventId('')
    setFeedbackOutputPortId('')
    await refresh()
  }

  const removeMapping = async (mappingId: string): Promise<void> => {
    const result = await window.api?.midiControl?.removeMapping?.(mappingId)
    if (!result?.success) {
      setError(result?.error?.message ?? 'Unable to remove MIDI mapping.')
      return
    }
    setError(null)
    await refresh()
  }

  const attachDevice = async (bindingId: string): Promise<void> => {
    if (!attachPortId) return
    const port = inputPorts.find((p) => p.portId === attachPortId)
    const res = await window.api?.midiControl?.attachDevice?.({
      bindingId,
      portId: attachPortId,
      nameHint: port?.name ?? null,
      manufacturerHint: port?.manufacturer ?? null
    })
    if (res && !res.success) {
      setError(res.error?.message ?? 'Attach failed')
      return
    }
    setAttachPortId('')
    await getMidiControlRuntime().refreshStatus()
    await refresh()
  }

  const profile = status?.profile
  const capture = status?.pendingCapture
  const adminAllowed = status?.adminAllowed === true
  const unbound = profile?.devices.filter((d) => d.matchState !== 'bound') ?? []

  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-status-danger break-words">
          {error}
        </p>
      )}
      <SettingsRow id="midi-control-enable" visible={show('midi-control-enable')}>
        <div className="flex flex-col gap-xs">
          <div className="flex items-center justify-between gap-sm">
            <div className="flex items-center gap-xs flex-wrap">
              <Label className="text-xs font-semibold text-text-secondary">MIDI control</Label>
              {status?.midiAvailable === false ? (
                <Badge variant="neutral" size="xs">
                  Web MIDI unavailable
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-xs shrink-0">
              <InfoTooltip
                side="left"
                label="MIDI control information"
                content="Map MIDI notes, CCs, and transport controls to VersAI actions while the app is open."
              />
              <Switch
                checked={status?.settingsEnabled === true}
                onCheckedChange={(v) => void setAppEnabled(v)}
                aria-label="MIDI control"
                data-testid="midi-control-settings-enabled"
              />
            </div>
          </div>
        </div>
      </SettingsRow>

      <SettingsRow id="midi-control-profile" visible={show('midi-control-profile')}>
        <div className="flex items-center justify-between gap-sm">
          <SettingsFieldLabel
            label="Profile armed"
            tooltip={
              adminAllowed
                ? 'Arms saved MIDI bindings for incoming hardware events.'
                : 'Mapping administration requires the MIDI integration capability. Saved profiles stay on disk if access is revoked.'
            }
          />
          <Switch
            checked={profile?.enabled === true}
            disabled={!adminAllowed}
            onCheckedChange={(v) => void setProfileEnabled(v)}
            aria-label="MIDI profile armed"
            data-testid="midi-control-profile-enabled"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="midi-control-devices" visible={show('midi-control-devices')}>
        <div className="flex flex-col gap-sm">
          <SettingsFieldLabel
            label="Devices"
            tooltip="Bound MIDI hardware ports. If a port ID changes, re-attach it explicitly."
          />
          {!profile?.devices.length ? (
            <p className="text-xs text-text-muted">
              No bindings yet — use Learn to attach a controller.
            </p>
          ) : (
            <ul className="flex flex-col gap-2xs">
              {profile.devices.map((d) => (
                <li
                  key={d.bindingId}
                  className="text-xs border border-border-subtle rounded-md px-sm py-2xs text-text-secondary flex items-center justify-between gap-sm"
                  data-testid={`midi-device-${d.matchState}`}
                >
                  <span>{d.nameHint ?? d.bindingId}</span>
                  <Badge variant={d.matchState === 'bound' ? 'success' : 'warning'} size="xs">
                    {d.matchState}
                    {d.matchState !== 'bound' ? ' (inactive)' : ''}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {unbound.length > 0 && adminAllowed ? (
            <div className="flex flex-col gap-2xs">
              <p className="text-xs text-text-muted">
                Select the matching input port to re-attach an unbound device.
              </p>
              <Select value={attachPortId || undefined} onValueChange={setAttachPortId}>
                <SelectTrigger size="sm" data-testid="midi-control-attach-port">
                  <SelectValue placeholder="Select input port" />
                </SelectTrigger>
                <SelectContent>
                  {inputPorts.map((p) => (
                    <SelectItem key={p.portId} value={p.portId}>
                      {p.name ?? p.portId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unbound.map((d) => (
                <Button
                  key={d.bindingId}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!attachPortId}
                  onClick={() => void attachDevice(d.bindingId)}
                >
                  Attach to {d.nameHint ?? d.bindingId}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="midi-control-learn" visible={show('midi-control-learn')}>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center justify-between gap-sm">
            <SettingsFieldLabel
              label="Learn"
              tooltip="Listen for a physical MIDI press or knob turn, then assign it to a VersAI action."
            />
            <div className="flex gap-sm shrink-0">
              {status?.learnActive ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => void cancelLearn()}>
                  Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!adminAllowed}
                  onClick={() => void startLearn()}
                  data-testid="midi-control-start-learn"
                >
                  Start learn
                </Button>
              )}
            </div>
          </div>
          {status?.learnActive ? (
            <p className="text-xs text-text-muted">Waiting for a MIDI message…</p>
          ) : null}
          {capture ? (
            <div
              className="border border-border-subtle rounded-md px-sm py-sm flex flex-col gap-sm"
              data-testid="midi-control-learn-capture"
            >
              <p className="text-xs text-text-secondary">
                Captured {capture.message.kind}
                {capture.message.channel != null ? ` ch ${capture.message.channel}` : ''}
                {capture.message.data1 != null ? ` #${capture.message.data1}` : ''} from{' '}
                {capture.nameHint ?? capture.bindingId}
              </p>
              <label className="text-xs text-text-muted flex flex-col gap-2xs">
                Command
                <Select value={commandId} onValueChange={setCommandId}>
                  <SelectTrigger size="sm" data-testid="midi-control-learn-command">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEARN_COMMANDS.map((id) => (
                      <SelectItem key={id} value={id}>
                        {id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="text-xs text-text-muted flex flex-col gap-2xs">
                Feedback (optional)
                <Select
                  value={feedbackEventId || 'none'}
                  onValueChange={(v) => setFeedbackEventId(v === 'none' ? '' : v)}
                >
                  <SelectTrigger size="sm" data-testid="midi-control-learn-feedback">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FEEDBACK_EVENTS.map((ev) => (
                      <SelectItem key={ev.id || 'none'} value={ev.id || 'none'}>
                        {ev.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              {feedbackEventId ? (
                <>
                  <label className="text-xs text-text-muted flex flex-col gap-2xs">
                    Feedback output port
                    <Select
                      value={feedbackOutputPortId || undefined}
                      onValueChange={setFeedbackOutputPortId}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue placeholder="Select MIDI output" />
                      </SelectTrigger>
                      <SelectContent>
                        {outputPorts.map((p) => (
                          <SelectItem key={p.portId} value={p.portId}>
                            {p.name ?? p.portId}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="text-xs text-text-muted flex flex-col gap-2xs">
                    Feedback CC number
                    <Select value={feedbackCc} onValueChange={setFeedbackCc}>
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['1', '7', '16', '64'].map((n) => (
                          <SelectItem key={n} value={n}>
                            CC {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                </>
              ) : null}
              <Button
                type="button"
                size="sm"
                disabled={!adminAllowed}
                onClick={() => void confirmLearn()}
                data-testid="midi-control-confirm-learn"
              >
                Confirm binding
              </Button>
            </div>
          ) : null}
        </div>
      </SettingsRow>

      <SettingsRow id="midi-control-mappings" visible={show('midi-control-mappings')}>
        <div className="flex flex-col gap-sm">
          <SettingsFieldLabel
            label="Mappings"
            tooltip="Saved MIDI-to-command rules active while MIDI control is enabled and armed."
          />
          {!profile?.mappings.length ? (
            <p className="text-xs text-text-muted">No mappings saved.</p>
          ) : (
            <ul className="flex flex-col gap-2xs">
              {profile.mappings.map((m) => (
                <li
                  key={m.mappingId}
                  className="flex items-center justify-between gap-sm text-xs border border-border-subtle rounded-md px-sm py-2xs"
                >
                  <span className="text-text-secondary">
                    {m.label ?? m.commandId} · {m.filter.kinds.join(',')}
                    {m.feedbackEventId ? ` · feedback ${m.feedbackEventId}` : ''}
                  </span>
                  {adminAllowed ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void removeMapping(m.mappingId)}
                    >
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </SettingsRow>
    </>
  )
}
