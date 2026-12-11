import { readFileSync } from 'node:fs'

const labels = JSON.parse(
  readFileSync(new URL('./loveworld-phrase-timing.draft.json', import.meta.url))
)
const capture = JSON.parse(readFileSync(process.argv[2]))
for (const { audio, spans } of labels) {
  const report = capture.reports.find((row) => row.name === audio)
  if (!report) throw new Error(`Missing replay for ${audio}`)
  let labelledMs = 0,
    compatibleMs = 0,
    wrongCurrentMs = 0,
    abstainedMs = 0
  for (const { startMs, endMs, slideIds } of spans) {
    labelledMs += endMs - startMs
    const events = [{ atMs: 0 }, ...report.suggestions]
    for (const [i, cue] of events.entries()) {
      const ms = Math.max(
        0,
        Math.min(endMs, events[i + 1]?.atMs ?? endMs) - Math.max(startMs, cue.atMs)
      )
      if (slideIds.includes(cue.current) || slideIds.includes(cue.early)) compatibleMs += ms
      if (cue.current && !slideIds.includes(cue.current)) wrongCurrentMs += ms
      if (!cue.current && !cue.early) abstainedMs += ms
    }
  }
  console.log(
    JSON.stringify({
      audio,
      labelledMs,
      compatibleMs,
      wrongCurrentMs,
      abstainedMs,
      currentCueAppeared: report.suggestions.some((cue) => cue.current),
      distinctLineIds: new Set(report.slides.flatMap((s) => s.lineIds)).size
    })
  )
}
