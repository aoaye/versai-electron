import React from 'react'
import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Button,
  Input
} from '../../ui'
import {
  SYSTEM_DEFAULT_AUDIO_DEVICE_ID,
  normalizeInputChannelMode,
  type InputChannelMode
} from '../../../../../shared/audioCapture'
import type { AudioChannelRole } from '../../../../../shared/audioTopology'
import type { EmbeddingModelTier, RetrievalModelSnapshot } from '../../../../../shared/types'
import {
  AUTOMATION_LEVELS,
  automationLevelAvailability,
  automationLevelLabel,
  automationLevelStatusSuffix,
  type AutomationLevel
} from '../../../../../shared/liveSuggestions/automation'
import { useAudioCaptureStore, useAudioTopologyStore, useSettingsStore } from '../../../stores'
import { useServiceRecordingStore } from '../../../stores/serviceRecordingStore'
import { SettingsSectionChrome, SettingsRow } from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { LevelMeter } from '../LevelMeter'
import { ChannelTopologyInspector } from '../../audio/ChannelTopologyInspector'
import { AudioRoutingMatrix } from '../../audio/AudioRoutingMatrix'
import { audioCaptureService } from '../../../audio/audioCaptureService'

export interface AudioSectionProps {
  matchingIds: Set<string> | null
}

type TimeCodeFrameRateSetting = NonNullable<
  ReturnType<typeof useSettingsStore.getState>['ltcExpectedFrameRate']
>

const FRAME_RATE_OPTIONS: Array<{ value: TimeCodeFrameRateSetting; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: '23.976', label: '23.976 fps' },
  { value: '24', label: '24 fps' },
  { value: '25', label: '25 fps' },
  { value: '29.97-ND', label: '29.97 fps (non-drop)' },
  { value: '29.97-DF', label: '29.97 fps (drop-frame)' },
  { value: '30', label: '30 fps' }
]

