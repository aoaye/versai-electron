import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import { DecodeScheduler } from '../../../src/main/transcription/decodeScheduler'

function tone(ms: number, amplitude = 0.2): Float32Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  return Float32Array.from({ length: n }, () => amplitude)
}

describe('DecodeScheduler', () => {
  it('emits partial hypotheses on windowed policy using config.windowMs', async () => {
    const decodeWindow = jest.fn(async () => 'hello')
    const scheduler = new DecodeScheduler({
      id: 'test-window',
      decodeWindow,
      stop: async () => undefined
    })
    const received: string[] = []
    scheduler.onHypothesis((h) => received.push(`${h.kind}:${h.text}`))
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 200,
        hopMs: 200,
        minWindowMs: 100
      })
    )
    scheduler.pushAudio(tone(400))
    await new Promise((r) => setTimeout(r, 20))
    expect(decodeWindow.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(received.some((line) => line.startsWith('partial:'))).toBe(true)
    await scheduler.stop()
  })

  it('emits a final hypothesis on speech end in windowed policy', async () => {
    const decodeWindow = jest.fn(async () => 'pause')
    const scheduler = new DecodeScheduler({
      id: 'test-window-final',
      decodeWindow,
      stop: async () => undefined
    })
    const kinds: string[] = []
    scheduler.onHypothesis((h) => kinds.push(h.kind))
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 200,
        hopMs: 200,
        minWindowMs: 100
      })
    )
    scheduler.pushAudio(tone(150))
    await new Promise((r) => setTimeout(r, 10))
    scheduler.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 20))
    expect(decodeWindow).toHaveBeenCalled()
    expect(kinds).toContain('final')
    await scheduler.stop()
  })

  it('emits a final hypothesis on VAD-gated decode-once at speech end', async () => {
    const decodeWindow = jest.fn(async () => 'pause')
    const scheduler = new DecodeScheduler({
      id: 'test-vad',
      decodeWindow,
      stop: async () => undefined
    })
    const kinds: string[] = []
    scheduler.onHypothesis((h) => kinds.push(h.kind))
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'vad-gated-decode-once',
        windowMs: 2000,
        minWindowMs: 100
      })
    )
    scheduler.pushAudio(tone(300))
    await new Promise((r) => setTimeout(r, 10))
    expect(decodeWindow).not.toHaveBeenCalled()
    scheduler.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 20))
    expect(decodeWindow).toHaveBeenCalled()
    expect(kinds).toContain('final')
    await scheduler.stop()
  })

  it('emits a final hypothesis for leftover audio on stop in windowed policy', async () => {
    const decodeWindow = jest.fn(async () => 'tail')
    const scheduler = new DecodeScheduler({
      id: 'tail',
      decodeWindow,
      stop: async () => undefined
    })
    const kinds: string[] = []
    scheduler.onHypothesis((h) => kinds.push(h.kind))
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 200,
        hopMs: 200,
        minWindowMs: 50
      })
    )
    scheduler.pushAudio(tone(250))
    await new Promise((r) => setTimeout(r, 20))
    await scheduler.stop()
    expect(kinds).toContain('partial')
    expect(kinds).toContain('final')
  })

  it('drops oldest PCM when the decode buffer exceeds two capture queues', async () => {
    const decodeWindow = jest.fn(async () => '')
    const scheduler = new DecodeScheduler({
      id: 'cap',
      decodeWindow,
      stop: async () => undefined
    })
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'vad-gated-decode-once',
        windowMs: 2000,
        minWindowMs: 200
      })
    )
    scheduler.pushAudio(tone(10_000))
    scheduler.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 20))
    expect(decodeWindow).toHaveBeenCalled()
    const decoded = decodeWindow.mock.calls[0][0] as Float32Array
    expect(decoded.length).toBeLessThanOrEqual(Math.round(2.0 * AUDIO_SAMPLE_RATE))
    await scheduler.stop()
  })

  it('skips empty and sub-min windows without calling decode', async () => {
    const decodeWindow = jest.fn(async () => 'nope')
    const scheduler = new DecodeScheduler({
      id: 'empty',
      decodeWindow,
      stop: async () => undefined
    })
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'vad-gated-decode-once',
        minWindowMs: 200,
        windowMs: 2000
      })
    )
    scheduler.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 10))
    expect(decodeWindow).not.toHaveBeenCalled()
    scheduler.pushAudio(tone(50))
    scheduler.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 10))
    expect(decodeWindow).not.toHaveBeenCalled()
    await scheduler.stop()
  })

  it('clears listeners on stop so a second start does not leak handlers', async () => {
    const scheduler = new DecodeScheduler({
      id: 'leak',
      decodeWindow: async () => 'x',
      stop: async () => undefined
    })
    let count = 0
    scheduler.onHypothesis(() => {
      count += 1
    })
    await scheduler.start(
      defaultTranscriptionConfig({ windowMs: 100, hopMs: 100, minWindowMs: 50 })
    )
    scheduler.pushAudio(tone(200))
    await new Promise((r) => setTimeout(r, 20))
    await scheduler.stop()
    const afterStop = count
    scheduler.pushAudio(tone(200))
    await new Promise((r) => setTimeout(r, 20))
    expect(count).toBe(afterStop)
  })

  it('reports decode errors through onDecodeError without swallowing the chain', async () => {
    const onDecodeError = jest.fn()
    const scheduler = new DecodeScheduler(
      {
        id: 'err',
        decodeWindow: async () => {
          throw new Error('asr failed')
        },
        stop: async () => undefined
      },
      onDecodeError
    )
    await scheduler.start(
      defaultTranscriptionConfig({ windowMs: 100, hopMs: 100, minWindowMs: 50 })
    )
    scheduler.pushAudio(tone(200))
    await new Promise((r) => setTimeout(r, 20))
    expect(onDecodeError).toHaveBeenCalled()
    await scheduler.stop()
  })

  it('emits window timing provenance on each hypothesis', async () => {
    let windowStartMs = -1
    const decodeWindow = jest.fn(async () => 'hello world')
    const scheduler = new DecodeScheduler({
      id: 'prov',
      decodeWindow,
      stop: async () => undefined
    })
    scheduler.onHypothesis((h) => {
      windowStartMs = h.windowStartMs
      expect(h.profileId).toBeTruthy()
      expect(h.hypothesisContract).toBeTruthy()
      expect(h.windowEndMs).toBeGreaterThanOrEqual(h.windowStartMs)
      expect(h.hopMs).toBeGreaterThan(0)
    })
    await scheduler.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 200,
        hopMs: 100,
        minWindowMs: 100
      })
    )
    scheduler.pushAudio(tone(300))
    await new Promise((r) => setTimeout(r, 30))
    expect(windowStartMs).toBeGreaterThanOrEqual(0)
    await scheduler.stop()
  })
})
