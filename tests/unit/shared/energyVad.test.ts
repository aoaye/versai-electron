import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { EnergyVad } from '../../../src/shared/energyVad'
import { defaultVadConfig, rmsThresholdFromSensitivity } from '../../../src/shared/audioVad'

function silence(ms: number): Int16Array {
  return new Int16Array(Math.round((ms / 1000) * AUDIO_SAMPLE_RATE))
}

function tone(ms: number, amplitude = 8000): Int16Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = amplitude
  }
  return out
}

function concat(...parts: Int16Array[]): Int16Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Int16Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

describe('EnergyVad', () => {
  it('emits speechStart and speechEnd on a speech fixture', () => {
    const vad = new EnergyVad()
    vad.configure(
      defaultVadConfig({
        sensitivity: 0.5,
        minSpeechMs: 80,
        minSilenceMs: 100,
        hopMs: 20
      })
    )

    const events = [...vad.process(tone(200), 0), ...vad.process(silence(200), 200)]

    expect(events.map((e) => e.type)).toEqual(['speechStart', 'speechEnd'])
    expect(events[0]?.audioTimeMs).toBeGreaterThanOrEqual(0)
    expect(events[1]?.audioTimeMs).toBeGreaterThan(events[0]!.audioTimeMs)
  })

  it('emits no spurious starts on silence-only audio', () => {
    const vad = new EnergyVad()
    vad.configure(defaultVadConfig({ sensitivity: 0.5, minSpeechMs: 80 }))
    const events = vad.process(silence(1000), 0)
    expect(events).toEqual([])
    expect(vad.getInSpeech()).toBe(false)
  })

  it('suppresses short blips below minSpeechMs', () => {
    const vad = new EnergyVad()
    vad.configure(
      defaultVadConfig({
        sensitivity: 0.5,
        minSpeechMs: 150,
        minSilenceMs: 100,
        hopMs: 20
      })
    )
    const events = vad.process(concat(tone(40), silence(200)), 0)
    expect(events.filter((e) => e.type === 'speechStart')).toHaveLength(0)
  })

  it('maps higher sensitivity to a lower RMS threshold', () => {
    expect(rmsThresholdFromSensitivity(1)).toBeLessThan(rmsThresholdFromSensitivity(0))
  })
})
