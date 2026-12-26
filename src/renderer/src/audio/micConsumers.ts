import type { TranscriptRetentionMode } from '../../../shared/serviceTranscript'
import { useServiceRecordingStore } from '../stores/serviceRecordingStore'
import { useSettingsStore } from '../stores/settingsStore'

export type MicConsumerId = 'transcription' | 'recording' | 'timecode'

export interface ActiveMicConsumer {
  id: MicConsumerId
  label: string
  savesData: boolean
  saveSummary: string
  stopLabel: string
}

export interface MicConsumerSnapshotInput {
  transcriptionEnabled: boolean
  recordingActive: boolean
  ltcEnabled: boolean
  transcriptRetentionMode: TranscriptRetentionMode
}

export interface MicConsumerSummary {
  consumers: ActiveMicConsumer[]
  anyActive: boolean
  savesAudio: boolean
  savesText: boolean
}

export function isLtcConsumerEligible(input: {
  ltcEnabled: boolean
  ltcAudioDeviceId?: string
  audioInputDeviceId?: string
}): boolean {
  if (!input.ltcEnabled) return false
  const captureDeviceId = input.audioInputDeviceId || ''
  return !input.ltcAudioDeviceId || input.ltcAudioDeviceId === captureDeviceId
}

export function resolveActiveMicConsumers(input: MicConsumerSnapshotInput): MicConsumerSummary {
  const consumers: ActiveMicConsumer[] = []

  if (input.transcriptionEnabled) {
    const savesText = input.transcriptRetentionMode === 'SAVE_LOCAL'
    const saveSummary =
      input.transcriptRetentionMode === 'SAVE_LOCAL'
        ? 'Saving transcript locally'
        : input.transcriptRetentionMode === 'SESSION_ONLY'
          ? 'Session-only text (not archived)'
          : 'Not saving text'
    consumers.push({
      id: 'transcription',
      label: 'Live transcription',
      savesData: savesText,
      saveSummary,
      stopLabel: 'Stop transcription'
    })
  }

  if (input.recordingActive) {
    consumers.push({
      id: 'recording',
      label: 'Service recording',
      savesData: true,
      saveSummary: 'Saving audio locally',
      stopLabel: 'Stop recording'
    })
  }

  if (input.ltcEnabled) {
    consumers.push({
      id: 'timecode',
      label: 'Audio timecode (LTC)',
      savesData: false,
      saveSummary: 'Clock sync only (no audio saved)',
      stopLabel: 'Stop timecode'
    })
  }

  return {
    consumers,
    anyActive: consumers.length > 0,
    savesAudio: input.recordingActive,
    savesText: input.transcriptionEnabled && input.transcriptRetentionMode === 'SAVE_LOCAL'
  }
}

export function shouldKeepMicCaptureAlive(
  overrides?: Partial<{
    transcriptionEnabled: boolean
    recordingActive: boolean
    ltcEnabled: boolean
  }>
): boolean {
  const settings = useSettingsStore.getState()
  const recordingActive =
    overrides?.recordingActive ?? Boolean(useServiceRecordingStore.getState().active)
  const transcriptionEnabled =
    overrides?.transcriptionEnabled ?? Boolean(settings.audioCaptureEnabled)
  const ltcEnabled =
    overrides?.ltcEnabled ??
    isLtcConsumerEligible({
      ltcEnabled: Boolean(settings.ltcEnabled),
      ltcAudioDeviceId: settings.ltcAudioDeviceId,
      audioInputDeviceId: settings.audioInputDeviceId
    })
  return transcriptionEnabled || recordingActive || ltcEnabled
}
