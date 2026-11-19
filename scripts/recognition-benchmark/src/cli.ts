#!/usr/bin/env node
/**
 * VRS-279 post-service speaker recognition benchmark CLI.
 * Offline harness — not imported by the Electron app.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateRecognitionGates } from '../../../tests/harnesses/speakerRecognition/recognitionGates/evaluateGates'
import type {
  SpeakerRecognitionCapabilityPolicy,
  SpeakerRecognitionGateReportLike,
  SpeakerRecognitionThresholds
} from '../../../tests/harnesses/speakerRecognition/recognitionGates/types'
import { SELECTED_SPEAKER_RECOGNITION_PROFILE } from '../../../src/shared/speakerRecognition/recognitionProfile'
import { buildSyntheticCorpus, stableStringify } from './corpus'
import { runRecognitionHarness } from './harness'
import { installLeakGuard } from './privacy/leakGuard'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v1.json')
const defaultOutDir = join(here, '../reports')
const defaultPolicyPath = join(here, '../capability-policy.v1.json')
const defaultThresholdsPath = join(here, '../thresholds.v1.json')

function usage(): never {
  console.error(
    [
      'Usage: benchmark:recognition [options]',
      '',
      'Options:',
      '  --out <dir>          Report output directory',
      '  --validate-only      Schema / fixture byte-parity check only',
      '  --evaluate-gates     Evaluate VRS-279 recognition capability gates',
      '  --report <path>      Existing harness report JSON for --evaluate-gates',
      '  --policy <path>      capability-policy.v1.json',
      '  --thresholds <path>  thresholds.v1.json',
      '  --write-fixture      Rewrite fixtures/synthetic-corpus.v1.json from generator',
      '  --help'
    ].join('\n')
  )
  process.exit(1)
}

interface ParsedArgs {
  outDir: string
  validateOnly: boolean
  evaluateGates: boolean
  reportPath: string | null
  policyPath: string
  thresholdsPath: string
  writeFixture: boolean
}

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    outDir: defaultOutDir,
    validateOnly: false,
    evaluateGates: false,
    reportPath: null,
    policyPath: defaultPolicyPath,
    thresholdsPath: defaultThresholdsPath,
    writeFixture: false
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') args.outDir = argv[++i] ?? usage()
    else if (arg === '--validate-only') args.validateOnly = true
    else if (arg === '--evaluate-gates') args.evaluateGates = true
    else if (arg === '--report') args.reportPath = argv[++i] ?? usage()
    else if (arg === '--policy') args.policyPath = argv[++i] ?? usage()
    else if (arg === '--thresholds') args.thresholdsPath = argv[++i] ?? usage()
    else if (arg === '--write-fixture') args.writeFixture = true
    else if (arg === '--help' || arg === '-h') usage()
    else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }
  return args
}

function loadJson<T>(path: string, label: string): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch (error) {
    console.error(`Failed to read ${label} ${path}:`, error)
    process.exit(1)
  }
}

function validateFixture(): void {
  const expected = buildSyntheticCorpus()
  const expectedBytes = stableStringify(expected)
  const actualBytes = readFileSync(defaultFixturePath, 'utf8')
  if (actualBytes !== expectedBytes) {
    console.error(
      'Checked-in synthetic fixture differs from stableStringify(buildSyntheticCorpus())'
    )
    process.exit(1)
  }
  console.log(
    `Fixture valid: ${defaultFixturePath} (enrolled=${expected.enrolledSpeakers.length} trials=${expected.trials.length})`
  )
}

function runGateEvaluation(options: {
  report: SpeakerRecognitionGateReportLike
  policyPath: string
  thresholdsPath: string
  outDir: string
}): void {
  const policy = loadJson<SpeakerRecognitionCapabilityPolicy>(options.policyPath, 'policy')
  const thresholds = loadJson<SpeakerRecognitionThresholds>(options.thresholdsPath, 'thresholds')
  const evaluation = evaluateRecognitionGates({ report: options.report, policy, thresholds })

  mkdirSync(options.outDir, { recursive: true })
  const jsonPath = join(options.outDir, 'recognition-gates.v1.json')
  writeFileSync(jsonPath, `${JSON.stringify(evaluation, null, 2)}\n`, 'utf8')

  console.log(`Wrote ${jsonPath}`)
  console.log(
    JSON.stringify(
      {
        exitNonZero: evaluation.exitNonZero,
        exitReasons: evaluation.exitReasons,
        privacyOk: evaluation.privacyOk,
        allocationOk: evaluation.allocationOk,
        selectedProfile: evaluation.selectedProfile,
        recognitionCapability: evaluation.recognitionCapability,
        manualAssignmentFallback: evaluation.manualAssignmentFallback,
        capabilities: evaluation.capabilities.map((row) => ({
          capability: row.capability,
          decision: row.decision,
          policyDecision: row.policyDecision
        })),
        proceduralGates: evaluation.proceduralGates.map((row) => ({
          id: row.id,
          decision: row.decision
        }))
      },
      null,
      2
    )
  )

  if (evaluation.exitNonZero) {
    console.error('Gate evaluation FAILED:')
    for (const reason of evaluation.exitReasons) {
      console.error(`  - ${reason}`)
    }
    process.exit(1)
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  if (args.writeFixture) {
    // Fixture regeneration mode — no network is possible anyway, but keep
    // this consistent with the diarization harness that also skips the
    // leak guard install here.
    writeFileSync(defaultFixturePath, stableStringify(buildSyntheticCorpus()), 'utf8')
    console.log(`Wrote ${defaultFixturePath}`)
    return
  }

  installLeakGuard()

  if (args.validateOnly) {
    validateFixture()
    return
  }

  if (args.evaluateGates && args.reportPath) {
    const report = loadJson<SpeakerRecognitionGateReportLike>(args.reportPath, 'report')
    runGateEvaluation({
      report,
      policyPath: args.policyPath,
      thresholdsPath: args.thresholdsPath,
      outDir: args.outDir
    })
    return
  }

  // Ensure fixture parity before measuring
  validateFixture()

  const { report, json, markdown } = await runRecognitionHarness({
    fixturePath: 'fixtures/synthetic-corpus.v1.json'
  })

  mkdirSync(args.outDir, { recursive: true })
  const jsonPath = join(args.outDir, 'recognition.report.v1.json')
  const mdPath = join(args.outDir, 'recognition.report.v1.md')
  writeFileSync(jsonPath, json, 'utf8')
  writeFileSync(mdPath, markdown, 'utf8')
  console.log(`Wrote ${jsonPath}`)
  console.log(`Wrote ${mdPath}`)

  if (args.evaluateGates) {
    runGateEvaluation({
      report,
      policyPath: args.policyPath,
      thresholdsPath: args.thresholdsPath,
      outDir: args.outDir
    })
  }

  console.log(
    JSON.stringify(
      {
        selectedProfile: SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile,
        recognitionCapability: SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability,
        manualAssignmentFallback: SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback,
        liveRecognitionAllowed: SELECTED_SPEAKER_RECOGNITION_PROFILE.privacy.liveRecognition.allowed
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
