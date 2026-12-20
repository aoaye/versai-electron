// Replay supplied reference lines with one recognition error, in performance order.
import { readFileSync } from 'node:fs'
import { compareCues } from '../../src/shared/songModel/lyricDiscovery'
import { lyricWord } from '../../src/shared/songModel/lyricReview'
for (const file of process.argv.slice(2)) {
  const reference = readFileSync(file, 'utf8')
  const lines = reference
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.split(/\s+/).length >= 4)
  const cues = lines.map((line, i) => ({
    startMs: i * 2000,
    endMs: i * 2000 + 2000,
    lines: [line.replace(/^\S+/, 'unheard')]
  }))
  const start = performance.now()
  const proposals = compareCues(cues, reference)
  const correct = proposals.filter(
    (row) => lyricWord(row.candidate) === lyricWord(lines[row.time / 2000])
  ).length
  console.log({
    file,
    lines: lines.length,
    correct,
    incorrect: proposals.length - correct,
    abstained: lines.length - proposals.length,
    ms: Math.round(performance.now() - start)
  })
}
