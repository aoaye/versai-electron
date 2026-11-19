#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildSyntheticLiveScriptureCorpus,
  evaluateScriptureCalibration,
  parseLiveScriptureFixtureBundle,
  runLiveScriptureHarness,
  stableStringify,
  LiveScriptureFixtureValidationError
} from '../../../tests/harnesses/liveSuggestions/replay/index.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultOutDir = join(here, '../reports')
const gatesPath = join(here, '../end-to-end-gates.v1.json')
const policyPath = join(here, '../capability-policy.v1.json')

function usage(): never {
  console.error(
    'Usage: benchmark:live-scripture [--out <dir>] [--fixture <path>] [--validate-only]'
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  outDir: string
  fixturePath: string | null
  validateOnly: boolean
} {
  let outDir = defaultOutDir
  let fixturePath: string | null = null
  let validateOnly = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') {
      outDir = argv[++i] ?? usage()
    } else if (arg === '--fixture') {
      fixturePath = argv[++i] ?? usage()
    } else if (arg === '--validate-only') {
      validateOnly = true
    } else {
      usage()
    }
  }
  return { outDir, fixturePath, validateOnly }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
    automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
    vrs216Export: { thresholdAuthority: string; capabilityPolicy?: string }
  }
  const policy = JSON.parse(readFileSync(policyPath, 'utf8')) as {
    evidenceDesignation: string
    capabilities: Record<string, { status: string }>
    vrs217: { approvedCapabilities: string[] }
  }
  if (gates.automation.allowAutoSelect || gates.automation.allowAutoDisplayScripture) {
    console.error('end-to-end-gates.v1.json must keep automation disabled')
    process.exit(1)
  }
  if (gates.vrs216Export.thresholdAuthority !== 'vrs-216') {
    console.error('thresholdAuthority must remain vrs-216')
    process.exit(1)
  }
  if (gates.vrs216Export.capabilityPolicy !== 'capability-policy.v1.json') {
    console.error('capabilityPolicy export pointer missing')
    process.exit(1)
  }
  if (
    policy.evidenceDesignation === 'synthetic-regression-only' &&
    (policy.capabilities.auto_select?.status === 'pass' ||
      policy.capabilities.auto_display?.status === 'pass' ||
      policy.vrs217.approvedCapabilities.length > 0)
  ) {
    console.error('synthetic capability policy cannot approve automation')
    process.exit(1)
  }

  const bundle = args.fixturePath
    ? parseLiveScriptureFixtureBundle(JSON.parse(readFileSync(args.fixturePath, 'utf8')))
    : buildSyntheticLiveScriptureCorpus()

  parseLiveScriptureFixtureBundle(bundle)

  if (args.validateOnly) {
    console.log(`Validated ${bundle.cases.length} live-scripture fixture case(s).`)
    return
  }

  const report = runLiveScriptureHarness(bundle)
  const calibration = evaluateScriptureCalibration(report)
  mkdirSync(args.outDir, { recursive: true })
  const outPath = join(args.outDir, 'live-scripture-e2e.report.v1.json')
  const calibrationPath = join(args.outDir, 'scripture-calibration.v1.json')
  writeFileSync(outPath, stableStringify(report))
  writeFileSync(calibrationPath, stableStringify(calibration))
  console.log(`Wrote ${outPath}`)
  console.log(`Wrote ${calibrationPath}`)
  console.log(
    `cases=${report.summary.caseCount} usefulHitRate=${report.summary.usefulHitRate.toFixed(2)} abstentionRate=${report.summary.abstentionRate.toFixed(2)}`
  )
}

try {
  main()
} catch (error) {
  if (error instanceof LiveScriptureFixtureValidationError) {
    console.error(error.message)
    process.exit(1)
  }
  throw error
}
