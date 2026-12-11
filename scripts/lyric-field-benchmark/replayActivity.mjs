// Measure whether an independent, causal speech detector can suppress a cue.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ort from 'onnxruntime-node'
import { scoreCues } from './replayMetrics.mjs'

const [corpus, model, input, output] = process.argv.slice(2)
if (!output) throw new Error('Supply corpus, YAMNet ONNX path, packaged replay and output')
const labels = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8')).recordings
const captured = JSON.parse(readFileSync(input, 'utf8')).reports
const session = await ort.InferenceSession.create(model, {
  intraOpNumThreads: 1,
  interOpNumThreads: 1
})
const reports = []
try {
  for (const recording of labels) {
    const clip = captured.find((row) => row.name === recording.audio) ?? {
      name: recording.audio,
      suggestions: []
    }
    const pcm = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        join(corpus, clip.name),
        '-f',
        'f32le',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-'
      ],
      { maxBuffer: 32 * 1024 * 1024 }
    )
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4)
    const events = clip.suggestions.map((cue) => ({ atMs: cue.atMs, cue }))
    const durations = []
    // Each prediction sees 0.975 seconds ending at this hop. No lookahead.
    for (let end = 15600; end <= samples.length; end += 7680) {
      const start = performance.now()
      const tensor = new ort.Tensor('float32', samples.subarray(end - 15600, end), [15600])
      const res = await session.run({ waveform: tensor }, ['output_0'])
      const scores = res.output_0.data
      const speech = Math.max(...scores.subarray(0, 4))
      const singing = Math.max(...scores.subarray(24, 33))
      const elapsed = performance.now() - start
      durations.push(elapsed)
      events.push({ atMs: end / 16 + elapsed, speech, singing })
    }
    events.sort((a, b) => a.atMs - b.atMs)
    const scenarios = []
    for (const threshold of [0.5, 0.8]) {
      const cues = []
      const permitted = []
      let current = null,
        early = null,
        blocked = false
      for (const event of events) {
        if (event.cue) {
          current = event.cue.current
          early = event.cue.early
        } else blocked = event.speech >= threshold && event.speech > event.singing
        if (!event.cue) permitted.push({ atMs: event.atMs, current: blocked ? 'speech' : null })
        cues.push({
          atMs: event.atMs,
          current: blocked ? null : current,
          early: blocked ? null : early
        })
      }
      const lyricsOnly = recording.spans
        .filter((span) => span.kind === 'lyric')
        .map((span) => ({ ...span, kind: 'instrumental' }))
      const sungTimeBlockedMs = scoreCues(lyricsOnly, permitted).falseCueDurationMs
      scenarios.push({ threshold, sungTimeBlockedMs, ...scoreCues(recording.spans, cues) })
    }
    reports.push({
      name: clip.name,
      hasPackagedReplay: captured.some((r) => r.name === clip.name),
      ungated: scoreCues(recording.spans, clip.suggestions),
      scenarios,
      computeP95Ms: durations.sort((a, b) => a - b)[Math.ceil(0.95 * durations.length) - 1]
    })
    writeFileSync(
      output,
      JSON.stringify(
        {
          evidence:
            'Offline speech veto over the recorded cue stream. Output timing adds isolated model work. Release latency and CPU contention are unmeasured.',
          reports
        },
        null,
        2
      ) + '\n'
    )
  }
} finally {
  await session.release()
}
