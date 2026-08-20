import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WavWriter } from '../../../src/main/recording/wavWriter'

describe('WavWriter', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-wav-'))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('creates a stereo int16 WAV with the expected channel count', () => {
    const filePath = path.join(dir, 'stereo.wav')
    const writer = new WavWriter({
      filePath,
      sampleRate: 48_000,
      channelCount: 2,
      sampleFormat: 'pcm_s16le'
    })
    // 4 frames of stereo: L/R alternating
    const interleaved = new Float32Array([0.5, -0.5, 0.25, -0.25, 0, 0, 1, -1])
    writer.writeFloat32Interleaved(interleaved)
    const { sampleCount, byteLength } = writer.finalize()

    expect(sampleCount).toBe(4)
    expect(byteLength).toBe(44 + 4 * 2 * 2)

    const buf = fs.readFileSync(filePath)
    expect(buf.toString('ascii', 0, 4)).toBe('RIFF')
    expect(buf.toString('ascii', 8, 12)).toBe('WAVE')
    expect(buf.readUInt16LE(22)).toBe(2) // channels
    expect(buf.readUInt32LE(24)).toBe(48_000)
    expect(buf.readUInt16LE(34)).toBe(16) // bits
  })

  it('rejects frames that are not a multiple of channelCount', () => {
    const writer = new WavWriter({
      filePath: path.join(dir, 'bad.wav'),
      sampleRate: 48_000,
      channelCount: 2
    })
    expect(() => writer.writeFloat32Interleaved(new Float32Array([0.1, 0.2, 0.3]))).toThrow(
      /multiple of channelCount/
    )
    writer.abort()
  })
})
