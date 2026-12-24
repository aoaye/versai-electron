import { SpeakerDetectionControl } from './SpeakerDetectionControl'
import { AsrModelControl } from './AsrModelControl'
import React, { useEffect, useState } from 'react'
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../../ui'
import { HotwordInput } from './HotwordInput'
import {
  automationLevelAvailability,
  type AutomationLevel
} from '../../../../../shared/liveSuggestions/automation'
import {
  SYSTEM_DEFAULT_AUDIO_DEVICE_ID,
  normalizeInputChannelMode,
  type InputChannelMode
} from '../../../../../shared/audioCapture'
import type { AudioChannelRole } from '../../../../../shared/audioTopology'
import type { EmbeddingModelTier, RetrievalModelSnapshot } from '../../../../../shared/types'
import { useAudioCaptureStore, useAudioTopologyStore, useSettingsStore } from '../../../stores'
import { useServiceRecordingStore } from '../../../stores/serviceRecordingStore'
import {
  SettingsDisclosure,
  SettingsSectionChrome,
  SettingsGroup,
  SettingsRow,
  SettingsFieldLabel,
  SettingsToggleRow
} from './SettingsSectionChrome'
import { isSettingsRowVisible } from '../settingsSearch'
import { LevelMeter } from '../LevelMeter'
import { ChannelTopologyInspector } from '../../audio/ChannelTopologyInspector'
import { AudioRoutingMatrix } from '../../audio/AudioRoutingMatrix'
import { audioCaptureService } from '../../../audio/audioCaptureService'

