import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import * as hf from '../../../src/main/ml/huggingfaceTransformers'
import {
  createTransformersMoonshineAsr,
  MoonshineTransformersEngine
} from '../../../src/main/transcription/moonshineTransformersEngine'
import { createMoonshineTranscriptionEngine } from '../../../src/main/transcription/transcriptionHost'

function tone(ms: number, amplitude = 0.2): Float32Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  return Float32Array.from({ length: n }, () => amplitude)
}

describe('MoonshineTransformersEngine', () => {
  it('decodes windows through the production adapter with an injected pipeline', async () => {
    const asr = jest.fn(async (pcm: Float32Array) =>
      pcm.length > 0 ? 'and so my fellow americans' : ''
    )
    const engine = new MoonshineTransformersEngine({
      createAsr: async () => asr
    })
    await engine.start(defaultTranscriptionConfig({ windowMs: 500 }))
    const text = await engine.decodeWindow(tone(500))
    expect(text).toBe('and so my fellow americans')
    expect(asr).toHaveBeenCalled()
    await engine.stop()
    await expect(engine.decodeWindow(tone(100))).rejects.toThrow(/not started/)
  })

  it('strips closed and unclosed non-speech tags from decoded windows', async () => {
    const engine = new MoonshineTransformersEngine({
      createAsr: async () => async () => '(blank audio) Open to Romans 8:28 [MUSIC] (BLA'
    })
    await engine.start(defaultTranscriptionConfig({ windowMs: 500 }))
    expect(await engine.decodeWindow(tone(500))).toBe('Open to Romans 8:28')
    await engine.stop()
  })

  it('survives start/stop cycles without retaining the pipeline', async () => {
    let live = 0
    const engine = new MoonshineTransformersEngine({
      createAsr: async () => {
        live += 1
        return async () => 'ok'
      }
    })
    await engine.start(defaultTranscriptionConfig())
    expect(live).toBe(1)
    await engine.stop()
    await engine.start(defaultTranscriptionConfig())
    expect(live).toBe(2)
    await engine.stop()
    await expect(engine.decodeWindow(tone(50))).rejects.toThrow(/not started/)
  })

  it('preserves the underlying Transformers import error', async () => {
    const spy = jest
      .spyOn(hf, 'importHuggingfaceTransformers')
      .mockRejectedValue(
        new Error(
          'Could not dynamically require "../bin/napi-v3/linux/x64/onnxruntime_binding.node"'
        )
      )
    try {
      await expect(createTransformersMoonshineAsr(defaultTranscriptionConfig())).rejects.toThrow(
        /onnxruntime_binding\.node/
      )
    } finally {
      spy.mockRestore()
    }
  })
})

describe('createMoonshineTranscriptionEngine', () => {
  it('emits partial and final hypotheses through the production adapter', async () => {
    const engine = createMoonshineTranscriptionEngine({
      createAsr: async () => async () => 'fixture verse'
    })
    const kinds: string[] = []
    engine.onHypothesis((h) => kinds.push(h.kind))
    await engine.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 200,
        hopMs: 200,
        minWindowMs: 50
      })
    )
    engine.pushAudio(tone(250))
    await new Promise((r) => setTimeout(r, 20))
    await engine.stop()
    expect(kinds).toContain('partial')
    expect(kinds).toContain('final')
  })
})
