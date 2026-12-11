// Feed continuous PCM to the same rolling decoder used in the speech experiments.
// Output can be replayed by replayTranscripts.mjs without touching service ASR.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WhisperOnlyReplayEngine } from '../live-transcription-benchmark/whisperOnly.ts'
import { WhisperSecondPassFinalizer } from '../../src/main/transcription/whisperSecondPassFinalizer.ts'
import { TranscriptStabilizer } from '../../src/main/transcription/transcriptStabilizer.ts'

const [corpus, output, ...names] = process.argv.slice(2)
if (!names.length) throw new Error('Supply corpus, output and recording names')
const engine = new WhisperOnlyReplayEngine(new WhisperSecondPassFinalizer(), 2000)
const reports = []
for (const name of names) {
  await engine.start()
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', join(corpus, name), '-f', 'f32le', '-ar', '16000', '-ac', '1', '-'],
    { maxBuffer: 32 * 1024 * 1024 }
  )
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4)
  const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
  const transcriptEvents = []
  let started = 0,
    availableAt = 0
  const unsubscribe = engine.onHypothesis((hypothesis) => {
    const snapshot = stabilizer.ingest(hypothesis)
    if (snapshot)
      transcriptEvents.push({
        atMs: Math.round(
          Math.max(availableAt, hypothesis.audioTimeMs) + performance.now() - started
        ),
        snapshot
      })
  })
  try {
    for (let i = 0; i < samples.length; i += 320) {
      started = performance.now()
      engine.pushAudio(samples.subarray(i, i + 320), { audioStartMs: i / 16 })
      await engine.flush()
      availableAt =
        Math.max(availableAt, Math.min(i + 320, samples.length) / 16) + performance.now() - started
    }
    started = performance.now()
    engine.notifySpeechEnd()
    await engine.flush()
    reports.push({ name, transcriptEvents })
    writeFileSync(
      output,
      JSON.stringify(
        {
          timing: 'simulated-serial-decode',
          evidence:
            'Whisper Tiny English continuous, two-second hops and 12-second window cap; simulated serial timing includes decode work. No packaged contention or VAD.',
          reports
        },
        null,
        2
      ) + '\n'
    )
  } finally {
    unsubscribe()
    await engine.stop()
  }
}
