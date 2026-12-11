// Offline shadow evaluation of bounded, causal known-lyric alignment for English.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ort from 'onnxruntime-node'
import { scoreCues } from './replayMetrics.mjs'

const [corpus, model, output, ...names] = process.argv.slice(2)
if (!output || !names.length)
  throw new Error('Supply corpus, model directory, output, recording names')
const recordings = JSON.parse(readFileSync(join(corpus, 'labels.draft.json'), 'utf8')).recordings
const vocab = JSON.parse(readFileSync(join(model, 'vocab.json'), 'utf8'))
const session = await ort.InferenceSession.create(join(model, 'model.int8.onnx'), {
  intraOpNumThreads: 2,
  interOpNumThreads: 1
})
const reports = []
const hop = 16000
const windowSize = hop * 4

function candidates(recording) {
  const rows = new Map()
  for (const span of recording.spans.filter((s) => s.kind === 'lyric')) {
    const words = span.referenceText
      .toUpperCase()
      .replace(/[^A-Z' ]/g, ' ')
      .trim()
      .split(/\s+/)
    for (let start = 0; start + 1 < words.length; start++) {
      const phrase = words.slice(start, start + 3).join('|')
      if (phrase.length < 7 || phrase.length > 40) continue
      const row = rows.get(phrase) ?? { slides: new Set(), ids: [...phrase].map((c) => vocab[c]) }
      row.slides.add(span.slide)
      rows.set(phrase, row)
    }
  }
  return [...rows.values()].filter((row) => row.slides.size === 1)
}

// CTC paths can start anywhere in the observed window. Compare the best path
// spelling each phrase with unconstrained frame maxima over that same interval.
function bestPhrase(rows, logits, steps, width) {
  const maxima = Array.from({ length: steps }, (_, t) =>
    Math.max(...logits.subarray(t * width, (t + 1) * width))
  )
  let best = null
  for (const row of rows) {
    const sequence = row.ids.flatMap((id) => [id, vocab['<pad>']])
    let previous = new Float32Array(sequence.length).fill(-Infinity)
    let next = previous.slice()
    for (let t = 0; t < steps; t++) {
      for (let j = 0; j < sequence.length; j++) {
        const c = sequence[j]
        let prev = Math.max(previous[j], j ? previous[j - 1] : 0)
        if (j >= 2 && j % 2 === 0 && c !== sequence[j - 2]) prev = Math.max(prev, previous[j - 2])
        next[j] = prev + logits[t * width + c] - maxima[t]
      }
      // A completion must land during the newest hop. Ignore trailing blanks.
      if (t >= steps - 50) {
        const loss = -next.at(-2) / row.ids.length
        if (!best || loss < best.loss) best = { slide: [...row.slides][0], loss }
      }
      ;[previous, next] = [next, previous]
    }
  }
  return best
}

try {
  for (const name of names) {
    const recording = recordings.find((r) => r.audio === name)
    const control = recordings.find(
      (r) =>
        r.audio ===
        (name.startsWith('abide') ? 'doxology-librivox.mp3' : 'abide-with-me-full-librivox.mp3')
    )
    const deck = recording.spans.some((s) => s.kind === 'lyric') ? recording : control
    const rows = candidates(deck)
    const wrongRows = candidates(control)
    const pcm = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', join(corpus, name), '-f', 'f32le', '-ar', '16000', '-ac', '1', '-'],
      { maxBuffer: 32 * 1024 * 1024 }
    )
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4)
    const outputs = []
    const wrongOutputs = []
    const latencies = []
    for (let offset = hop; offset <= samples.length; offset += hop) {
      const started = performance.now()
      const audio = samples.slice(Math.max(0, offset - windowSize), offset)
      const mean = audio.reduce((s, n) => s + n, 0) / audio.length
      const variance = audio.reduce((s, n) => s + (n - mean) ** 2, 0) / audio.length
      const scale = 1 / Math.sqrt(variance + 1e-7)
      for (let i = 0; i < audio.length; i++) audio[i] = (audio[i] - mean) * scale
      const input = new ort.Tensor('float32', audio, [1, audio.length])
      const { logits } = await session.run({ input_values: input })
      const [, steps, width] = logits.dims
      const candidate = bestPhrase(rows, logits.data, steps, width)
      const ms = performance.now() - started
      latencies.push(ms)
      outputs.push({ atMs: offset / 16 + ms, candidate })
      const wrongCandidate = bestPhrase(wrongRows, logits.data, steps, width)
      wrongOutputs.push({ atMs: offset / 16 + ms, candidate: wrongCandidate })
    }
    const scenarios = []
    for (const threshold of [0.25, 0.5, 1]) {
      const cues = (events) =>
        events.map(({ atMs, candidate }) => ({
          atMs,
          current: candidate && candidate.loss <= threshold ? candidate.slide : null
        }))
      const negative = [{ kind: 'instrumental', startMs: 0, endMs: samples.length / 16 }]
      scenarios.push({
        threshold,
        ...scoreCues(recording.spans, cues(outputs)),
        wrongSongCueDurationMs: scoreCues(negative, cues(wrongOutputs)).falseCueDurationMs
      })
    }
    reports.push({
      name,
      deck: deck.audio,
      wrongSong: control.audio,
      computeP95Ms: latencies.sort((a, b) => a - b)[Math.ceil(latencies.length * 0.95) - 1],
      scenarios
    })
    writeFileSync(
      output,
      JSON.stringify(
        {
          evidence:
            'Shadow audio-only CTC phrase alignment. Four seconds of past PCM, one-second hops, provisional English draft labels. Wrong-song control uses the same audio.',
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
