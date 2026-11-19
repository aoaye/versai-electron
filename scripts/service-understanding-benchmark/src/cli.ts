#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runServiceUnderstandingHarness,
  stableStringify,
  type ServiceUnderstandingRecognizerId
} from '../../../tests/harnesses/serviceUnderstanding/replay/harness.ts'
import { buildSyntheticCorpus } from '../../../tests/harnesses/serviceUnderstanding/replay/fixtures/syntheticCorpus.ts'
import { isCiFixturePath } from '../../../tests/harnesses/serviceUnderstanding/replay/localCorpus.ts'
import {
  FixtureValidationError,
  parseFixtureBundle
} from '../../../tests/harnesses/serviceUnderstanding/replay/validateFixture.ts'
import { evaluateServiceUnderstandingGates } from '../../../tests/harnesses/serviceUnderstanding/gates/evaluateGates.ts'
import type {
  ServiceUnderstandingCapabilityPolicy,
  ServiceUnderstandingGateReportLike,
  ServiceUnderstandingThresholds
} from '../../../tests/harnesses/serviceUnderstanding/gates/types.ts'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v1.json')
const defaultOutDir = join(here, '../reports')
const defaultPolicyPath = join(here, '../capability-policy.v1.json')
const defaultThresholdsPath = join(here, '../thresholds.v1.json')

function usage(): never {
  console.error(
    [
      'Usage: benchmark:service-understanding [options]',
      '',
      'Options:',
      '  --fixture <path>              Fixture JSON (default: checked-in synthetic corpus)',
      '  --out <dir>                   Report output directory',
      '  --recognizer <id>             heuristic-baseline-v1 | phase-recognizer-v1 (default: heuristic-baseline-v1)',
      '  --measurement disabled|runtime  Latency + resource sampling (default: disabled)',
      '  --include-private-text        Append transcript text to markdown appendix',
      '  --allow-local-consented       Permit local_consented provenance (required for private corpora)',
      '  --validate-only               Schema + byte-parity check only',
      '  --evaluate-gates              Evaluate capability gates against a harness report',
      '  --report <path>               Harness report JSON for --evaluate-gates (default: run harness first)',
      '  --policy <path>               capability-policy.v1.json (default: checked-in)',
      '  --thresholds <path>           thresholds.v1.json (default: checked-in)',
      '  --help'
    ].join('\n')
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  fixturePath: string
  outDir: string
  validateOnly: boolean
  evaluateGates: boolean
  reportPath: string | null
  policyPath: string
  thresholdsPath: string
  recognizerId: ServiceUnderstandingRecognizerId
  measurementMode: 'disabled' | 'runtime'
  includePrivateText: boolean
  allowLocalConsented: boolean
} {
  let fixturePath = defaultFixturePath
  let outDir = defaultOutDir
  let validateOnly = false
  let evaluateGates = false
  let reportPath: string | null = null
  let policyPath = defaultPolicyPath
  let thresholdsPath = defaultThresholdsPath
  let recognizerId: ServiceUnderstandingRecognizerId = 'heuristic-baseline-v1'
  let measurementMode: 'disabled' | 'runtime' = 'disabled'
  let includePrivateText = false
  let allowLocalConsented = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--fixture') {
      fixturePath = argv[++i] ?? usage()
    } else if (arg === '--out') {
      outDir = argv[++i] ?? usage()
    } else if (arg === '--recognizer') {
      const value = argv[++i] ?? usage()
      if (value !== 'heuristic-baseline-v1' && value !== 'phase-recognizer-v1') usage()
      recognizerId = value
    } else if (arg === '--measurement') {
      const value = argv[++i] ?? usage()
      if (value !== 'disabled' && value !== 'runtime') usage()
      measurementMode = value
    } else if (arg === '--include-private-text') {
      includePrivateText = true
    } else if (arg === '--allow-local-consented') {
      allowLocalConsented = true
    } else if (arg === '--validate-only') {
      validateOnly = true
    } else if (arg === '--evaluate-gates') {
      evaluateGates = true
    } else if (arg === '--report') {
      reportPath = argv[++i] ?? usage()
    } else if (arg === '--policy') {
      policyPath = argv[++i] ?? usage()
    } else if (arg === '--thresholds') {
      thresholdsPath = argv[++i] ?? usage()
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }

  return {
    fixturePath,
    outDir,
    validateOnly,
    evaluateGates,
    reportPath,
    policyPath,
    thresholdsPath,
    recognizerId,
    measurementMode,
    includePrivateText,
    allowLocalConsented
  }
}