export interface AudioSectionProps {
  matchingIds: Set<string> | null
  searching?: boolean
  advancedLabel?: string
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

const ADVANCED_ROW_IDS = [
  'live-audio-topology',
  'audio-routing-matrix',
  'live-audio-processing',
  'live-audio-vad',
  'live-audio-vad-sensitivity',
  'inference-device-preference',
  'live-suggestion-diagnostics',
  'lyric-tracking-diagnostics',
  'time-code-diagnostics',
  'time-code-ltc-enabled',
  'time-code-ltc-device',
  'time-code-ltc-channel',
  'time-code-ltc-frame-rate',
  'time-code-mtc-enabled',
  'time-code-mtc-port',
  'time-code-mtc-frame-rate',
  'time-code-user-offset',
  'time-code-freewheel-ms',
  'service-recording-retention-days',
  'service-recording-max-gb',
  'service-recording-wipe'
] as const

export const AudioSection: React.FC<AudioSectionProps> = ({
  matchingIds,
  searching = matchingIds !== null,
  advancedLabel = 'Advanced & Production'
}) => {
  const {
    advancedMode,
    audioCaptureEnabled,
    audioInputDeviceId,
    audioProcessingEnabled,
    audioChannelMode,
    transcriptDisplayPolish,
    customHotwords,
    audioVadEnabled,
    audioVadSensitivity,
    performanceMode,
    spokenLanguage,
    recordingEnabledDefault,
    recordingRetentionDays,
    recordingMaxGb,
    transcriptRetentionMode,
    transcriptRetentionDays,
    scriptureSnoozeSeconds,
    autoAddLiveSuggestionsToAgenda,
    scriptureFollowAlongMode,
    automationLevel,
    lyricTrackingEnabled,
    voiceNavigationCuesEnabled,
    inferenceDevicePreference,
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
  const devices = useAudioCaptureStore((s) => s.devices)
  const wipeAllRecordings = useServiceRecordingStore((s) => s.wipeAll)
  const [retrievalSnapshot, setRetrievalSnapshot] = React.useState<RetrievalModelSnapshot | null>(
    null
  )
  const [retrievalBusy, setRetrievalBusy] = React.useState(false)
  const [recordingsRefreshKey, setRecordingsRefreshKey] = React.useState(0)
  const [retrievalDownloading, setRetrievalDownloading] = React.useState(false)
  const [retrievalError, setRetrievalError] = React.useState<string | null>(null)
  const [voiceError, setVoiceError] = useState('')
  const [savingVoice, setSavingVoice] = useState(false)
  const [assistanceError, setAssistanceError] = useState('')
  const saveAssistance = (patch: Parameters<typeof updateSettings>[0]): void => {
    setAssistanceError('')
    void updateSettings(patch).catch(() =>
      setAssistanceError('Could not save your live assistance preferences. Try again.')
    )
  }
  const needsRetrieval = isSettingsRowVisible('live-retrieval-quality', matchingIds)
  React.useEffect(() => {
    if (!needsRetrieval) return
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
  }, [needsRetrieval])

  const desiredRetrievalTier: 'balanced' | 'accurate' =
    retrievalSnapshot?.desiredTier === 'accurate' ? 'accurate' : 'balanced'
  const accurateRetrievalModel = retrievalSnapshot?.models.find(
    (m) => m.manifest.tier === 'accurate'
  )
  const recordingActive = useServiceRecordingStore((s) => s.active)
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
  const [expanded, setExpanded] = React.useState<boolean | null>(null)
  const showAdvancedSection = searching || (expanded ?? Boolean(advancedMode))
  const showAdvanced = (id: string): boolean => showAdvancedSection && show(id)
  const hasAdvanced = ADVANCED_ROW_IDS.some(show)

  const [captureSaveError, setCaptureSaveError] = React.useState(false)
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
      title="Live Audio & AI"
      description="Microphone input, speech recognition, and offline scripture matching."
    >
      <SettingsGroup
        visible={
          show('live-audio-capture') ||
          show('live-audio-device') ||
          show('live-audio-channel-mode') ||
          show('live-audio-meter')
        }
      >
        <SettingsToggleRow
          id="live-audio-capture"
          visible={show('live-audio-capture')}
          htmlFor="live-audio-capture-toggle"
          label="Enable audio capture"
          tooltip="Starts live microphone capture for transcription. Turning this off never deletes installed models."
          checked={enabled}
          onCheckedChange={(checked) => {
            setCaptureSaveError(false)
            void updateSettings({ audioCaptureEnabled: checked }).catch(() =>
              setCaptureSaveError(true)
            )
          }}
          testId="live-audio-capture-toggle"
        />
        {captureSaveError && (
          <p role="alert" className="text-xs text-status-danger">
            Could not save microphone settings. Capture has been switched off for this session.
          </p>
        )}

        {recordingActive && show('live-audio-device') && (
          <p className="text-xs text-text-secondary">
            Recording continues independently. Stop recording before changing input or microphone
            processing.
          </p>
        )}
        <SettingsRow id="live-audio-device" visible={show('live-audio-device')}>
          <SettingsFieldLabel
            label="Input device"
            tooltip="Choose the pulpit mic or mixer feed. Device names appear after microphone permission is granted."
          />
          <Select
            disabled={recordingActive}
            value={selectedDevice}
            onValueChange={(value) => {
              void updateSettings({
                audioInputDeviceId: value === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? '' : value
              })
              setDeviceTopology(null, null)
            }}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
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
          <SettingsFieldLabel
            label="Input channel"
            tooltip="Isolate Left (Ch 1) or Right (Ch 2) when feeding dual mics into a stereo interface."
          />
          <Select
            value={currentChannelMode}
            onValueChange={(value) => {
              void updateSettings({
                audioChannelMode: normalizeInputChannelMode(value as InputChannelMode)
              })
            }}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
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
          <InputLevel enabled={enabled} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        visible={
          show('transcript-display-polish') ||
          show('live-transcription-backend') ||
          show('live-custom-hotwords') ||
          show('live-retrieval-quality') ||
          show('scripture-snooze') ||
          show('live-suggestion-auto-agenda') ||
          show('scripture-follow-along-mode') ||
          show('live-lyric-tracking') ||
          show('scripture-automation') ||
          show('voice-navigation-cues')
        }
      >
        {assistanceError && (
          <p role="alert" className="text-xs text-status-danger">
            {assistanceError}
          </p>
        )}
        <SettingsRow id="live-transcription-backend" visible={show('live-transcription-backend')}>
          <AsrModelControl
            tier={performanceMode}
            spokenLanguage={spokenLanguage}
            onChange={(patch) => void updateSettings(patch)}
          />
        </SettingsRow>

        <SettingsToggleRow
          id="transcript-display-polish"
          visible={show('transcript-display-polish')}
          htmlFor="transcript-display-polish-toggle"
          label="Refine transcript text"
          tooltip="Uses an active Local AI Assistant to improve readability after speech recognition. Scripture matching still uses the original words. Without a local assistant, text stays unchanged."
          checked={transcriptDisplayPolish === true}
          onCheckedChange={(checked) => void updateSettings({ transcriptDisplayPolish: checked })}
          testId="transcript-display-polish-toggle"
        />

        <SettingsRow id="live-custom-hotwords" visible={show('live-custom-hotwords')}>
          <HotwordInput
            value={customHotwords ?? ''}
            onChange={(customHotwords) => saveAssistance({ customHotwords })}
          />
        </SettingsRow>
        <SettingsRow id="live-retrieval-quality" visible={show('live-retrieval-quality')}>
          <SettingsFieldLabel
            label="Scripture search quality"
            tooltip="Choose between instant built-in offline matching or an optional multilingual download for paraphrases and non-English services."
          />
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
                size="sm"
                className="max-w-sm"
                aria-label="Scripture search quality"
                data-testid="live-retrieval-quality-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="balanced">Balanced — Instant Offline (Bundled)</SelectItem>
                <SelectItem value="accurate">
                  Accurate / Multilingual — Optional Download
                </SelectItem>
              </SelectContent>
            </Select>
            {desiredRetrievalTier === 'accurate' &&
            accurateRetrievalModel &&
            !accurateRetrievalModel.modelInstalled ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 text-xs"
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

        <SettingsRow id="scripture-snooze" visible={show('scripture-snooze')}>
          <span>Auto-Live pause duration</span>
          <Select
            value={String(scriptureSnoozeSeconds ?? 15)}
            onValueChange={(value) =>
              void updateSettings({ scriptureSnoozeSeconds: Number(value) })
            }
          >
            <SelectTrigger aria-label="Auto-Live pause duration">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[5, 10, 15, 30, 60].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} seconds
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRow>
        <SettingsToggleRow
          id="live-suggestion-auto-agenda"
          visible={show('live-suggestion-auto-agenda')}
          htmlFor="live-suggestion-auto-agenda-toggle"
          label="Auto-add accepted suggestions to Agenda"
          tooltip="Live suggestions stay preview-first. Enable to append accepted scripture suggestions to the Service Agenda."
          checked={autoAddLiveSuggestionsToAgenda === true}
          onCheckedChange={(checked) => {
            void updateSettings({ autoAddLiveSuggestionsToAgenda: checked })
          }}
          testId="live-suggestion-auto-agenda-toggle"
        />

        <SettingsToggleRow
          id="live-lyric-tracking"
          visible={show('live-lyric-tracking')}
          htmlFor="live-lyric-tracking-toggle"
          label="Live lyric tracking"
          tooltip="Follow the current song and suggest slides. You decide when to show them. Turning this off resumes regular transcription."
          checked={lyricTrackingEnabled !== false}
          onCheckedChange={(checked) => saveAssistance({ lyricTrackingEnabled: checked })}
          testId="live-lyric-tracking-toggle"
        />
        <SettingsRow id="scripture-automation" visible={show('scripture-automation')}>
          <SettingsFieldLabel
            label="Scripture automation"
            tooltip="Choose how to handle newly detected passages. Voice navigation and verse follow-along have separate controls."
          />
          <Select
            value={automationLevel ?? 'suggestions_only'}
            onValueChange={(v) => saveAssistance({ automationLevel: v as AutomationLevel })}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
              aria-label="Scripture automation"
              data-testid="scripture-automation-select"
            >
              <SelectValue placeholder="Choose Suggestions only" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="suggestions_only">Suggestions only</SelectItem>
              <SelectItem
                value="auto_select_scripture"
                disabled={automationLevelAvailability('auto_select_scripture') !== 'available'}
              >
                Auto-stage to Preview
              </SelectItem>
              <SelectItem
                value="auto_display_scripture"
                disabled={automationLevelAvailability('auto_display_scripture') !== 'available'}
              >
                Auto-Live
              </SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-2xs text-xs text-text-secondary">
            Suggestions stay under your control. Automatic staging and projection are unavailable
            until validated in live services.
          </p>
        </SettingsRow>
        <SettingsRow id="scripture-follow-along-mode" visible={show('scripture-follow-along-mode')}>
          <SettingsFieldLabel
            label="Scripture verse follow-along"
            tooltip="Tracks spoken reading of the currently live scripture verse and optionally pre-stages or auto-advances to the next verse. Never advances on silence alone; paused when output is frozen, blacked out, or cleared."
          />
          <Select
            value={scriptureFollowAlongMode ?? 'off'}
            onValueChange={(value) => {
              if (value === 'off' || value === 'pre-stage' || value === 'auto-advance') {
                void updateSettings({ scriptureFollowAlongMode: value })
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className="max-w-sm"
              aria-label="Scripture verse follow-along"
              data-testid="scripture-follow-along-mode-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="off">Off — No verse follow-along</SelectItem>
              <SelectItem value="pre-stage">Pre-stage — Queue next verse in Preview</SelectItem>
              <SelectItem value="auto-advance">Auto-advance — Move Live to next verse</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>

        <SettingsToggleRow
          id="voice-navigation-cues"
          visible={show('voice-navigation-cues')}
          htmlFor="voice-navigation-cues-toggle"
          label="Voice navigation cues"
          tooltip='Allows spoken commands such as "next verse", "previous verse", "go back", "jump to verse 14", and "beginning/end of the chapter" only while a scripture slide is live. Short cues ("next", "move on") also require a speech pause (or recent verse reading when Follow-Along is enabled).'
          checked={voiceNavigationCuesEnabled === true}
          onCheckedChange={(checked) => {
            setVoiceError('')
            setSavingVoice(true)
            void updateSettings({ voiceNavigationCuesEnabled: checked })
              .catch(() =>
                setVoiceError(
                  checked
                    ? 'Could not enable voice navigation. Try again.'
                    : 'Voice navigation is off for this session. Could not save the change. It may turn back on after restart.'
                )
              )
              .finally(() => setSavingVoice(false))
          }}
          disabled={savingVoice}
          testId="voice-navigation-cues-toggle"
        />
        {voiceError && (
          <p role="alert" className="text-xs text-status-danger">
            {voiceError}
          </p>
        )}
        {show('voice-navigation-cues') && (
          <p className="text-xs text-text-secondary">
            When enabled, spoken commands can change live scripture even in Suggestions only or
            Preview/Live mode. Try “chapter five”, “previous scripture”, “show this in ASV” or
            “previous version”.
          </p>
        )}
      </SettingsGroup>

      <SettingsGroup
        visible={
          show('speaker-detection') ||
          show('service-recording-default') ||
          show('transcript-retention-mode') ||
          show('transcript-retention-days')
        }
      >
        <SettingsToggleRow
          id="service-recording-default"
          visible={show('service-recording-default')}
          htmlFor="service-recording-default-toggle"
          label="Record services by default"
          tooltip="Local preference only. A preflight dialog confirms before each recording and can override this run."
          checked={recordingEnabledDefault === true}
          onCheckedChange={(checked) => {
            void updateSettings({ recordingEnabledDefault: checked })
          }}
          testId="service-recording-default-toggle"
        />

        {show('speaker-detection') && <SpeakerDetectionControl />}

        <SettingsRow id="transcript-retention-mode" visible={show('transcript-retention-mode')}>
          <SettingsFieldLabel
            label="Transcript retention"
            htmlFor="transcript-retention-mode"
            tooltip="Default for new services. When recording is enabled in the Start Service dialog, transcript saving defaults on and can be overridden per service. Nothing is uploaded."
          />
          <Select
            value={transcriptRetentionMode}
            onValueChange={(value) => {
              if (value !== 'OFF' && value !== 'SESSION_ONLY' && value !== 'SAVE_LOCAL') return
              void updateSettings({ transcriptRetentionMode: value })
            }}
          >
            <SelectTrigger
              id="transcript-retention-mode"
              size="sm"
              className="mt-2xs max-w-sm"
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
          <SettingsFieldLabel
            label="Saved transcript retention (days)"
            htmlFor="transcript-retention-days"
            tooltip="Delete closed local transcript sessions older than this many days when Save locally is active. Set 0 to keep indefinitely."
          />
          <Input
            id="transcript-retention-days"
            inputSize="sm"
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
            className="mt-2xs max-w-[8rem]"
          />
        </SettingsRow>
      </SettingsGroup>

      {hasAdvanced && !searching && (
        <SettingsDisclosure
          label={advancedLabel}
          expanded={showAdvancedSection}
          onToggle={() => setExpanded(!showAdvancedSection)}
          testId={showAdvancedSection ? 'audio-advanced-collapse' : 'audio-advanced-mode-hint'}
        />
      )}

      <SettingsGroup
        visible={
          showAdvanced('live-audio-topology') ||
          showAdvanced('audio-routing-matrix') ||
          showAdvanced('live-audio-processing') ||
          showAdvanced('live-audio-vad') ||
          showAdvanced('live-audio-vad-sensitivity')
        }
      >
        <SettingsRow id="live-audio-topology" visible={showAdvanced('live-audio-topology')}>
          <div className="w-full flex items-center justify-between gap-sm mb-2xs">
            <SettingsFieldLabel
              label="Input channel topology"
              tooltip="Inspect available hardware channels without altering live routing. Labels apply for this session."
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-[11px] shrink-0"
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

        <SettingsRow id="audio-routing-matrix" visible={showAdvanced('audio-routing-matrix')}>
          <SettingsFieldLabel
            label="Multichannel output routing"
            tooltip="Map Main, Click, Cue, and stems to one physical interface. Device loss silences routed audio without falling back to the OS default."
          />
          <div className="mt-2xs">
            <AudioRoutingMatrix
              library={audioRouting}
              onChange={(next) => void updateSettings({ audioRouting: next })}
            />
          </div>
        </SettingsRow>

        <SettingsToggleRow
          id="live-audio-processing"
          visible={showAdvanced('live-audio-processing')}
          htmlFor="live-audio-processing-toggle"
          label="Microphone processing"
          tooltip="Echo cancellation, noise suppression, and automatic gain. Turn off for a clean mixer or USB interface feed."
          disabled={recordingActive}
          checked={processing}
          onCheckedChange={(checked) => {
            void updateSettings({ audioProcessingEnabled: checked })
          }}
          testId="live-audio-processing-toggle"
        />

        <SettingsToggleRow
          id="live-audio-vad"
          visible={showAdvanced('live-audio-vad')}
          htmlFor="live-audio-vad-toggle"
          label="Voice activity detection"
          tooltip="Marks speech start and end for transcription timing without deciding verse boundaries."
          checked={vadEnabled}
          onCheckedChange={(checked) => {
            void updateSettings({ audioVadEnabled: checked })
          }}
          testId="live-audio-vad-toggle"
        />

        <SettingsRow
          id="live-audio-vad-sensitivity"
          visible={showAdvanced('live-audio-vad-sensitivity')}
        >
          <SettingsFieldLabel
            label="VAD sensitivity"
            htmlFor="live-audio-vad-sensitivity"
            tooltip="Lower is more conservative in noisy rooms. Higher detects quieter speech sooner."
          />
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
      </SettingsGroup>

      <SettingsGroup
        visible={
          showAdvanced('inference-device-preference') ||
          showAdvanced('live-suggestion-diagnostics') ||
          showAdvanced('lyric-tracking-diagnostics') ||
          showAdvanced('time-code-diagnostics')
        }
      >
        <SettingsRow
          id="inference-device-preference"
          visible={showAdvanced('inference-device-preference')}
        >
          <SettingsFieldLabel
            label="Inference acceleration"
            tooltip="Auto uses DirectML/CUDA/CoreML GPU acceleration when staged binaries are available. Choose CPU only if an integrated GPU contends with live presentation rendering. Applies to newly started sessions."
          />
          <Select
            value={inferenceDevicePreference ?? 'auto'}
            onValueChange={(value) => {
              if (value === 'auto' || value === 'cpu') {
                void updateSettings({ inferenceDevicePreference: value })
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className="max-w-sm"
              aria-label="Inference acceleration"
              data-testid="inference-device-preference-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto (GPU when available)</SelectItem>
              <SelectItem value="cpu">CPU only</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        <SettingsToggleRow
          id="live-suggestion-diagnostics"
          visible={showAdvanced('live-suggestion-diagnostics')}
          htmlFor="live-suggestion-diagnostics-toggle"
          label="Diagnostics Mode"
          tooltip="Shows trigger history, match scores, and status details inside Workspace → Diagnostics."
          checked={Boolean(
            liveSuggestionDiagnosticsEnabled ||
            lyricTrackingDiagnosticsEnabled ||
            timeCodeDiagnosticsEnabled
          )}
          onCheckedChange={(checked) => {
            void updateSettings({
              liveSuggestionDiagnosticsEnabled: checked,
              lyricTrackingDiagnosticsEnabled: checked,
              timeCodeDiagnosticsEnabled: checked
            })
          }}
          testId="live-suggestion-diagnostics-toggle"
        />

        <SettingsToggleRow
          id="lyric-tracking-diagnostics"
          visible={showAdvanced('lyric-tracking-diagnostics')}
          htmlFor="lyric-tracking-diagnostics-toggle"
          label="Lyric tracking diagnostics"
          tooltip="Shows match details, timing, and queue status during Live song tracking."
          checked={lyricTrackingDiagnosticsEnabled === true}
          onCheckedChange={(checked) => {
            void updateSettings({ lyricTrackingDiagnosticsEnabled: checked })
          }}
          testId="lyric-tracking-diagnostics-toggle"
        />

        <SettingsToggleRow
          id="time-code-diagnostics"
          visible={showAdvanced('time-code-diagnostics')}
          htmlFor="time-code-diagnostics-toggle"
          label="Time code diagnostics"
          tooltip="Shows LTC/MTC lock, drift, offset, and errors inside Workspace → Diagnostics."
          checked={timeCodeDiagnosticsEnabled === true}
          onCheckedChange={(checked) => {
            void updateSettings({ timeCodeDiagnosticsEnabled: checked })
          }}
          testId="time-code-diagnostics-toggle"
        />
      </SettingsGroup>

      <SettingsGroup
        visible={
          showAdvanced('time-code-ltc-enabled') ||
          showAdvanced('time-code-ltc-device') ||
          showAdvanced('time-code-ltc-channel') ||
          showAdvanced('time-code-ltc-frame-rate') ||
          showAdvanced('time-code-mtc-enabled') ||
          showAdvanced('time-code-mtc-port') ||
          showAdvanced('time-code-mtc-frame-rate') ||
          showAdvanced('time-code-user-offset') ||
          showAdvanced('time-code-freewheel-ms')
        }
      >
        <SettingsToggleRow
          id="time-code-ltc-enabled"
          visible={showAdvanced('time-code-ltc-enabled')}
          htmlFor="time-code-ltc-toggle"
          label="Ingest SMPTE LTC"
          tooltip="Decode SMPTE LTC from a selected audio channel. Never advances slides or seeks media."
          checked={ltcEnabled === true}
          onCheckedChange={(checked) => {
            void updateSettings({ ltcEnabled: checked })
          }}
          testId="time-code-ltc-toggle"
        />

        <SettingsRow id="time-code-ltc-device" visible={showAdvanced('time-code-ltc-device')}>
          <SettingsFieldLabel
            label="LTC device filter (optional)"
            tooltip="LTC taps the live capture device. Leave on No device selected to follow live capture, or pick a device to require an exact match."
          />
          <Select
            value={ltcAudioDeviceId || SYSTEM_DEFAULT_AUDIO_DEVICE_ID}
            onValueChange={(value) => {
              void updateSettings({
                ltcAudioDeviceId: value === SYSTEM_DEFAULT_AUDIO_DEVICE_ID ? '' : value
              })
            }}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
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

        <SettingsRow id="time-code-ltc-channel" visible={showAdvanced('time-code-ltc-channel')}>
          <SettingsFieldLabel
            label="LTC channel index"
            htmlFor="time-code-ltc-channel"
            tooltip="Channel number (starting at 0) on the live input device. Use Inspect channels above to find which channel carries LTC."
          />
          <Input
            id="time-code-ltc-channel"
            inputSize="sm"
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
            className="mt-2xs max-w-[8rem]"
          />
        </SettingsRow>

        <SettingsRow
          id="time-code-ltc-frame-rate"
          visible={showAdvanced('time-code-ltc-frame-rate')}
        >
          <SettingsFieldLabel
            label="LTC expected rate"
            tooltip="Auto accepts the observed rate. Explicit rates flag mismatches in Diagnostics."
          />
          <Select
            value={ltcExpectedFrameRate ?? 'auto'}
            onValueChange={(value) => {
              void updateSettings({
                ltcExpectedFrameRate: value as TimeCodeFrameRateSetting
              })
            }}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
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

        <SettingsToggleRow
          id="time-code-mtc-enabled"
          visible={showAdvanced('time-code-mtc-enabled')}
          htmlFor="time-code-mtc-toggle"
          label="Ingest MIDI Time Code"
          tooltip="Reads incoming MIDI Time Code messages from a connected MIDI port."
          checked={mtcEnabled === true}
          onCheckedChange={(checked) => {
            void updateSettings({ mtcEnabled: checked })
          }}
          testId="time-code-mtc-toggle"
        />

        <SettingsRow id="time-code-mtc-port" visible={showAdvanced('time-code-mtc-port')}>
          <SettingsFieldLabel
            label="MTC MIDI port id"
            htmlFor="time-code-mtc-port"
            tooltip="System MIDI port ID to listen on. Leave blank to keep MTC inactive."
          />
          <Input
            id="time-code-mtc-port"
            inputSize="sm"
            type="text"
            value={mtcMidiPortId ?? ''}
            onChange={(event) => {
              void updateSettings({ mtcMidiPortId: event.target.value })
            }}
            aria-label="MTC MIDI port id"
            data-testid="time-code-mtc-port"
            className="mt-2xs max-w-sm"
          />
        </SettingsRow>

        <SettingsRow
          id="time-code-mtc-frame-rate"
          visible={showAdvanced('time-code-mtc-frame-rate')}
        >
          <SettingsFieldLabel
            label="MTC expected rate"
            tooltip="Auto uses the frame rate sent inside incoming MTC messages."
          />
          <Select
            value={mtcExpectedFrameRate ?? 'auto'}
            onValueChange={(value) => {
              void updateSettings({
                mtcExpectedFrameRate: value as TimeCodeFrameRateSetting
              })
            }}
          >
            <SelectTrigger
              size="sm"
              className="mt-2xs max-w-sm"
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

        <SettingsRow id="time-code-user-offset" visible={showAdvanced('time-code-user-offset')}>
          <SettingsFieldLabel
            label="Operator time-code offset (µs)"
            htmlFor="time-code-user-offset"
            tooltip="Fine-tune external time-code alignment in microseconds (positive or negative)."
          />
          <Input
            id="time-code-user-offset"
            inputSize="sm"
            type="number"
            value={timeCodeUserOffsetUs ?? 0}
            onChange={(event) => {
              const value = Number(event.target.value)
              if (!Number.isFinite(value)) return
              void updateSettings({ timeCodeUserOffsetUs: Math.trunc(value) })
            }}
            aria-label="Time-code operator offset in microseconds"
            data-testid="time-code-user-offset"
            className="mt-2xs max-w-[10rem]"
          />
        </SettingsRow>

        <SettingsRow id="time-code-freewheel-ms" visible={showAdvanced('time-code-freewheel-ms')}>
          <SettingsFieldLabel
            label="Freewheel duration (ms)"
            htmlFor="time-code-freewheel-ms"
            tooltip="How long time code keeps advancing after signal loss before pausing (default 2000 ms)."
          />
          <Input
            id="time-code-freewheel-ms"
            inputSize="sm"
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
            className="mt-2xs max-w-[10rem]"
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        visible={
          show('service-recording-retention-days') ||
          show('service-recording-max-gb') ||
          show('service-recording-wipe')
        }
      >
        <RecordingsStorageOverview refreshKey={recordingsRefreshKey} />
        <SettingsRow
          id="service-recording-retention-days"
          visible={showAdvanced('service-recording-retention-days')}
        >
          <SettingsFieldLabel
            label="Recording retention (days)"
            htmlFor="service-recording-retention-days"
            tooltip="Delete local recordings older than this many days. Set 0 to disable age-based deletion."
          />
          <Input
            id="service-recording-retention-days"
            inputSize="sm"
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
            className="mt-2xs max-w-[8rem]"
          />
        </SettingsRow>

        <SettingsRow
          id="service-recording-max-gb"
          visible={showAdvanced('service-recording-max-gb')}
        >
          <SettingsFieldLabel
            label="Recording storage cap (GB)"
            htmlFor="service-recording-max-gb"
            tooltip="Soft cap on total recording size. Oldest files are removed first. Set 0 to disable."
          />
          <Input
            id="service-recording-max-gb"
            inputSize="sm"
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
            className="mt-2xs max-w-[8rem]"
          />
        </SettingsRow>

        <SettingsRow id="service-recording-wipe" visible={showAdvanced('service-recording-wipe')}>
          <SettingsFieldLabel
            label="Delete all recordings"
            tooltip="Permanently removes every local service recording and its saved details from this computer."
          />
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
                if (success) {
                  setRecordingsRefreshKey((k) => k + 1)
                } else if (recordingError) {
                  window.alert(recordingError)
                }
              })
            }}
          >
            Wipe recordings
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSectionChrome>
  )
}

/** Compact storage usage overview for local service recordings (VRS-422). */
function RecordingsStorageOverview({ refreshKey }: { refreshKey: number }): React.JSX.Element {
  const [summary, setSummary] = useState<{ count: number; bytes: number } | null>(null)
  const [pruning, setPruning] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = async (): Promise<void> => {
    try {
      const res = await window.api?.recording?.list?.()
      if (!res?.success || !Array.isArray(res.data)) return
      const bytes = res.data.reduce((sum, item) => sum + (item.byteLength ?? 0), 0)
      setSummary({ count: res.data.length, bytes })
    } catch {
      setSummary(null)
    }
  }

  useEffect(() => {
    let active = true
    const listFn = window.api?.recording?.list
    if (!listFn) return
    void listFn()
      .then((res) => {
        if (!active || !res?.success || !Array.isArray(res.data)) return
        const bytes = res.data.reduce((sum, item) => sum + (item.byteLength ?? 0), 0)
        setSummary({ count: res.data.length, bytes })
      })
      .catch(() => {
        if (active) setSummary(null)
      })
    return () => {
      active = false
    }
  }, [refreshKey])

  const formatBytes = (bytes: number): string => {
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
  }

  const handlePrune = async (): Promise<void> => {
    if (!window.api?.recording?.prune || pruning) return
    setPruning(true)
    setMessage(null)
    try {
      const res = await window.api.recording.prune()
      if (res.success && res.data) {
        const freed = formatBytes(res.data.freedBytes)
        setMessage(
          res.data.deletedFiles.length > 0
            ? `Removed ${res.data.deletedFiles.length} file(s), freed ${freed}.`
            : 'All recordings are within your retention policy.'
        )
        await load()
      }
    } finally {
      setPruning(false)
    }
  }

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-border-subtle bg-background-secondary/40 px-sm py-xs"
      data-testid="recordings-storage-overview"
    >
      <div className="flex flex-col gap-2xs">
        <span className="text-xs font-semibold text-text-primary">Service recordings</span>
        <span className="text-[11px] text-text-secondary">
          {summary
            ? `${summary.count} file(s) · ${formatBytes(summary.bytes)} used · new recordings use compact .m4a audio (~25–35 MiB/hr)`
            : 'New recordings use compact .m4a audio (~25–35 MiB/hr).'}
        </span>
        {message ? <span className="text-[10px] text-text-muted">{message}</span> : null}
      </div>
      <div className="flex items-center gap-xs">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={pruning}
          onClick={() => void handlePrune()}
          data-testid="recordings-prune-now"
        >
          {pruning ? 'Pruning…' : 'Prune now'}
        </Button>
      </div>
    </div>
  )
}

/** Meter updates should never repaint the device list or other settings pages. */
function InputLevel({ enabled }: { enabled: boolean }): React.JSX.Element {
  const { levelRms, isCapturing, error } = useAudioCaptureStore()
  return (
    <>
      {' '}
      <SettingsFieldLabel label="Input level" />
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
    </>
  )
}
