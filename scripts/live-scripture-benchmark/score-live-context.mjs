import fs from 'node:fs'
import fixtures from './fixtures/live-context.v1.json' with { type: 'json' }

function contains(id, ranked, expected) {
  const end = ranked.find((row) => row[0] === id)?.[1] ?? id
  const [book, chapter, verse] = id.split('.')
  const [endBook, endChapter, endVerse] = end.split('.')
  return expected.some((ref) => {
    const [b, c, v] = ref.split('.')
    return (
      id === ref ||
      (book === b &&
        chapter === c &&
        endBook === b &&
        endChapter === c &&
        +v >= +verse &&
        +v <= +endVerse)
    )
  })
}
function summarize(report, subset) {
  const out = {
    positive: 0,
    correctFirst: 0,
    correctWithinFive: 0,
    negative: 0,
    abstained: 0,
    forbidden: 0,
    forbiddenAbsent: 0,
    displayed: 0,
    relevant: 0,
    stableWarmRanks: 0,
    timeToNewCorrectMs: []
  }
  for (const item of subset) {
    const onset = report.frames.find((row) => row.id === item.id)
    if (!onset) throw Error('Missing fixture ' + item.id)
    const raw = report.ipc.filter((row) => row.id === item.id && typeof row.round === 'number')
    if (raw.length !== 2) throw Error('Missing warm repetitions for ' + item.id)
    if (JSON.stringify(raw[0].ranked) === JSON.stringify(raw[1].ranked)) out.stableWarmRanks++
    const cards = onset.frames.at(-1).cards
    const relevant = (id) => contains(id, raw[0].ranked, item.expected)
    const rank = cards.findIndex(relevant) + 1
    out.displayed += cards.length
    out.relevant += cards.filter(relevant).length
    if (item.expected.length) {
      out.positive++
      out.correctFirst += Number(rank === 1)
      out.correctWithinFive += Number(rank > 0 && rank <= 5)
      const first = onset.frames.find((f) => f.ms >= onset.at && f.cards.some(relevant))
      if (first) out.timeToNewCorrectMs.push(first.ms - onset.at)
    } else if (item.forbidden?.length) {
      out.forbidden++
      out.forbiddenAbsent += Number(
        !cards.some((id) => contains(id, raw[0].ranked, item.forbidden))
      )
    } else {
      out.negative++
      out.abstained += Number(cards.length === 0)
    }
  }
  const times = out.timeToNewCorrectMs.toSorted((a, b) => a - b)
  delete out.timeToNewCorrectMs
  return {
    ...out,
    timed: times.length,
    p50: Math.round(times[Math.ceil(times.length * 0.5) - 1]),
    p95: Math.round(times[Math.ceil(times.length * 0.95) - 1])
  }
}
const checked = process.argv.includes('--check')
for (const path of process.argv.slice(2).filter((arg) => arg !== '--check')) {
  const report = JSON.parse(fs.readFileSync(path))
  const scores = {
    development: summarize(
      report,
      fixtures.filter((row) => !row.id.startsWith('transfer-'))
    ),
    transfer: summarize(
      report,
      fixtures.filter((row) => row.id.startsWith('transfer-'))
    )
  }
  console.log(JSON.stringify({ path, ...scores }, null, 2))
  if (
    checked &&
    Object.values(scores).some(
      (group) =>
        group.correctWithinFive !== group.positive ||
        group.abstained !== group.negative ||
        group.forbiddenAbsent !== group.forbidden ||
        group.p95 > 250 ||
        group.stableWarmRanks !== group.positive + group.negative + group.forbidden
    )
  )
    process.exitCode = 1
}