function loadJson<T>(path: string, label: string): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch (error) {
    console.error(`Failed to read ${label} ${path}:`, error)
    process.exit(1)
  }
}

function runGateEvaluation(options: {
  report: ServiceUnderstandingGateReportLike
  policyPath: string
  thresholdsPath: string
  outDir: string
}): void {
  const policy = loadJson<ServiceUnderstandingCapabilityPolicy>(options.policyPath, 'policy')
  const thresholds = loadJson<ServiceUnderstandingThresholds>(options.thresholdsPath, 'thresholds')
  const evaluation = evaluateServiceUnderstandingGates({
    report: options.report,
    policy,
    thresholds,
    liveProvisionalEnabled: false
  })

  mkdirSync(options.outDir, { recursive: true })
  const jsonPath = join(options.outDir, 'capability-gates.v1.json')
  writeFileSync(jsonPath, `${stableStringify(evaluation)}\n`, 'utf8')

  console.log(`Wrote ${jsonPath}`)
  console.log(
    stableStringify({
      exitNonZero: evaluation.exitNonZero,
      exitReasons: evaluation.exitReasons,
      failClosed: evaluation.failClosed,
      capabilities: evaluation.capabilities.map((row) => ({
        capability: row.capability,
        decision: row.decision,
        policyDecision: row.policyDecision
      })),
      proceduralGates: evaluation.proceduralGates.map((row) => ({
        id: row.id,
        decision: row.decision
      }))
    })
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
  const {
    fixturePath,
    outDir,
    validateOnly,
    evaluateGates,
    reportPath,
    policyPath,
    thresholdsPath,
    recognizerId,
    measurementMode,
    includePrivateText,
    allowLocalConsented
  } = parseArgs(process.argv.slice(2))

  if (evaluateGates && reportPath) {
    const report = loadJson<ServiceUnderstandingGateReportLike>(reportPath, 'report')
    runGateEvaluation({ report, policyPath, thresholdsPath, outDir })
    return
  }

  const usingDefaultFixture = fixturePath === defaultFixturePath

  if (allowLocalConsented && usingDefaultFixture) {
    console.error(
      '--allow-local-consented is for private local corpora; do not combine with the default CI fixture path'
    )
    process.exit(1)
  }

  if (allowLocalConsented && isCiFixturePath(fixturePath)) {
    console.error(`Refusing --allow-local-consented against CI fixture path: ${fixturePath}`)
    process.exit(1)
  }

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(fixturePath, 'utf8'))
  } catch (error) {
    console.error(`Failed to read fixture ${fixturePath}:`, error)
    process.exit(1)
  }

  let bundle
  try {
    bundle = parseFixtureBundle(raw, { allowLocalConsented })
  } catch (error) {
    if (error instanceof FixtureValidationError) {
      console.error(error.message)
      process.exit(1)
    }
    throw error
  }

  if (usingDefaultFixture) {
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

  const reportFixturePath = usingDefaultFixture ? 'fixtures/synthetic-corpus.v1.json' : fixturePath
  const result = runServiceUnderstandingHarness({
    fixture: bundle,
    fixturePath: reportFixturePath,
    recognizerId,
    processingLatencyMode: measurementMode,
    resourceMeasurementMode: measurementMode,
    allowLocalConsented,
    includePrivateText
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
  console.log(
    stableStringify({
      aggregate: {
        caseCount: result.report.aggregate.caseCount,
        microF1: result.report.aggregate.microF1,
        macroF1: result.report.aggregate.macroF1,
        topic: result.report.aggregate.topic,
        extraction: result.report.aggregate.extraction,
        noteEvidence: result.report.aggregate.noteEvidence,
        resources: result.report.aggregate.resources
      }
    })
  )

  if (evaluateGates) {
    runGateEvaluation({
      report: result.report as ServiceUnderstandingGateReportLike,
      policyPath,
      thresholdsPath,
      outDir
    })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
