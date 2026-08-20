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
  getRecordingStatus,
  resetRecordingServiceForTests,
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
})
