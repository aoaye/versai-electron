import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { defaultVadConfig, sileroThresholdFromSensitivity } from '../../../src/shared/audioVad'
import { SileroVad, resolveSileroVadModelPath } from '../../../src/main/audio/sileroVad'

describe('SileroVad', () => {
  it('maps sensitivity [0..1] to sermon-tuned Silero threshold', () => {
    expect(sileroThresholdFromSensitivity(0)).toBeCloseTo(0.5, 2)
    expect(sileroThresholdFromSensitivity(0.35)).toBeCloseTo(0.378, 2)
    expect(sileroThresholdFromSensitivity(1)).toBeCloseTo(0.15, 2)
  })

  it('resolves silero_vad.onnx in resources/models/vad', () => {
    const modelPath = resolveSileroVadModelPath()
    expect(modelPath).not.toBeNull()
    expect(modelPath).toContain('silero_vad.onnx')
  })

  it('ignores pure silence and resets cleanly', () => {
    const modelPath = resolveSileroVadModelPath()
    if (!modelPath) return
    const vad = new SileroVad(modelPath)
    vad.configure(defaultVadConfig({ backend: 'silero', sensitivity: 0.35 }))

    const silence = new Int16Array(Math.round(AUDIO_SAMPLE_RATE * 0.5))
    const events = vad.process(silence, 0)
    expect(events).toEqual([])
    expect(vad.getInSpeech()).toBe(false)

    vad.reset()
    expect(vad.getInSpeech()).toBe(false)
  })
})
