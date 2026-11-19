import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  defaultManifestPaths,
  evaluateCapabilityGates,
  loadDecisionManifest,
  loadThresholdsManifest
} from '../../../tests/harnesses/structuredGeneration/verification/evaluateCapabilityGates'
import { loadFixtures, runHarness } from './harness'
import { parseMatrixEntry } from './schema'

const spikeRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = join(spikeRoot, '../..')

function arg(name: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(name)
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1]
  return fallback
}

async function main(): Promise<void> {
  const matrixPath = arg('--matrix', join(spikeRoot, 'configs/covering-matrix.json'))!
  const runtimeFilter = arg('--runtime')
  const includeAdversarial = process.argv.includes('--adversarial')
  const runGate = process.argv.includes('--gate')
  const matrix = JSON.parse(readFileSync(matrixPath, 'utf8')) as unknown[]
  const entries = matrix
    .map(parseMatrixEntry)
    .filter((e) => !runtimeFilter || e.runtime === runtimeFilter)
  const fixtures = loadFixtures(join(spikeRoot, 'fixtures'))
  const results = []
  for (const entry of entries) {
    results.push(await runHarness(entry, fixtures, { includeAdversarial }))
  }
  const outDir = join(spikeRoot, 'results')
  mkdirSync(outDir, { recursive: true })
  const stamp = Date.now()
  const outPath = join(outDir, `run-${stamp}.json`)
  writeFileSync(
    outPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)
  )
  console.log(`Wrote ${results.length} result(s) to ${outPath}`)
  for (const r of results) {
    console.log(
      `${r.configId}: schema=${(r.schemaValidRate * 100).toFixed(0)}% task=${(r.taskValidRate * 100).toFixed(0)}% p95=${r.latencyMs.p95.toFixed(0)}ms`
    )
  }

  if (runGate) {
    const manifestPaths = defaultManifestPaths(repoRoot)
    const report = evaluateCapabilityGates({
      metrics: results,
      fixtures,
      thresholds: loadThresholdsManifest(manifestPaths.thresholds),
      decision: loadDecisionManifest(manifestPaths.decision)
    })
    const gatePath = join(outDir, `capability-gate-table-${stamp}.json`)
    const reportPath = join(outDir, `verification-report-${stamp}.json`)
    writeFileSync(gatePath, JSON.stringify(report.rows, null, 2))
    writeFileSync(reportPath, JSON.stringify(report, null, 2))
    console.log(`Wrote capability gate table to ${gatePath}`)
    console.log(`Wrote verification report to ${reportPath}`)
    const blocked = report.rows.filter((row) => row.verdict === 'BLOCKED')
    const deferred = report.rows.filter((row) => row.verdict === 'DEFER')
    const passed = report.rows.filter((row) => row.verdict === 'PASS')
    console.log(
      `Gate summary: PASS=${passed.length} DEFER=${deferred.length} BLOCKED=${blocked.length} overall=${report.overallPass ? 'PASS' : 'FAIL'}`
    )
    if (!report.overallPass) {
      console.error('Structured-generation verification gate failed')
      process.exit(1)
    }
  }
}

void main()
