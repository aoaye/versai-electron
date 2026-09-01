import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadFixtures, runHarness } from './harness'
import { parseMatrixEntry } from './schema'

const spikeRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

function arg(name: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(name)
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1]
  return fallback
}

async function main(): Promise<void> {
  const matrixPath = arg('--matrix', join(spikeRoot, 'configs/covering-matrix.json'))!
  const runtimeFilter = arg('--runtime')
  const includeAdversarial = process.argv.includes('--adversarial')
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
  const outPath = join(outDir, `run-${Date.now()}.json`)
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
}

void main()
