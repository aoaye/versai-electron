import React from 'react'
import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Button
} from '../../ui'
import { SYSTEM_DEFAULT_AUDIO_DEVICE_ID } from '../../../../../shared/audioCapture'
import type { AudioChannelRole } from '../../../../../shared/audioTopology'
import { useAudioCaptureStore, useAudioTopologyStore, useSettingsStore } from '../../../stores'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { LevelMeter } from '../LevelMeter'
import { ChannelTopologyInspector } from '../../audio/ChannelTopologyInspector'
import { audioCaptureService } from '../../../audio/audioCaptureService'

export interface AudioSectionProps {
  matchingIds: Set<string> | null
}

export const AudioSection: React.FC<AudioSectionProps> = ({ matchingIds }) => {
  const {
    audioCaptureEnabled,
    audioInputDeviceId,
    audioProcessingEnabled,
    audioVadEnabled,
    audioVadSensitivity,
    liveTranscriptVisible,
    updateSettings
  } = useSettingsStore()
  const { devices, levelRms, isCapturing, error } = useAudioCaptureStore()
  const {
    deviceTopology,
    inspecting,
    audition,
    setDeviceTopology,
    patchDeviceChannel,
    toggleSolo,
    toggleMute,
    setInspecting
  } = useAudioTopologyStore()
  const [topologyError, setTopologyError] = React.useState<string | null>(null)
  const [topologyLoading, setTopologyLoading] = React.useState(false)
  const show = (id: string): boolean => isSettingsRowVisible(id, matchingIds)
  const enabled = Boolean(audioCaptureEnabled)
  const processing = audioProcessingEnabled !== false
  const vadEnabled = audioVadEnabled !== false
  const vadSensitivity =
    typeof audioVadSensitivity === 'number' ? Math.max(0, Math.min(1, audioVadSensitivity)) : 0.35
  const selectedDevice = audioInputDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID

  const inspectSelectedDevice = React.useCallback(async () => {
    setTopologyLoading(true)
    setTopologyError(null)
    try {
      const deviceId =
        selectedDevice === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? undefined : selectedDevice
      const topology = await audioCaptureService.inspectDeviceTopology(deviceId)
      setDeviceTopology(deviceId ?? SYSTEM_DEFAULT_AUDIO_DEVICE_ID, topology)
      setInspecting(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setTopologyError(message || 'Could not inspect device topology.')
      setDeviceTopology(null, null)
    } finally {
      setTopologyLoading(false)
    }
  }, [selectedDevice, setDeviceTopology, setInspecting])

  return (
    <SettingsSectionChrome
      title="Live Audio"
      description="Microphone input for live transcription. Turning capture off does not uninstall models."
    >
      <SettingsRow id="live-audio-capture" visible={show('live-audio-capture')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="live-audio-capture-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Enable audio capture
            </Label>
            <p className="text-[10px] text-text-muted">
              Starts the selected microphone. Disable anytime without removing transcription models.
            </p>
          </div>
          <Switch
            id="live-audio-capture-toggle"
            checked={enabled}
            onCheckedChange={(checked) => {
              void updateSettings({ audioCaptureEnabled: checked })
            }}
            aria-label="Enable audio capture"
            data-testid="live-audio-capture-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="live-transcript-visible" visible={show('live-transcript-visible')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="live-transcript-visible-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Show live transcript
            </Label>
            <p className="text-[10px] text-text-muted">
              Operator panel in the output column. Hiding it does not stop capture or transcription.
            </p>
          </div>
          <Switch
            id="live-transcript-visible-toggle"
            checked={liveTranscriptVisible !== false}
            onCheckedChange={(checked) => {
              void updateSettings({ liveTranscriptVisible: checked })
            }}
            aria-label="Show live transcript"
            data-testid="live-transcript-visible-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="live-audio-device" visible={show('live-audio-device')}>
        <Label className="text-xs font-semibold text-text-secondary">Input device</Label>
        <p className="text-[10px] text-text-muted">
          Choose the pulpit mic or mixer feed. Device names appear after microphone access is
          granted.
        </p>
        <Select
          value={selectedDevice}
          onValueChange={(value) => {
            void updateSettings({
              audioInputDeviceId: value === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? '' : value
            })
            setDeviceTopology(null, null)
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="Input device"
            data-testid="live-audio-device-select"
          >
            <SelectValue placeholder="System default" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SYSTEM_DEFAULT_AUDIO_DEVICE_ID}>System default</SelectItem>
            {audioInputDeviceId &&
            !devices.some((device) => device.deviceId === audioInputDeviceId) ? (
              <SelectItem value={audioInputDeviceId}>Saved microphone</SelectItem>
            ) : null}
            {devices
              .filter(
                (device) => device.deviceId && device.deviceId !== SYSTEM_DEFAULT_AUDIO_DEVICE_ID
              )
              .map((device) => (
                <SelectItem key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="live-audio-meter" visible={show('live-audio-meter')}>
        <span className="text-xs font-semibold text-text-secondary">Input level</span>
        <LevelMeter
          value={levelRms}
          enabled={enabled}
          capturing={isCapturing}
          failed={Boolean(error)}
        />
        {error ? (
          <p className="text-[10px] text-status-danger" data-testid="live-audio-error" role="alert">
            {error}
          </p>
        ) : null}
      </SettingsRow>

      <SettingsRow id="live-audio-topology" visible={show('live-audio-topology')}>
        <div className="flex items-center justify-between gap-sm max-w-lg mb-2xs">
          <div className="flex flex-col gap-2xs">
            <span className="text-xs font-semibold text-text-secondary">
              Input channel topology
            </span>
            <p className="text-[10px] text-text-muted">
              Inspect every available channel without changing Live routing. Labels apply for this
              session.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-[11px]"
            disabled={topologyLoading}
            onClick={() => {
              void inspectSelectedDevice()
            }}
            data-testid="live-audio-inspect-topology"
          >
            {topologyLoading ? 'Inspecting…' : 'Inspect channels'}
          </Button>
        </div>
        {topologyError ? (
          <p className="text-[10px] text-status-danger" role="alert">
            {topologyError}
          </p>
        ) : null}
        {deviceTopology ? (
          <ChannelTopologyInspector
            topology={deviceTopology}
            inspecting={inspecting}
            audition={{
              soloChannelIds: audition.soloChannelIds,
              mutedChannelIds: audition.mutedChannelIds,
              onToggleSolo: toggleSolo,
              onToggleMute: toggleMute
            }}
            onRename={(channelId, name) => patchDeviceChannel(channelId, { name })}
            onSetRole={(channelId, role) =>
              patchDeviceChannel(channelId, { role: role as AudioChannelRole })
            }
          />
        ) : null}
      </SettingsRow>

      <SettingsRow id="live-audio-processing" visible={show('live-audio-processing')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="live-audio-processing-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Microphone processing
            </Label>
            <p className="text-[10px] text-text-muted">
              Echo cancellation, noise suppression, and automatic gain. Turn off for a clean mixer
              or USB interface feed.
            </p>
          </div>
          <Switch
            id="live-audio-processing-toggle"
            checked={processing}
            onCheckedChange={(checked) => {
              void updateSettings({ audioProcessingEnabled: checked })
            }}
            aria-label="Microphone processing"
            data-testid="live-audio-processing-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="live-audio-vad" visible={show('live-audio-vad')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="live-audio-vad-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Voice activity detection
            </Label>
            <p className="text-[10px] text-text-muted">
              Marks speech start and end for transcription timing. Does not decide verse boundaries.
            </p>
          </div>
          <Switch
            id="live-audio-vad-toggle"
            checked={vadEnabled}
            onCheckedChange={(checked) => {
              void updateSettings({ audioVadEnabled: checked })
            }}
            aria-label="Voice activity detection"
            data-testid="live-audio-vad-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="live-audio-vad-sensitivity" visible={show('live-audio-vad-sensitivity')}>
        <Label
          htmlFor="live-audio-vad-sensitivity"
          className="text-xs font-semibold text-text-secondary"
        >
          VAD sensitivity
        </Label>
        <p className="text-[10px] text-text-muted">
          Lower is more conservative in noisy rooms. Higher detects quieter speech sooner.
        </p>
        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range input; no Input range variant yet */}
        <input
          id="live-audio-vad-sensitivity"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={vadSensitivity}
          disabled={!vadEnabled}
          onChange={(event) => {
            void updateSettings({ audioVadSensitivity: Number(event.target.value) })
          }}
          aria-label="VAD sensitivity"
          data-testid="live-audio-vad-sensitivity"
          className="mt-2xs w-full max-w-sm accent-action-primary"
        />
        <p
          className="text-[10px] text-text-muted mt-2xs"
          data-testid="live-audio-vad-sensitivity-value"
        >
          {Math.round(vadSensitivity * 100)}%
        </p>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
