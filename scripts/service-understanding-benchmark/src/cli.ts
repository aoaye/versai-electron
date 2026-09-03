#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runServiceUnderstandingHarness,
  stableStringify,
  type ServiceUnderstandingRecognizerId
} from '../../../src/shared/serviceUnderstanding/replay/harness.ts'
import { buildSyntheticCorpus } from '../../../src/shared/serviceUnderstanding/replay/fixtures/syntheticCorpus.ts'
import {
  FixtureValidationError,
  parseFixtureBundle
} from '../../../src/shared/serviceUnderstanding/replay/validateFixture.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v1.json')
const defaultOutDir = join(here, '../reports')

function usage(): never {
  console.error(
    `Usage: benchmark:service-understanding [--fixture <path>] [--out <dir>] [--measurement disabled|runtime] [--validate-only]`
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  fixturePath: string
  outDir: string
  validateOnly: boolean
  recognizerId: ServiceUnderstandingRecognizerId
  measurementMode: 'disabled' | 'runtime'
} {
  let fixturePath = defaultFixturePath
  let outDir = defaultOutDir
  let validateOnly = false
  const recognizerId: ServiceUnderstandingRecognizerId = 'heuristic-baseline-v1'
  let measurementMode: 'disabled' | 'runtime' = 'disabled'

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--fixture') {
      fixturePath = argv[++i] ?? usage()
    } else if (arg === '--out') {
      outDir = argv[++i] ?? usage()
    } else if (arg === '--measurement') {
      const value = argv[++i] ?? usage()
      if (value !== 'disabled' && value !== 'runtime') usage()
      measurementMode = value
    } else if (arg === '--validate-only') {
      validateOnly = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }

  return { fixturePath, outDir, validateOnly, recognizerId, measurementMode }
}

async function main(): Promise<void> {
  const { fixturePath, outDir, validateOnly, recognizerId, measurementMode } = parseArgs(
    process.argv.slice(2)
  )

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(fixturePath, 'utf8'))
  } catch (error) {
    console.error(`Failed to read fixture ${fixturePath}:`, error)
    process.exit(1)
  }

  let bundle
  try {
    bundle = parseFixtureBundle(raw)
  } catch (error) {
    if (error instanceof FixtureValidationError) {
      console.error(error.message)
      process.exit(1)
    }
    throw error
  }

  if (fixturePath === defaultFixturePath) {
    const expectedBytes = `${stableStringify(buildSyntheticCorpus())}\n`
    const actualBytes = readFileSync(fixturePath, 'utf8')
    if (actualBytes !== expectedBytes) {
      console.error(
        'Checked-in synthetic fixture differs from stableStringify(buildSyntheticCorpus()) + newline'
      )
      process.exit(1)
    }
  }

  if (validateOnly) {
    console.log(`Fixture valid: ${fixturePath} (${bundle.cases.length} cases)`)
    return
  }

  if (measurementMode === 'runtime' && outDir === defaultOutDir) {
    console.error('Runtime measurement requires an explicit --out outside checked-in reports/')
    process.exit(1)
  }

  const reportFixturePath =
    fixturePath === defaultFixturePath ? 'fixtures/synthetic-corpus.v1.json' : fixturePath
  const result = runServiceUnderstandingHarness({
    fixture: bundle,
    fixturePath: reportFixturePath,
    recognizerId,
    processingLatencyMode: measurementMode
  })
  mkdirSync(outDir, { recursive: true })
  const reportStem =
    measurementMode === 'runtime'
      ? `${recognizerId}.runtime-report.v1`
      : `${recognizerId}.report.v1`
  const jsonPath = join(outDir, `${reportStem}.json`)
  const mdPath = join(outDir, `${reportStem}.md`)
  writeFileSync(jsonPath, `${result.json}\n`, 'utf8')
  writeFileSync(mdPath, result.markdown, 'utf8')
  console.log(`Wrote ${jsonPath}`)
  console.log(`Wrote ${mdPath}`)
  console.log(stableStringify({ aggregate: result.report.aggregate }))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
