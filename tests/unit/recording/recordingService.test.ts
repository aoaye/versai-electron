import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

jest.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir()
  }
}))

import { createAudioTopology } from '../../../src/shared/audioTopology'
import { assertSingleRecordingDevice } from '../../../src/shared/serviceRecording'
import {
  appendRecordingFloat32,
  appendRecordingInt16,
  getRecordingStatus,
  recordDiscontinuity,
  resetRecordingServiceForTests,
  runRetention,
  setRecordingsDirForTests,
  startRecording,
  stopRecording
} from '../../../src/main/recording/recordingService'

describe('service recording metadata + multi-device guard', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-rec-meta-'))
    setRecordingsDirForTests(dir)
    resetRecordingServiceForTests()
  })

  afterEach(() => {
    resetRecordingServiceForTests()
    setRecordingsDirForTests(null)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rejects aggregating more than one physical input device', () => {
    expect(() => assertSingleRecordingDevice(['dev-a', 'dev-b'])).toThrow(
      /one physical input device only/i
    )
  })

  it('round-trips metadata sidecar with channel count and sample mapping anchors', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'stereo',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })

    const status = startRecording({
      serviceRunId: 'run-1',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 2,
      serviceTimeOriginUs: 1_000,
      clockMappingSegmentIds: ['seg-1']
    })
    expect(status.active).toBe(true)
    expect(status.channelCount).toBe(2)

    // 2 frames stereo
    appendRecordingFloat32(new Float32Array([0.1, -0.1, 0.2, -0.2]))
    const metadata = stopRecording()

    expect(metadata.sampleCount).toBe(2)
    expect(metadata.channelCount).toBe(2)
    expect(metadata.serviceRunId).toBe('run-1')
    expect(metadata.serviceTimeOriginUs).toBe(1_000)
    expect(metadata.clockMappingSegmentIds).toEqual(['seg-1'])
    expect(metadata.topology.channelCount).toBe(2)
    expect(metadata.finalizedAt).toBeTruthy()

    const sidecar = JSON.parse(
      fs.readFileSync(path.join(dir, metadata.fileName.replace(/\.wav$/i, '.json')), 'utf8')
    )
    expect(sidecar.sampleCount).toBe(2)
    expect(sidecar.clockMappingSegmentIds).toEqual(['seg-1'])
    expect(getRecordingStatus().active).toBe(false)
  })

  it('records discontinuities into the sidecar and keeps them on finalize', () => {
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'mono',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    startRecording({
      serviceRunId: 'run-2',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })
    appendRecordingFloat32(new Float32Array([0.1, 0.2]))
    recordDiscontinuity('input_track_ended')
    const metadata = stopRecording()
    expect(metadata.discontinuities).toHaveLength(1)
    expect(metadata.discontinuities[0]?.reason).toBe('input_track_ended')
    expect(metadata.discontinuities[0]?.atSample).toBe(2)
  })

  it('finalizes a valid WAV header after abort-style stop mid-write', () => {
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'mono',
      sampleRate: 16_000,
      sampleFormat: 'f32'
    })
    const status = startRecording({
      serviceRunId: 'run-3',
      deviceId: 'mic-1',
      topology,
      sampleRate: 16_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })
    appendRecordingFloat32(new Float32Array(160))
    const metadata = stopRecording()
    const wavPath = path.join(dir, metadata.fileName)
    const buf = fs.readFileSync(wavPath)
    expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(buf.subarray(8, 12).toString('ascii')).toBe('WAVE')
    expect(metadata.byteLength).toBe(buf.length)
    expect(metadata.finalizedAt).toBeTruthy()
    expect(status.recordingId).toBe(metadata.recordingId)
  })

  it('soft-fails mismatched append frames by recording a discontinuity', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'stereo',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    startRecording({
      serviceRunId: 'run-4',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 2,
      serviceTimeOriginUs: 0
    })
    // Odd length cannot be interleaved stereo frames.
    appendRecordingFloat32(new Float32Array([0.1, 0.2, 0.3]))
    const metadata = stopRecording()
    expect(metadata.discontinuities.some((d) => d.reason.startsWith('append_frame_error:'))).toBe(
      true
    )
  })

  it('runRetention excludes the active recording files', () => {
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'mono',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    const status = startRecording({
      serviceRunId: 'run-5',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })
    const activeWav = path.join(dir, status.fileName!)
    // Stale sibling that should be pruned by age.
    const staleName = 'stale-old'
    const staleWav = path.join(dir, `${staleName}.wav`)
    const staleMeta = path.join(dir, `${staleName}.json`)
    fs.writeFileSync(staleWav, Buffer.alloc(200))
    fs.writeFileSync(staleMeta, '{}')
    const old = Date.now() - 40 * 24 * 60 * 60 * 1000
    fs.utimesSync(staleWav, new Date(old), new Date(old))
    fs.utimesSync(staleMeta, new Date(old), new Date(old))

    const result = runRetention({ retentionDays: 7, maxGb: 0 })
    expect(fs.existsSync(activeWav)).toBe(true)
    expect(result.deletedFiles.some((f) => f.includes(status.fileName!))).toBe(false)
    expect(fs.existsSync(staleWav)).toBe(false)
    stopRecording()
  })

  it('stop after start leaves the service inactive (rollback pattern)', () => {
    const topology = createAudioTopology({
      channelCount: 1,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'mono',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    startRecording({
      serviceRunId: 'run-6',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })
    expect(getRecordingStatus().active).toBe(true)
    stopRecording()
    expect(getRecordingStatus().active).toBe(false)
    // A second start must succeed — proves post-failure rollback unblocks the writer.
    startRecording({
      serviceRunId: 'run-7',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 1,
      serviceTimeOriginUs: 0
    })
    expect(getRecordingStatus().active).toBe(true)
    stopRecording()
  })

  it('soft-fails mismatched Int16 append frames by recording a discontinuity', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'device:mic-1',
      layout: 'stereo',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    startRecording({
      serviceRunId: 'run-8',
      deviceId: 'mic-1',
      topology,
      sampleRate: 48_000,
      channelCount: 2,
      serviceTimeOriginUs: 0
    })
    appendRecordingInt16(new Int16Array([1, 2, 3]))
    const metadata = stopRecording()
    expect(metadata.discontinuities.some((d) => d.reason.startsWith('append_frame_error:'))).toBe(
      true
    )
  })
})
