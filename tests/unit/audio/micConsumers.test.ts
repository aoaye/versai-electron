/**
 * @jest-environment jsdom
 */
import {
  isLtcConsumerEligible,
  resolveActiveMicConsumers,
  shouldKeepMicCaptureAlive
} from '../../../src/renderer/src/audio/micConsumers'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('VRS-365 micConsumers', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      ltcEnabled: false,
      ltcAudioDeviceId: '',
      audioInputDeviceId: '',
      transcriptRetentionMode: 'OFF'
    })
    useServiceRecordingStore.setState({ active: false })
  })

  it('reports active consumers and accurate saving state including disabled retention', () => {
    const empty = resolveActiveMicConsumers({
      transcriptionEnabled: false,
      recordingActive: false,
      ltcEnabled: false,
      transcriptRetentionMode: 'OFF'
    })
    expect(empty.anyActive).toBe(false)
    expect(empty.savesAudio).toBe(false)
    expect(empty.savesText).toBe(false)

    const retentionOff = resolveActiveMicConsumers({
      transcriptionEnabled: true,
      recordingActive: false,
      ltcEnabled: false,
      transcriptRetentionMode: 'OFF'
    })
    expect(retentionOff.anyActive).toBe(true)
    expect(retentionOff.savesText).toBe(false)
    expect(retentionOff.consumers[0]).toMatchObject({
      id: 'transcription',
      savesData: false,
      saveSummary: 'Not saving text'
    })

    const allOn = resolveActiveMicConsumers({
      transcriptionEnabled: true,
      recordingActive: true,
      ltcEnabled: true,
      transcriptRetentionMode: 'SAVE_LOCAL'
    })
    expect(allOn.consumers.map((c) => c.id)).toEqual(['transcription', 'recording', 'timecode'])
    expect(allOn.savesAudio).toBe(true)
    expect(allOn.savesText).toBe(true)

    const sessionOnly = resolveActiveMicConsumers({
      transcriptionEnabled: true,
      recordingActive: false,
      ltcEnabled: true,
      transcriptRetentionMode: 'SESSION_ONLY'
    })
    expect(sessionOnly.savesText).toBe(false)
    expect(sessionOnly.consumers[0].saveSummary).toBe('Session-only text (not archived)')
  })

  it('respects strict ltcAudioDeviceId filtering', () => {
    expect(
      isLtcConsumerEligible({
        ltcEnabled: true,
        ltcAudioDeviceId: '',
        audioInputDeviceId: 'usb-1'
      })
    ).toBe(true)
    expect(
      isLtcConsumerEligible({
        ltcEnabled: true,
        ltcAudioDeviceId: 'usb-1',
        audioInputDeviceId: 'usb-1'
      })
    ).toBe(true)
    expect(
      isLtcConsumerEligible({
        ltcEnabled: true,
        ltcAudioDeviceId: 'usb-2',
        audioInputDeviceId: 'usb-1'
      })
    ).toBe(false)
    expect(
      isLtcConsumerEligible({
        ltcEnabled: false,
        ltcAudioDeviceId: 'usb-1',
        audioInputDeviceId: 'usb-1'
      })
    ).toBe(false)
  })

  it('keeps the shared mic stream alive until the last consumer stops', () => {
    expect(shouldKeepMicCaptureAlive()).toBe(false)

    // Recording only
    useServiceRecordingStore.setState({ active: true })
    expect(shouldKeepMicCaptureAlive()).toBe(true)
    expect(shouldKeepMicCaptureAlive({ recordingActive: false })).toBe(false)

    // Recording + LTC: stopping recording must keep the stream alive for LTC
    useSettingsStore.setState({ ltcEnabled: true })
    expect(shouldKeepMicCaptureAlive({ recordingActive: false })).toBe(true)
    expect(shouldKeepMicCaptureAlive({ recordingActive: false, ltcEnabled: false })).toBe(false)

    // Transcription + LTC: stopping transcription must keep the stream alive for LTC
    useServiceRecordingStore.setState({ active: false })
    useSettingsStore.setState({ audioCaptureEnabled: true, ltcEnabled: true })
    expect(shouldKeepMicCaptureAlive({ transcriptionEnabled: false })).toBe(true)
    expect(shouldKeepMicCaptureAlive({ transcriptionEnabled: false, ltcEnabled: false })).toBe(
      false
    )

    // Strict LTC device mismatch must NOT keep stream alive when others stop
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      ltcEnabled: true,
      ltcAudioDeviceId: 'other-device',
      audioInputDeviceId: 'mic-1'
    })
    expect(shouldKeepMicCaptureAlive()).toBe(false)
  })
})
