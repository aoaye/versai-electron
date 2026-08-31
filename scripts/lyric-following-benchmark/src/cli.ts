#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runLyricFollowingHarness,
  stableStringify,
  type LyricFollowingTrackerId
} from '../../../src/shared/lyricTracking/replay/harness.ts'
import {
  FixtureValidationError,
  parseFixtureBundle
} from '../../../src/shared/lyricTracking/replay/validateFixture.ts'
import { evaluateThresholds, type LyricFollowingThresholds } from './thresholds.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.json')
const defaultOutDir = join(here, '../results')
const defaultThresholdsPath = join(here, '../thresholds.json')

function usage(): never {
  console.error(
    `Usage: benchmark:lyric-following [--fixture <path>] [--out <dir>] [--tracker lexical-baseline-v1|evidence-matcher-v1|adaptive-tracker-v1] [--thresholds <path>|none] [--validate-only]`
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  fixturePath: string
  outDir: string
  validateOnly: boolean
  trackerId: LyricFollowingTrackerId
  thresholdsPath: string | null
} {
  let fixturePath = defaultFixturePath
  let outDir = defaultOutDir
  let validateOnly = false
  let trackerId: LyricFollowingTrackerId = 'lexical-baseline-v1'
  let thresholdsPath: string | null = defaultThresholdsPath

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--fixture') {
      fixturePath = argv[++i] ?? usage()
    } else if (arg === '--out') {
      outDir = argv[++i] ?? usage()
    } else if (arg === '--tracker') {
      const value = argv[++i] ?? usage()
      if (
        value !== 'lexical-baseline-v1' &&
        value !== 'evidence-matcher-v1' &&
        value !== 'adaptive-tracker-v1'
      ) {
        console.error(`Unknown tracker: ${value}`)
        usage()
      }
      trackerId = value
    } else if (arg === '--thresholds') {
      const value = argv[++i] ?? usage()
      thresholdsPath = value === 'none' ? null : value
    } else if (arg === '--validate-only') {
      validateOnly = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }

  return { fixturePath, outDir, validateOnly, trackerId, thresholdsPath }
}

async function main(): Promise<void> {
  const { fixturePath, outDir, validateOnly, trackerId, thresholdsPath } = parseArgs(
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

  if (validateOnly) {
    console.log(`Fixture valid: ${fixturePath} (${bundle.cases.length} cases)`)
    return
  }

  const result = runLyricFollowingHarness({ fixture: bundle, fixturePath, trackerId })
  mkdirSync(outDir, { recursive: true })
  const jsonPath = join(outDir, 'report.json')
  const mdPath = join(outDir, 'report.md')
  writeFileSync(jsonPath, `${result.json}\n`, 'utf8')
  writeFileSync(mdPath, result.markdown, 'utf8')
  console.log(`Wrote ${jsonPath}`)
  console.log(`Wrote ${mdPath}`)
  console.log(stableStringify({ aggregate: result.report.aggregate }))

  if (thresholdsPath && trackerId === 'adaptive-tracker-v1') {
    let thresholds: LyricFollowingThresholds
    try {
      thresholds = JSON.parse(readFileSync(thresholdsPath, 'utf8')) as LyricFollowingThresholds
    } catch (error) {
      console.error(`Failed to read thresholds ${thresholdsPath}:`, error)
      process.exit(1)
    }
    const gate = evaluateThresholds(result.report, thresholds)
    if (!gate.ok) {
      console.error('Threshold regression:')
      for (const failure of gate.failures) console.error(`  - ${failure}`)
      process.exit(1)
    }
    console.log(`Thresholds PASS (${thresholdsPath})`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
