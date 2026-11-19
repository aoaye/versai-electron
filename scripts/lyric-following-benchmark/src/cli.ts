#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runLyricFollowingHarness,
  stableStringify,
  type LyricFollowingTrackerId
} from '../../../tests/harnesses/lyricTracking/replay/harness.ts'
import { buildSyntheticCorpus } from '../../../tests/harnesses/lyricTracking/replay/fixtures/syntheticCorpus.ts'
import {
  FixtureValidationError,
  parseFixtureBundle
} from '../../../tests/harnesses/lyricTracking/replay/validateFixture.ts'
import { evaluateThresholds, parseThresholds, type LyricFollowingThresholds } from './thresholds.ts'
import { resolveOutputDirectory } from './outputPaths.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v2.json')
const defaultOutDir = join(here, '../reports')

function usage(): never {
  console.error(
    `Usage: benchmark:lyric-following [--fixture <path>] [--out <dir>] [--tracker lexical-baseline-v1|evidence-matcher-v1|adaptive-tracker-v1] [--measurement disabled|runtime] [--thresholds <path>|none] [--validate-only]`
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  fixturePath: string
  outDir: string
  validateOnly: boolean
  trackerId: LyricFollowingTrackerId
  thresholdsPath: string | null
  measurementMode: 'disabled' | 'runtime'
} {
  let fixturePath = defaultFixturePath
  let outDir = defaultOutDir
  let validateOnly = false
  let trackerId: LyricFollowingTrackerId = 'lexical-baseline-v1'
  let thresholdsPath: string | null = null
  let measurementMode: 'disabled' | 'runtime' = 'disabled'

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

  return { fixturePath, outDir, validateOnly, trackerId, thresholdsPath, measurementMode }
}

async function main(): Promise<void> {
  const { fixturePath, outDir, validateOnly, trackerId, thresholdsPath, measurementMode } =
    parseArgs(process.argv.slice(2))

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
  const resolvedOutDir = resolveOutputDirectory(
    outDir,
    defaultOutDir,
    measurementMode === 'runtime'
  )

  const reportFixturePath =
    fixturePath === defaultFixturePath ? 'fixtures/synthetic-corpus.v2.json' : fixturePath
  const result = runLyricFollowingHarness({
    fixture: bundle,
    fixturePath: reportFixturePath,
    trackerId,
    processingLatencyMode: measurementMode
  })
  mkdirSync(resolvedOutDir, { recursive: true })
  const reportStem =
    measurementMode === 'runtime' ? `${trackerId}.runtime-report.v2` : `${trackerId}.report.v2`
  const jsonPath = join(resolvedOutDir, `${reportStem}.json`)
  const mdPath = join(resolvedOutDir, `${reportStem}.md`)
  writeFileSync(jsonPath, `${result.json}\n`, 'utf8')
  writeFileSync(mdPath, result.markdown, 'utf8')
  console.log(`Wrote ${jsonPath}`)
  console.log(`Wrote ${mdPath}`)
  console.log(stableStringify({ aggregate: result.report.aggregate }))

  if (thresholdsPath) {
    let thresholds: LyricFollowingThresholds
    try {
      thresholds = parseThresholds(JSON.parse(readFileSync(thresholdsPath, 'utf8')))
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
