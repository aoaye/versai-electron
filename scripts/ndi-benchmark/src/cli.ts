import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_MATRIX } from './schema'
import { buildPlatformTable } from './platformTable'
import { runCase, spikeRoot } from './runHarness'

function parseArgs(argv: string[]): { sustained: boolean; caseId?: string } {
  let sustained = false
  let caseId: string | undefined
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sustained') sustained = true
    if (argv[i] === '--case' && argv[i + 1]) caseId = argv[++i]
  }
  return { sustained, caseId }
}

async function main(): Promise<void> {
  const { sustained, caseId } = parseArgs(process.argv.slice(2))
  let cases = DEFAULT_MATRIX.filter((c) => (sustained ? true : !c.sustained))
  if (caseId) cases = cases.filter((c) => c.id === caseId)
  if (cases.length === 0) {
    console.error('No cases selected')
    process.exit(2)
  }

  const resultsDir = path.join(spikeRoot, 'results')
  fs.mkdirSync(resultsDir, { recursive: true })

  const results = []
  for (const c of cases) {
    console.error(`Running ${c.id} ...`)
    const row = runCase(c)
    results.push(row)
    console.error(`  → ${row.status}`)
    // Give mDNS/Avahi a beat between cases.
    await new Promise((r) => setTimeout(r, 750))
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const resultsPath = path.join(resultsDir, `ndi-matrix-${stamp}.json`)
  const table = buildPlatformTable(results)
  const tablePath = path.join(resultsDir, `platform-table-${stamp}.json`)

  fs.writeFileSync(resultsPath, JSON.stringify({ results }, null, 2))
  fs.writeFileSync(tablePath, JSON.stringify({ table }, null, 2))

  console.log(JSON.stringify({ resultsPath, tablePath, table }, null, 2))

  const hostFail = results.some((r) => r.status.startsWith('fail'))
  process.exit(hostFail ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
