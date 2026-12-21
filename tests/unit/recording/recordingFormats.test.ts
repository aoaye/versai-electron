import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  isRecordingAudioFileName,
  serviceRecordingMetadataSchema,
  sidecarPathForRecording
} from '../../../src/shared/serviceRecording'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import { pruneRecordings, wipeRecordings } from '../../../src/main/recording/retention'
import {
  clearSessionTranscriptRetentionOverride,
  getEffectiveTranscriptRetentionMode,
  resetSessionTranscriptRetentionOverridesForTests,
  setSessionTranscriptRetentionOverride
} from '../../../src/main/transcription/sessionRetentionOverride'
import { normalizeSpeechSpans } from '../../../src/main/transcription/serviceRecordingTranscriber'

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({ transcriptRetentionMode: 'OFF' })
}))

describe('VRS-422 compact recording formats, retention & overrides', () => {
  afterEach(() => {
    resetSessionTranscriptRetentionOverridesForTests()
  })

  it('matches all supported recording extensions and derives sidecar paths', () => {
    expect(isRecordingAudioFileName('service-1.m4a')).toBe(true)
    expect(isRecordingAudioFileName('service-1.ogg')).toBe(true)
    expect(isRecordingAudioFileName('service-1.opus')).toBe(true)
    expect(isRecordingAudioFileName('service-1.wav')).toBe(true)
    expect(isRecordingAudioFileName('service-1.json')).toBe(false)
    expect(isRecordingAudioFileName('service-1.txt')).toBe(false)

    expect(sidecarPathForRecording('/tmp/service-1.m4a')).toBe('/tmp/service-1.json')
    expect(sidecarPathForRecording('/tmp/service-1.ogg')).toBe('/tmp/service-1.json')
    expect(sidecarPathForRecording('/tmp/service-1.opus')).toBe('/tmp/service-1.json')
    expect(sidecarPathForRecording('/tmp/service-1.wav')).toBe('/tmp/service-1.json')
  })

  it('validates both legacy pcm_s16le and compressed aac/opus metadata sidecars', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'stereo',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    const base = {
      version: 1 as const,
      recordingId: 'rec-1',
      fileName: 'service-1.m4a',
      serviceRunId: 'run-1',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 2,
      sampleCount: 1000,
      serviceTimeOriginUs: 0,
      clockMappingSegmentIds: [],
      discontinuities: [],
      createdAt: '2026-12-21T00:00:00.000Z',
      finalizedAt: '2026-12-21T00:01:00.000Z',
      byteLength: 500_000
    }
    expect(
      serviceRecordingMetadataSchema.safeParse({ ...base, sampleFormat: 'pcm_s16le' }).success
    ).toBe(true)
    expect(
      serviceRecordingMetadataSchema.safeParse({
        ...base,
        sampleFormat: 'aac',
        container: 'm4a',
        codec: 'aac',
        bitrateKbps: 96
      }).success
    ).toBe(true)
    expect(
      serviceRecordingMetadataSchema.safeParse({ ...base, sampleFormat: 'opus', container: 'ogg' })
        .success
    ).toBe(true)
  })

  it('prunes and wipes mixed .m4a and legacy .wav recordings with matching sidecars', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-vrs422-ret-'))
    try {
      const m4a = path.join(dir, 'old.m4a')
      const m4aMeta = path.join(dir, 'old.json')
      const wav = path.join(dir, 'legacy.wav')
      const wavMeta = path.join(dir, 'legacy.json')
      fs.writeFileSync(m4a, Buffer.alloc(1024))
      fs.writeFileSync(m4aMeta, '{}')
      fs.writeFileSync(wav, Buffer.alloc(1024))
      fs.writeFileSync(wavMeta, '{}')
      const oldDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
      fs.utimesSync(m4a, oldDate, oldDate)

      const pruned = pruneRecordings({
        recordingsDir: dir,
        retentionDays: 30,
        maxBytes: 0,
        nowMs: Date.now()
      })
      expect(pruned.deletedFiles).toContain(m4a)
      expect(pruned.deletedFiles).toContain(m4aMeta)
      expect(pruned.remainingCount).toBe(1)

      const wiped = wipeRecordings(dir)
      expect(wiped.deletedFiles).toContain(wav)
      expect(wiped.deletedFiles).toContain(wavMeta)
      expect(fs.readdirSync(dir)).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('applies per-session transcript retention overrides without mutating global default', () => {
    expect(getEffectiveTranscriptRetentionMode('run-a')).toBe('OFF')
    setSessionTranscriptRetentionOverride('run-a', 'SAVE_LOCAL')
    expect(getEffectiveTranscriptRetentionMode('run-a')).toBe('SAVE_LOCAL')
    expect(getEffectiveTranscriptRetentionMode('run-b')).toBe('OFF')
    clearSessionTranscriptRetentionOverride('run-a')
    expect(getEffectiveTranscriptRetentionMode('run-a')).toBe('OFF')
  })

  it('merges tiny gaps between speech spans and drops sub-threshold blips', () => {
    const samples = new Float32Array(16_000 * 10)
    const spans = normalizeSpeechSpans(
      samples,
      [
        { startSample: 0, endSample: 1_000 }, // too short (< 0.35s)
        { startSample: 16_000, endSample: 32_000 },
        { startSample: 35_000, endSample: 56_000 } // gap 3000 < 0.4s -> merged
      ],
      16_000
    )
    expect(spans).toEqual([{ startSample: 16_000, endSample: 56_000 }])
  })
})
