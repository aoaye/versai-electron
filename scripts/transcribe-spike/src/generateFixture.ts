import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { synthesizeSermonShapedPcm, writeWavFile } from './wav'

const root = dirname(fileURLToPath(import.meta.url))
const outDir = join(root, '../fixtures/synthetic')
mkdirSync(outDir, { recursive: true })
const pcm = synthesizeSermonShapedPcm(12_000)
const wavPath = join(outDir, 'sermon-shaped-12s.wav')
writeWavFile(wavPath, pcm)
writeFileSync(
  join(outDir, 'provenance.json'),
  `${JSON.stringify(
    {
      provenance:
        'Synthetic speech-shaped 180 Hz bursts with 600 ms pauses. Not a human recording; no consent required. For queue/VAD/RTF harness tests, not WER of real ASR.',
      durationMs: 12000,
      sampleRate: 16000
    },
    null,
    2
  )}\n`
)
console.log(`Wrote ${wavPath}`)
