jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => null
}))

jest.mock('../../../src/db/repositories/serviceEventRepository', () => ({
  append: jest.fn().mockResolvedValue(undefined)
}))

import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { EnergyVad } from '../../../src/shared/energyVad'
import { AudioCaptureGateway } from '../../../src/main/audio/audioCaptureGateway'
import {
  VadPipeline,
  applyVadSettings,
  getVadPipeline,
  resetVadPipeline,
  setVadPipelineForTests
} from '../../../src/main/audio/vadPipeline'
import {
  getLyricTrackingCoordinator,
  installVadLyricTrackingBridge,
  setLyricTrackingCoordinatorForTests
} from '../../../src/main/lyricTracking/lyricTrackingHost'

function tone(ms: number, amplitude = 8000): Int16Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  return Int16Array.from({ length: n }, () => amplitude)
}

function silence(ms: number): Int16Array {
  return new Int16Array(Math.round((ms / 1000) * AUDIO_SAMPLE_RATE))
}

describe('VadPipeline', () => {
  beforeEach(() => {
    resetVadPipeline()
  })

  afterEach(() => {
    resetVadPipeline()
  })

  it('records speech edges and exposes them on the diagnostics snapshot', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad() })
    pipeline.configure({
      enabled: true,
      sensitivity: 0.5,
      minSpeechMs: 80,
      minSilenceMs: 100,
      hopMs: 20
    })

    pipeline.consumeFrame(tone(200))
    pipeline.consumeFrame(silence(200))

    const snapshot = pipeline.getSnapshot()
    expect(snapshot.enabled).toBe(true)
    expect(snapshot.recentEvents.map((e) => e.type)).toEqual(['speechStart', 'speechEnd'])
    expect(snapshot.audioTimeMs).toBeGreaterThan(0)
    expect(snapshot.inSpeech).toBe(false)
  })

  it('emits no events when VAD is disabled', () => {
    const pipeline = new VadPipeline()
    pipeline.configure({ enabled: false, sensitivity: 0.5 })
    pipeline.consumeFrame(tone(300))
    expect(pipeline.getSnapshot().recentEvents).toEqual([])
  })

  it('keeps the event ring bounded', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad() })
    pipeline.configure({
      enabled: true,
      sensitivity: 0.5,
      minSpeechMs: 40,
      minSilenceMs: 40,
      hopMs: 20
    })
    for (let i = 0; i < 80; i++) {
      pipeline.consumeFrame(tone(80))
      pipeline.consumeFrame(silence(80))
    }
    expect(pipeline.getSnapshot().recentEvents.length).toBeLessThanOrEqual(64)
  })

  it('applies sensitivity from settings without restarting capture', () => {
    applyVadSettings({ audioVadEnabled: true, audioVadSensitivity: 0.9 })
    expect(getVadPipeline().getConfig().sensitivity).toBe(0.9)
    applyVadSettings({ audioVadEnabled: false, audioVadSensitivity: 0.1 })
    expect(getVadPipeline().getConfig().enabled).toBe(false)
    expect(getVadPipeline().getConfig().sensitivity).toBe(0.1)
  })

  it('clears inSpeech when VAD is disabled mid-speech', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad() })
    pipeline.configure({
      enabled: true,
      sensitivity: 0.5,
      minSpeechMs: 80,
      hopMs: 20
    })
    pipeline.consumeFrame(tone(200))
    expect(pipeline.getSnapshot().inSpeech).toBe(true)

    pipeline.configure({ enabled: false, sensitivity: 0.5 })
    const snapshot = pipeline.getSnapshot()
    expect(snapshot.enabled).toBe(false)
    expect(snapshot.inSpeech).toBe(false)
    expect(snapshot.recentEvents.map((e) => e.type)).toContain('speechEnd')
  })

  it('resets the audio clock for a new capture session', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad() })
    pipeline.configure({ enabled: true, sensitivity: 0.5, minSpeechMs: 80, hopMs: 20 })
    pipeline.consumeFrame(tone(200))
    expect(pipeline.getSnapshot().audioTimeMs).toBeGreaterThan(0)

    pipeline.resetSession()
    expect(pipeline.getSnapshot().audioTimeMs).toBe(0)
    expect(pipeline.getSnapshot().inSpeech).toBe(false)
    expect(pipeline.getSnapshot().recentEvents).toEqual([])
  })

  it('receives frames from the gateway when the VAD consumer is installed', () => {
    setVadPipelineForTests(new VadPipeline({ detector: new EnergyVad() }))
    const gateway = new AudioCaptureGateway(AUDIO_SAMPLE_RATE)
    gateway.ensureVadConsumer()
    applyVadSettings({ audioVadEnabled: true, audioVadSensitivity: 0.5 })
    getVadPipeline().configure({
      enabled: true,
      sensitivity: 0.5,
      minSpeechMs: 80,
      minSilenceMs: 100,
      hopMs: 20
    })

    gateway.pushFrame(tone(200))
    gateway.pushFrame(silence(200))

    expect(
      getVadPipeline()
        .getSnapshot()
        .recentEvents.map((e) => e.type)
    ).toEqual(['speechStart', 'speechEnd'])
    expect(gateway.getStats().queueLength).toBe(0)
  })

  it('forwards live VAD silence and speech edges to bound LyricTrackingCoordinator while ignoring disabled transitions', () => {
    jest.useFakeTimers()
    try {
      const vad = new VadPipeline({ detector: new EnergyVad() })
      vad.configure({
        enabled: true,
        sensitivity: 0.5,
        minSpeechMs: 80,
        minSilenceMs: 100,
        hopMs: 20
      })

      const coordinator = getLyricTrackingCoordinator()
      installVadLyricTrackingBridge(vad)
      const snap = coordinator.bindLiveSong({
        serviceRunId: 'run-1',
        itemId: 'song-1',
        songId: 'song-1',
        lyrics: '[verse]\nAmazing grace how sweet the sound',
        songUpdatedAt: '2026-01-01T00:00:00.000Z'
      })
      const slideId = snap.document!.slides[0]!.slideId
      coordinator.manualAnchor({ slideId })

      vad.consumeFrame(tone(200))
      vad.consumeFrame(silence(200))
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')

      jest.advanceTimersByTime(2499)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')
      jest.advanceTimersByTime(1)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('INSTRUMENTAL')

      vad.consumeFrame(tone(200))
      expect(coordinator.getSnapshot().tracker?.mode).toBe('REACQUIRING')

      // Disabling VAD mid-speech must emit a disabled speechEnd and NOT stick tracker in INSTRUMENTAL
      vad.configure({ enabled: false, sensitivity: 0.5 })
      jest.advanceTimersByTime(2500)
      expect(coordinator.getSnapshot().tracker?.mode).toBe('REACQUIRING')
    } finally {
      jest.useRealTimers()
      setLyricTrackingCoordinatorForTests(null)
    }
  })

  it('preserves timing for continuous input and forwards terminal PCM before speech end', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad() })
    pipeline.configure({ minSpeechMs: 40, minSilenceMs: 40, hopMs: 20 })
    const continuous: number[] = []
    const order: string[] = []
    pipeline.subscribeRawPcm((_pcm, timing) => continuous.push(timing.audioStartMs))
    pipeline.subscribePcm(() => order.push('pcm'))
    pipeline.subscribeEvents(({ type }) => {
      if (type === 'speechEnd') order.push('end')
    })
    pipeline.consumeFrame(silence(400), 1400)
    expect(order).toEqual([])
    pipeline.consumeFrame(tone(100), 1500)
    pipeline.consumeFrame(silence(100), 1600)
    expect(continuous).toEqual([0, 400, 500])
    expect(order.slice(-2)).toEqual(['pcm', 'end'])
  })

  it('gates silence frames from pcmListeners and flushes 300ms pre-roll on speechStart', () => {
    const pipeline = new VadPipeline({ detector: new EnergyVad(), preRollMs: 300 })
    pipeline.configure({
      enabled: true,
      sensitivity: 0.5,
      minSpeechMs: 80,
      minSilenceMs: 100,
      hopMs: 20
    })

    const received: Int16Array[] = []
    pipeline.subscribePcm((pcm) => received.push(pcm))

    // Pure silence must NOT be forwarded to ASR
    pipeline.consumeFrame(silence(400))
    expect(received.length).toBe(0)

    // Speech onset flushes 300 ms pre-roll (4800 samples) + the speech frame
    const speechFrame = tone(120)
    pipeline.consumeFrame(speechFrame)
    const totalSamples = received.reduce((sum, buf) => sum + buf.length, 0)
    expect(totalSamples).toBe(Math.round(0.3 * AUDIO_SAMPLE_RATE) + speechFrame.length)

    // When VAD is disabled, all frames pass through directly
    received.length = 0
    pipeline.configure({ enabled: false })
    const rawSilence = silence(100)
    pipeline.consumeFrame(rawSilence)
    expect(received).toHaveLength(1)
    expect(received[0]).toBe(rawSilence)
  })
})
