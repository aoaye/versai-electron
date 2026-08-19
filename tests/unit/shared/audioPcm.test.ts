import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import {
  computeRms,
  downsampleTo16kHz,
  floatToPcm16,
  pcm16ToFloat32
} from '../../../src/shared/audioPcm'

describe('audioPcm', () => {
  it('downsamples 48 kHz to 16 kHz by length', () => {
    const input = new Float32Array(480)
    for (let i = 0; i < input.length; i++) input[i] = i / input.length
    const out = downsampleTo16kHz(input, 48_000)
    expect(out.length).toBe(Math.floor(480 / 3))
  })

  it('copies when already 16 kHz', () => {
    const input = new Float32Array([0.1, 0.2, 0.3])
    const out = downsampleTo16kHz(input, AUDIO_SAMPLE_RATE)
    expect(out).toEqual(input)
    expect(out).not.toBe(input)
  })

  it('returns empty for empty or invalid rate', () => {
    expect(downsampleTo16kHz(new Float32Array(), 48_000)).toHaveLength(0)
    expect(downsampleTo16kHz(new Float32Array(8), 0)).toHaveLength(0)
  })

  it('converts float samples to clipped PCM16', () => {
    const pcm = floatToPcm16(new Float32Array([-2, -1, 0, 1, 2]))
    expect(pcm[0]).toBe(-32768)
    expect(pcm[1]).toBe(-32768)
    expect(pcm[2]).toBe(0)
    expect(pcm[3]).toBe(32767)
    expect(pcm[4]).toBe(32767)
  })

  it('computes RMS and treats empty as zero', () => {
    expect(computeRms(new Float32Array())).toBe(0)
    expect(computeRms(new Float32Array([0, 0, 0]))).toBe(0)
    expect(computeRms(new Float32Array([1, -1]))).toBeCloseTo(1)
  })

  it('converts PCM16 back to float', () => {
    const pcm = floatToPcm16(new Float32Array([0.5]))
    expect(pcm16ToFloat32(pcm)[0]).toBeCloseTo(0.5, 2)
  })
})
