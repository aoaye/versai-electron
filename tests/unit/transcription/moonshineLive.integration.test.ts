import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import {
  defaultTranscriptionConfig,
  MOONSHINE_TINY_MODEL_ID
} from '../../../src/shared/transcription'
import { MoonshineTransformersEngine } from '../../../src/main/transcription/moonshineTransformersEngine'

const live = process.env.VERSAI_ASR_INTEGRATION === '1'

;(live ? describe : describe.skip)('Moonshine tiny live integration', () => {
  it('produces text from a synthetic speech-like window using real Transformers.js', async () => {
    const engine = new MoonshineTransformersEngine()
    await engine.start(
      defaultTranscriptionConfig({ modelId: MOONSHINE_TINY_MODEL_ID, windowMs: 500 })
    )
    const pcm = new Float32Array(Math.round(0.5 * AUDIO_SAMPLE_RATE))
    for (let i = 0; i < pcm.length; i++) {
      pcm[i] = Math.sin((2 * Math.PI * 220 * i) / AUDIO_SAMPLE_RATE) * 0.2
    }
    const text = await engine.decodeWindow(pcm)
    expect(typeof text).toBe('string')
    await engine.stop()
  }, 180_000)
})
