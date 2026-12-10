import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HybridReplayEngine } from '../../../scripts/live-transcription-benchmark/hybridReplay'
import { decodeWavPcm16 } from '../../../scripts/transcribe-spike/src/wav'
import { AUDIO_FRAME_TARGET_SAMPLES, AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import type { TranscriptionHypothesis } from '../../../src/shared/transcription'

it('commits first-pass text on deadline and discards a late sidecar result', async () => {
  const hotwordsDir = mkdtempSync(join(tmpdir(), 'versai-hybrid-replay-'))
  let finishDecode!: (text: string) => void
  const sidecar = jest.fn(
    () =>
      new Promise<string>((resolve) => {
        finishDecode = resolve
      })
  )
  const engine = new HybridReplayEngine(sidecar, 5, { hotwordsDir })
  const events: TranscriptionHypothesis[] = []
  engine.onHypothesis((event) => events.push(event))
  const { samples } = decodeWavPcm16(
    readFileSync('scripts/transcribe-spike/fixtures/speech/clip-order/concord.wav')
  )
  try {
    await engine.start()
    for (let i = 0; i < samples.length; i += AUDIO_FRAME_TARGET_SAMPLES) {
      engine.pushAudio(samples.subarray(i, i + AUDIO_FRAME_TARGET_SAMPLES), {
        audioStartMs: (i * 1000) / AUDIO_SAMPLE_RATE
      })
    }
    engine.notifySpeechEnd()
    expect(events.some(({ kind }) => kind === 'partial')).toBe(true)
    const settled = new Promise<void>((resolve) => {
      const remove = engine.onHypothesis(({ kind }) => {
        if (kind !== 'final') return
        remove()
        resolve()
      })
    })
    await settled
    expect(engine.getStats().outcomes).toEqual(['deadline'])
    finishDecode('late text belongs nowhere')
    await engine.flush()
    expect(events.filter(({ kind }) => kind === 'final')).toHaveLength(1)
    expect(events.at(-1)?.text).toMatch(/tents/i)
  } finally {
    await engine.stop()
    rmSync(hotwordsDir, { recursive: true, force: true })
  }
}, 15_000)
