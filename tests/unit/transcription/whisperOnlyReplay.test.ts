import { WhisperOnlyReplayEngine } from '../../../scripts/live-transcription-benchmark/whisperOnly'
import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import type { TranscriptionHypothesis } from '../../../src/shared/transcription'

it('re-decodes the current speech window and commits it once at speech end', async () => {
  const transcribe = jest.fn((pcm: Float32Array) => `heard ${pcm.length} samples`)
  const engine = new WhisperOnlyReplayEngine({ isAvailable: () => true, transcribe }, 1000)
  const events: TranscriptionHypothesis[] = []
  engine.onHypothesis((event) => events.push(event))
  await engine.start()

  engine.pushAudio(new Float32Array(AUDIO_SAMPLE_RATE), {
    audioStartMs: 200,
    capturedStartMs: 5200
  })
  engine.pushAudio(new Float32Array(AUDIO_SAMPLE_RATE / 2))
  engine.notifySpeechEnd()
  engine.notifySpeechEnd()

  expect(events.map(({ kind, text }) => [kind, text])).toEqual([
    ['partial', 'heard 16000 samples'],
    ['final', 'heard 24000 samples']
  ])
  expect(events[1]).toMatchObject({
    utteranceId: events[0].utteranceId,
    revision: 2,
    capturedStartMs: 5200,
    capturedEndMs: 6700
  })

  engine.pushAudio(new Float32Array(AUDIO_SAMPLE_RATE), { audioStartMs: 2200 })
  engine.notifySpeechEnd()
  expect(transcribe).toHaveBeenCalledTimes(3)
  expect(events.at(-1)?.utteranceId).not.toBe(events[1].utteranceId)
})

it('preserves audio after a capped window', async () => {
  const engine = new WhisperOnlyReplayEngine(
    {
      isAvailable: () => true,
      transcribe: (pcm) => `heard ${pcm.length} samples`
    },
    2000
  )
  const events: TranscriptionHypothesis[] = []
  engine.onHypothesis((event) => events.push(event))
  await engine.start()

  engine.pushAudio(new Float32Array(13 * AUDIO_SAMPLE_RATE), { audioStartMs: 100 })
  engine.notifySpeechEnd()
  expect(events.filter(({ kind }) => kind === 'final')).toMatchObject([
    { text: 'heard 192000 samples', windowStartMs: 100, windowEndMs: 12100 },
    { text: 'heard 16000 samples', windowStartMs: 12100, windowEndMs: 13100 }
  ])
})

it('waits for a sidecar partial before reusing its result for a final in the same frame', async () => {
  const transcribe = jest.fn(async () => 'a deferred result')
  const engine = new WhisperOnlyReplayEngine({ isAvailable: () => true, transcribe }, 1000)
  const events: TranscriptionHypothesis[] = []
  engine.onHypothesis((event) => events.push(event))
  await engine.start()

  engine.pushAudio(new Float32Array(AUDIO_SAMPLE_RATE), { audioStartMs: 200 })
  engine.notifySpeechEnd()
  expect(events).toHaveLength(0)
  await engine.flush()
  expect(transcribe).toHaveBeenCalledTimes(1)
  expect(events.map(({ kind, text }) => [kind, text])).toEqual([
    ['partial', 'a deferred result'],
    ['final', 'a deferred result']
  ])
  expect(events[1].utteranceId).toBe(events[0].utteranceId)
})
