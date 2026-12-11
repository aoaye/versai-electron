import fs from 'node:fs'
import transferFixtures from './fixtures/operator-transfer.v1.json' with { type: 'json' }
const transfer = new Set(transferFixtures.map(({ query }) => query))

function percentile(rows, p) {
  const values = rows.toSorted((a, b) => a - b)
  return values.length ? Math.round(values[Math.ceil(values.length * p) - 1]) : null
}

function score(report, include) {
  const manual = report.manual.filter(include)
  const live = report.live.filter(include)
  const rank = (row, ids) => ids.findIndex((id) => row.expected.includes(id)) + 1
  const result = {}
  for (const [mode, rows, answers] of [
    ['typed', manual, (row) => row.results.map((r) => r[0])],
    ['live', live, (row) => row.frames.at(-1).cards]
  ]) {
    const positive = rows.filter((row) => row.expected.length)
    const negative = rows.filter((row) => !row.expected.length)
    const shown = rows.flatMap((row) =>
      answers(row)
        .slice(0, 5)
        .map((id) => row.expected.includes(id))
    )
    const timing =
      mode === 'typed'
        ? rows.map((row) => row.ms)
        : positive.flatMap((row) => {
            const first = row.frames.find(
              (frame) => frame.ms >= (row.partialMs ?? row.finalMs) && rank(row, frame.cards)
            )
            return first ? [first.ms - (row.partialMs ?? row.finalMs)] : []
          })
    result[mode] = {
      positive: positive.length,
      negative: negative.length,
      top1: positive.filter((row) => rank(row, answers(row)) === 1).length,
      top5: positive.filter((row) => rank(row, answers(row)) > 0).length,
      abstain: negative.filter((row) => answers(row).length === 0).length,
      relevantShown: shown.filter(Boolean).length,
      totalShown: shown.length,
      p50Ms: percentile(timing, 0.5),
      p95Ms: percentile(timing, 0.95),
      timingN: timing.length
    }
  }
  const freshNegativeDelays = live.flatMap((row) => {
    if (row.expected.length || row.frames[0].cards.length === 0) return []
    const cleared = row.frames.find((frame) => frame.ms >= row.finalMs && frame.cards.length === 0)
    return cleared ? [cleared.ms - row.finalMs] : []
  })
  result.staleNegativeStarts = live.filter(
    (row) => !row.expected.length && row.frames[0].cards.length > 0
  ).length
  result.clearedStaleNegatives = freshNegativeDelays.length
  result.clearP95Ms = percentile(freshNegativeDelays, 0.95)
  const partials = live.filter((r) => r.partial)
  result.partialBeforeFinal = partials.filter((row) =>
    row.frames.some((f) => f.ms >= row.partialMs && f.ms < row.finalMs && rank(row, f.cards))
  ).length
  result.partials = partials.length
  return result
}
const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const summary = {
  all: score(report, () => true),
  development: score(report, (row) => !transfer.has(row.query)),
  transfer: score(report, (row) => transfer.has(row.query)),
  // Shared mappings appear in more than one Electron process on Linux.
  maxSampledAppRssMiB: Math.round(
    Math.max(
      ...report.memory.map((sample) => sample.reduce((sum, entry) => sum + entry.workingSetKiB, 0))
    ) / 1024
  )
}
console.log(JSON.stringify(summary, null, 2))
if (process.argv.includes('--check')) {
  const { typed, live, partialBeforeFinal, partials } = summary.all
  const checks = {
    complete:
      report.manual.length === 30 &&
      report.live.length === 30 &&
      report.typedUi?.length === 3 &&
      report.live[0]?.frames[0]?.cards.length === 0,
    typedRecall: typed.top5 >= 19,
    liveRecall: live.top5 >= 17,
    abstention: typed.abstain >= 9 && live.abstain >= 9,
    precision: live.totalShown > 0 && live.relevantShown / live.totalShown >= 0.8,
    provisional: partials === 5 && partialBeforeFinal >= 4,
    latency: typed.p95Ms <= 400 && live.p95Ms <= 400
  }
  const failed = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name)
  if (failed.length) {
    console.error('Scripture replay gate failed:', failed.join(', '))
    process.exitCode = 1
  }
}