export const AudioSection: React.FC<AudioSectionProps> = ({ matchingIds }) => {
  const {
    audioCaptureEnabled,
    audioInputDeviceId,
    audioProcessingEnabled,
    audioChannelMode,
    audioVadEnabled,
    audioVadSensitivity,
    liveTranscriptVisible,
    liveTranscriptionBackend,
    recordingEnabledDefault,
    recordingRetentionDays,
    recordingMaxGb,
    transcriptRetentionMode,
    transcriptRetentionDays,
    automationLevel,
    liveSuggestionDiagnosticsEnabled,
    lyricTrackingDiagnosticsEnabled,
    ltcEnabled,
    ltcAudioDeviceId,
    ltcChannelIndex,
    ltcExpectedFrameRate,
    mtcEnabled,
    mtcMidiPortId,
    mtcExpectedFrameRate,
    timeCodeUserOffsetUs,
    timeCodeFreewheelMs,
    timeCodeDiagnosticsEnabled,
    audioRouting,
    updateSettings
  } = useSettingsStore()
  const { devices, levelRms, isCapturing, error } = useAudioCaptureStore()
  const wipeAllRecordings = useServiceRecordingStore((s) => s.wipeAll)
  const [retrievalSnapshot, setRetrievalSnapshot] = React.useState<RetrievalModelSnapshot | null>(
    null
  )
  const [retrievalBusy, setRetrievalBusy] = React.useState(false)
  const [retrievalDownloading, setRetrievalDownloading] = React.useState(false)
  const [retrievalError, setRetrievalError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    const listModels = window.api?.retrieval?.listModels
    if (!listModels) return
    void listModels()
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setRetrievalSnapshot(res.data)
        }
      })
      .catch(() => {
        // Ignore mount-time lookup failure when retrieval bridge is unavailable
      })
    return () => {
      cancelled = true
    }
  }, [])

  const desiredRetrievalTier: 'balanced' | 'accurate' =
    retrievalSnapshot?.desiredTier === 'accurate' ? 'accurate' : 'balanced'
  const accurateRetrievalModel = retrievalSnapshot?.models.find(
    (m) => m.manifest.tier === 'accurate'
  )
  const recordingError = useServiceRecordingStore((s) => s.lastError)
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
  const selectedDeviceInfo = devices.find((device) => device.deviceId === audioInputDeviceId)
  const detectedChannelCount =
    deviceTopology?.channelCount ?? selectedDeviceInfo?.topology?.channelCount ?? 1
  const currentChannelMode = normalizeInputChannelMode(audioChannelMode)
  const showChannelModeRow = detectedChannelCount > 1 || currentChannelMode !== 'mono-mix'
  const selectedAutomationLevel = automationLevel ?? 'suggestions_only'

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
              Operator panel in the left stack. Hiding it does not stop capture or transcription.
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

      <SettingsRow id="live-transcription-backend" visible={show('live-transcription-backend')}>
        <Label className="text-xs font-semibold text-text-secondary">
          Live transcription backend
        </Label>
        <p className="text-[10px] text-text-muted">
          Streaming Zipformer (default, low-latency with Bible hotwords) for everyday use. Moonshine
          base (2 s windows) is available as a fallback; changing backend restarts capture ASR.
        </p>
        <Select
          value={liveTranscriptionBackend === 'moonshine-base' ? 'moonshine-base' : 'zipformer-en'}
          onValueChange={(value) => {
            void updateSettings({
              liveTranscriptionBackend:
                value === 'moonshine-base' ? 'moonshine-base' : 'zipformer-en'
            })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="Live transcription backend"
            data-testid="live-transcription-backend-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="zipformer-en">Streaming Zipformer (fast)</SelectItem>
            <SelectItem value="moonshine-base">Moonshine base (fallback)</SelectItem>
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="live-retrieval-quality" visible={show('live-retrieval-quality')}>
        <Label className="text-xs font-semibold text-text-secondary">
          Scripture search quality
        </Label>
        <p className="text-[10px] text-text-muted">
          Choose between instant built-in offline matching or an optional multilingual download for
          paraphrases and non-English services.
        </p>
        <div className="mt-2xs flex flex-wrap items-center gap-2">
          <Select
            value={desiredRetrievalTier}
            disabled={retrievalBusy}
            onValueChange={(value) => {
              const tier: EmbeddingModelTier = value === 'accurate' ? 'accurate' : 'balanced'
              const setTier = window.api?.retrieval?.setDesiredTier
              if (!setTier) return
              setRetrievalBusy(true)
              setRetrievalError(null)
              void setTier(tier)
                .then((res) => {
                  if (res.success && res.data) {
                    setRetrievalSnapshot(res.data)
                  } else {
                    setRetrievalError(res.error?.message ?? 'Could not update search quality.')
                  }
                })
                .catch((err) => {
                  setRetrievalError(
                    err instanceof Error ? err.message : 'Could not update search quality.'
                  )
                })
                .finally(() => setRetrievalBusy(false))
            }}
          >
            <SelectTrigger
              className="max-w-sm h-8 text-xs"
              aria-label="Scripture search quality"
              data-testid="live-retrieval-quality-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="balanced">Balanced — Instant Offline (Bundled)</SelectItem>
              <SelectItem value="accurate">Accurate / Multilingual — Optional Download</SelectItem>
            </SelectContent>
          </Select>
          {desiredRetrievalTier === 'accurate' &&
          accurateRetrievalModel &&
          !accurateRetrievalModel.modelInstalled ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 text-xs"
              disabled={retrievalBusy}
              data-testid="live-retrieval-quality-download"
              onClick={() => {
                const installModel = window.api?.retrieval?.installModel
                if (!installModel) return
                setRetrievalBusy(true)
                setRetrievalDownloading(true)
                setRetrievalError(null)
                void installModel(accurateRetrievalModel.manifest.id)
                  .then((res) => {
                    if (res.success && res.data) {
                      setRetrievalSnapshot(res.data)
                    } else {
                      setRetrievalError(res.error?.message ?? 'Could not download search model.')
                    }
                  })
                  .catch((err) => {
                    setRetrievalError(
                      err instanceof Error ? err.message : 'Could not download search model.'
                    )
                  })
                  .finally(() => {
                    setRetrievalBusy(false)
                    setRetrievalDownloading(false)
                  })
              }}
            >
              {retrievalDownloading ? 'Downloading...' : 'Download'}
            </Button>
          ) : null}
        </div>
        {retrievalError ? (
          <p className="mt-1 text-[10px] text-danger" data-testid="live-retrieval-quality-error">
            {retrievalError}
          </p>
        ) : null}
      </SettingsRow>

      <SettingsRow id="live-automation-level" visible={show('live-automation-level')}>
        <Label className="text-xs font-semibold text-text-secondary">Automation level</Label>
        <p className="text-[10px] text-text-muted">
          Suggestions only is active. Automatic slide selection and display for lyrics and scripture
          remain locked until field calibration is approved.
        </p>
        <Select
          value={selectedAutomationLevel}
          onValueChange={(value) => {
            void updateSettings({ automationLevel: value as AutomationLevel })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="Automation level"
            data-testid="live-automation-level-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AUTOMATION_LEVELS.map((level) => {
              const available = automationLevelAvailability(level) === 'available'
              return (
                <SelectItem
                  key={level}
                  value={level}
                  disabled={!available}
                  data-testid={`live-automation-level-${level}`}
                >
                  {automationLevelLabel(level)}
                  {automationLevelStatusSuffix(level)}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="live-suggestion-diagnostics" visible={show('live-suggestion-diagnostics')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="live-suggestion-diagnostics-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Live suggestion diagnostics
            </Label>
            <p className="text-[10px] text-text-muted">
              Shows trigger history, retrieval stats, and tracker state inside the live transcript
              pane on the left. Export JSON for support or tuning sessions.
            </p>
          </div>
          <Switch
            id="live-suggestion-diagnostics-toggle"
            checked={liveSuggestionDiagnosticsEnabled === true}
            onCheckedChange={(checked) => {
              void updateSettings({ liveSuggestionDiagnosticsEnabled: checked })
            }}
            aria-label="Live suggestion diagnostics"
            data-testid="live-suggestion-diagnostics-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="lyric-tracking-diagnostics" visible={show('lyric-tracking-diagnostics')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="lyric-tracking-diagnostics-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Lyric tracking diagnostics
            </Label>
            <p className="text-[10px] text-text-muted">
              Developer panel for evidence, transitions, queues, and latency during Live song
              tracking. Exports are redacted by default.
            </p>
          </div>
          <Switch
            id="lyric-tracking-diagnostics-toggle"
            checked={lyricTrackingDiagnosticsEnabled === true}
            onCheckedChange={(checked) => {
              void updateSettings({ lyricTrackingDiagnosticsEnabled: checked })
            }}
            aria-label="Lyric tracking diagnostics"
            data-testid="lyric-tracking-diagnostics-toggle"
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

      <SettingsRow
        id="live-audio-channel-mode"
        visible={show('live-audio-channel-mode') && showChannelModeRow}
      >
        <Label className="text-xs font-semibold text-text-secondary">Input channel</Label>
        <p className="text-[10px] text-text-muted">
          For bilingual or interpreter setups feeding two mics into stereo Left/Right, isolate the
          channel you want transcribed.
        </p>
        <Select
          value={currentChannelMode}
          onValueChange={(value) => {
            void updateSettings({
              audioChannelMode: normalizeInputChannelMode(value as InputChannelMode)
            })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="Input channel"
            data-testid="live-audio-channel-mode-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="mono-mix">All Channels (Standard)</SelectItem>
            <SelectItem value="left-only">Left Channel Only (Ch 1)</SelectItem>
            <SelectItem value="right-only">Right Channel Only (Ch 2)</SelectItem>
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

      <SettingsRow id="audio-routing-matrix" visible={show('audio-routing-matrix')}>
        <span className="text-xs font-semibold text-text-secondary">
          Multichannel output routing
        </span>
        <p className="text-[10px] text-text-muted mb-2xs">
          Map Main / Click / Cue / stems to one physical interface. Device loss silences routed
          audio without falling back to the OS default.
        </p>
        <AudioRoutingMatrix
          library={audioRouting}
          onChange={(next) => void updateSettings({ audioRouting: next })}
        />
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

      <SettingsRow id="service-recording-default" visible={show('service-recording-default')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="service-recording-default-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Record services by default
            </Label>
            <p className="text-[10px] text-text-muted">
              Local preference only. A preflight dialog discloses this before each recording; you
              can override for that run without changing this setting. Off by default.
            </p>
          </div>
          <Switch
            id="service-recording-default-toggle"
            checked={recordingEnabledDefault === true}
            onCheckedChange={(checked) => {
              void updateSettings({ recordingEnabledDefault: checked })
            }}
            aria-label="Record services by default"
            data-testid="service-recording-default-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow
        id="service-recording-retention-days"
        visible={show('service-recording-retention-days')}
      >
        <Label
          htmlFor="service-recording-retention-days"
          className="text-xs font-semibold text-text-secondary"
        >
          Recording retention (days)
        </Label>
        <p className="text-[10px] text-text-muted">
          Delete local recordings older than this many days. Set 0 to disable age-based deletion.
        </p>
        <Input
          id="service-recording-retention-days"
          type="number"
          min={0}
          max={3650}
          value={recordingRetentionDays}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ recordingRetentionDays: Math.max(0, Math.floor(value)) })
          }}
          aria-label="Recording retention days"
          data-testid="service-recording-retention-days"
          className="mt-2xs max-w-[8rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="service-recording-max-gb" visible={show('service-recording-max-gb')}>
        <Label
          htmlFor="service-recording-max-gb"
          className="text-xs font-semibold text-text-secondary"
        >
          Recording storage cap (GB)
        </Label>
        <p className="text-[10px] text-text-muted">
          Soft cap on total recording size. Oldest files are removed first. Set 0 to disable.
        </p>
        <Input
          id="service-recording-max-gb"
          type="number"
          min={0}
          max={1000}
          step={1}
          value={recordingMaxGb}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ recordingMaxGb: Math.max(0, value) })
          }}
          aria-label="Recording storage cap in gigabytes"
          data-testid="service-recording-max-gb"
          className="mt-2xs max-w-[8rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="transcript-retention-mode" visible={show('transcript-retention-mode')}>
        <Label
          htmlFor="transcript-retention-mode"
          className="text-xs font-semibold text-text-secondary"
        >
          Transcript retention
        </Label>
        <p className="text-[10px] text-text-muted">
          Controls whether committed live transcript text is stored locally for a service run. Off
          by default. Separate from audio recording. Nothing is uploaded.
        </p>
        <Select
          value={transcriptRetentionMode}
          onValueChange={(value) => {
            if (value !== 'OFF' && value !== 'SESSION_ONLY' && value !== 'SAVE_LOCAL') return
            void updateSettings({ transcriptRetentionMode: value })
          }}
        >
          <SelectTrigger
            id="transcript-retention-mode"
            className="mt-2xs max-w-sm h-8 text-xs"
            data-testid="transcript-retention-mode"
            aria-label="Transcript retention mode"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="OFF">Off (no local transcript storage)</SelectItem>
            <SelectItem value="SESSION_ONLY">Session only (delete at service end)</SelectItem>
            <SelectItem value="SAVE_LOCAL">Save locally (age prune)</SelectItem>
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="transcript-retention-days" visible={show('transcript-retention-days')}>
        <Label
          htmlFor="transcript-retention-days"
          className="text-xs font-semibold text-text-secondary"
        >
          Saved transcript retention (days)
        </Label>
        <p className="text-[10px] text-text-muted">
          When Save locally is selected, delete closed transcript sessions older than this many
          days. Set 0 to disable age-based deletion.
        </p>
        <Input
          id="transcript-retention-days"
          type="number"
          min={0}
          max={3650}
          value={transcriptRetentionDays}
          disabled={transcriptRetentionMode !== 'SAVE_LOCAL'}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ transcriptRetentionDays: Math.max(0, Math.floor(value)) })
          }}
          aria-label="Saved transcript retention days"
          data-testid="transcript-retention-days"
          className="mt-2xs max-w-[8rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="time-code-ltc-enabled" visible={show('time-code-ltc-enabled')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="time-code-ltc-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Ingest SMPTE LTC
            </Label>
            <p className="text-[10px] text-text-muted">
              Decode SMPTE LTC from a selected audio channel. Off by default. Never advances slides
              or seeks media in this release.
            </p>
          </div>
          <Switch
            id="time-code-ltc-toggle"
            checked={ltcEnabled === true}
            onCheckedChange={(checked) => {
              void updateSettings({ ltcEnabled: checked })
            }}
            aria-label="Ingest SMPTE LTC"
            data-testid="time-code-ltc-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="time-code-ltc-device" visible={show('time-code-ltc-device')}>
        <Label className="text-xs font-semibold text-text-secondary">
          LTC device filter (optional)
        </Label>
        <p className="text-[10px] text-text-muted">
          LTC decodes from the selected channel of your live capture device — VersAI does not open a
          second input stack. Leave this on &ldquo;No device selected&rdquo; for LTC to follow
          whatever input the live capture uses. Pick a device here to require an exact match; if it
          disagrees with the live capture device, LTC reports DISCONNECTED instead of silently
          reading the wrong input.
        </p>
        <Select
          value={ltcAudioDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID}
          onValueChange={(value) => {
            void updateSettings({
              ltcAudioDeviceId: value === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? '' : value
            })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="LTC audio device"
            data-testid="time-code-ltc-device-select"
          >
            <SelectValue placeholder="No device selected" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={SYSTEM_DEFAULT_AUDIO_DEVICE_ID}>No device selected</SelectItem>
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

      <SettingsRow id="time-code-ltc-channel" visible={show('time-code-ltc-channel')}>
        <Label
          htmlFor="time-code-ltc-channel"
          className="text-xs font-semibold text-text-secondary"
        >
          LTC channel index (primary control)
        </Label>
        <p className="text-[10px] text-text-muted">
          0-based channel index within the live capture input. This is the primary LTC control: LTC
          always taps the live capture device — the field above is only a device filter. Use the
          topology inspector to identify which channel of your interface carries LTC.
        </p>
        <Input
          id="time-code-ltc-channel"
          type="number"
          min={0}
          max={63}
          value={ltcChannelIndex ?? 0}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ ltcChannelIndex: Math.max(0, Math.floor(value)) })
          }}
          aria-label="LTC channel index"
          data-testid="time-code-ltc-channel"
          className="mt-2xs max-w-[8rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="time-code-ltc-frame-rate" visible={show('time-code-ltc-frame-rate')}>
        <Label className="text-xs font-semibold text-text-secondary">LTC expected rate</Label>
        <p className="text-[10px] text-text-muted">
          Auto accepts whatever rate the decoder observes. Explicit rates flag mismatches in the
          diagnostics panel.
        </p>
        <Select
          value={ltcExpectedFrameRate ?? 'auto'}
          onValueChange={(value) => {
            void updateSettings({
              ltcExpectedFrameRate: value as TimeCodeFrameRateSetting
            })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="LTC expected frame rate"
            data-testid="time-code-ltc-frame-rate-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FRAME_RATE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="time-code-mtc-enabled" visible={show('time-code-mtc-enabled')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="time-code-mtc-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Ingest MIDI Time Code
            </Label>
            <p className="text-[10px] text-text-muted">
              Decode MTC quarter-frame and full-frame messages on a Web MIDI port. Off by default.
              Never advances slides or seeks media in this release.
            </p>
          </div>
          <Switch
            id="time-code-mtc-toggle"
            checked={mtcEnabled === true}
            onCheckedChange={(checked) => {
              void updateSettings({ mtcEnabled: checked })
            }}
            aria-label="Ingest MIDI Time Code"
            data-testid="time-code-mtc-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="time-code-mtc-port" visible={show('time-code-mtc-port')}>
        <Label htmlFor="time-code-mtc-port" className="text-xs font-semibold text-text-secondary">
          MTC MIDI port id
        </Label>
        <p className="text-[10px] text-text-muted">
          Web MIDI port id (as reported by the browser). Leave blank to keep MTC inactive.
        </p>
        <Input
          id="time-code-mtc-port"
          type="text"
          value={mtcMidiPortId ?? ''}
          onChange={(event) => {
            void updateSettings({ mtcMidiPortId: event.target.value })
          }}
          aria-label="MTC MIDI port id"
          data-testid="time-code-mtc-port"
          className="mt-2xs max-w-sm h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="time-code-mtc-frame-rate" visible={show('time-code-mtc-frame-rate')}>
        <Label className="text-xs font-semibold text-text-secondary">MTC expected rate</Label>
        <p className="text-[10px] text-text-muted">
          Full-frame SysEx and quarter-frame messages carry a 2-bit rate. Auto trusts the sender.
        </p>
        <Select
          value={mtcExpectedFrameRate ?? 'auto'}
          onValueChange={(value) => {
            void updateSettings({
              mtcExpectedFrameRate: value as TimeCodeFrameRateSetting
            })
          }}
        >
          <SelectTrigger
            className="mt-2xs max-w-sm h-8 text-xs"
            aria-label="MTC expected frame rate"
            data-testid="time-code-mtc-frame-rate-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FRAME_RATE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow id="time-code-user-offset" visible={show('time-code-user-offset')}>
        <Label
          htmlFor="time-code-user-offset"
          className="text-xs font-semibold text-text-secondary"
        >
          Operator time-code offset (µs)
        </Label>
        <p className="text-[10px] text-text-muted">
          Signed microsecond bias applied to external TC in diagnostics and mapping segments. Does
          not alter the service clock.
        </p>
        <Input
          id="time-code-user-offset"
          type="number"
          value={timeCodeUserOffsetUs ?? 0}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ timeCodeUserOffsetUs: Math.trunc(value) })
          }}
          aria-label="Time-code operator offset in microseconds"
          data-testid="time-code-user-offset"
          className="mt-2xs max-w-[10rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="time-code-freewheel-ms" visible={show('time-code-freewheel-ms')}>
        <Label
          htmlFor="time-code-freewheel-ms"
          className="text-xs font-semibold text-text-secondary"
        >
          Freewheel duration (ms)
        </Label>
        <p className="text-[10px] text-text-muted">
          How long each provider may continue reporting frames after signal loss before its mapping
          segment closes. Default 2000 ms.
        </p>
        <Input
          id="time-code-freewheel-ms"
          type="number"
          min={0}
          max={30000}
          value={timeCodeFreewheelMs ?? 2000}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (!Number.isFinite(value)) return
            void updateSettings({ timeCodeFreewheelMs: Math.max(0, Math.floor(value)) })
          }}
          aria-label="Time-code freewheel duration in milliseconds"
          data-testid="time-code-freewheel-ms"
          className="mt-2xs max-w-[10rem] h-8 text-xs"
        />
      </SettingsRow>

      <SettingsRow id="time-code-diagnostics" visible={show('time-code-diagnostics')}>
        <div className="flex items-center justify-between gap-sm max-w-lg">
          <div className="flex flex-col gap-2xs">
            <Label
              htmlFor="time-code-diagnostics-toggle"
              className="text-xs font-semibold text-text-secondary"
            >
              Time code diagnostics
            </Label>
            <p className="text-[10px] text-text-muted">
              Operator-only read-out of LTC / MTC lock, drift, offset, and errors. No slide or media
              automation is exposed by this panel.
            </p>
          </div>
          <Switch
            id="time-code-diagnostics-toggle"
            checked={timeCodeDiagnosticsEnabled === true}
            onCheckedChange={(checked) => {
              void updateSettings({ timeCodeDiagnosticsEnabled: checked })
            }}
            aria-label="Time code diagnostics"
            data-testid="time-code-diagnostics-toggle"
          />
        </div>
      </SettingsRow>

      <SettingsRow id="service-recording-wipe" visible={show('service-recording-wipe')}>
        <div className="flex flex-col gap-2xs max-w-lg">
          <Label className="text-xs font-semibold text-text-secondary">Delete all recordings</Label>
          <p className="text-[10px] text-text-muted">
            Permanently removes every local service recording and its metadata sidecar from this
            computer. Stop any active recording first.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-2xs w-fit text-action-danger"
            data-testid="service-recording-wipe"
            onClick={() => {
              const ok = window.confirm(
                'Delete all local service recordings? This cannot be undone.'
              )
              if (!ok) return
              void wipeAllRecordings().then((success) => {
                if (!success && recordingError) {
                  window.alert(recordingError)
                }
              })
            }}
          >
            Wipe recordings
          </Button>
        </div>
      </SettingsRow>
    </SettingsSectionChrome>
  )
}
