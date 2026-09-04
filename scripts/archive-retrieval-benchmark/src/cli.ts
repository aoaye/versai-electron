#!/usr/bin/env node
/**
 * VRS-268 archive retrieval benchmark CLI.
 * Offline harness — not imported by the Electron app.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateArchiveRetrievalGates } from '../../../src/shared/serviceArchive/archiveRetrievalGates/evaluateGates'
import type {
  ArchiveRetrievalCapabilityPolicy,
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalThresholds
} from '../../../src/shared/serviceArchive/archiveRetrievalGates/types'
import { ARCHIVE_RETRIEVAL_SELECTED_PROFILE } from '../../../src/shared/serviceArchive/archiveRetrievalProfile'
import { buildAllSyntheticCorpora, stableStringify } from './corpus'
import { runArchiveRetrievalHarness } from './harness'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v1.json')
const defaultOutDir = join(here, '../reports')
const defaultPolicyPath = join(here, '../capability-policy.v1.json')
const defaultThresholdsPath = join(here, '../thresholds.v1.json')

function usage(): never {
  console.error(
    [
      'Usage: benchmark:archive-retrieval [options]',
      '',
      'Options:',
      '  --out <dir>           Report output directory',
      '  --validate-only       Schema / fixture byte-parity check only',
      '  --evaluate-gates      Evaluate capability gates (runs harness unless --report)',
      '  --report <path>       Existing harness report JSON for --evaluate-gates',
      '  --policy <path>       capability-policy.v1.json',
      '  --thresholds <path>   thresholds.v1.json',
      '  --include-large       Also run large synthetic corpus (soak; not CI default)',
      '  --write-fixture       Rewrite fixtures/synthetic-corpus.v1.json from generator',
      '  --help'
    ].join('\n')
  )
  process.exit(1)
}

function parseArgs(argv: string[]): {
  outDir: string
  validateOnly: boolean
  evaluateGates: boolean
  reportPath: string | null
  policyPath: string
  thresholdsPath: string
  includeLarge: boolean
  writeFixture: boolean
} {
  let outDir = defaultOutDir
  let validateOnly = false
  let evaluateGates = false
  let reportPath: string | null = null
  let policyPath = defaultPolicyPath
  let thresholdsPath = defaultThresholdsPath
  let includeLarge = false
  let writeFixture = false

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') {
      outDir = argv[++i] ?? usage()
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
    } else if (arg === '--include-large') {
      includeLarge = true
    } else if (arg === '--write-fixture') {
      writeFixture = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
      console.error(`Unknown argument: ${arg}`)
      usage()
    }
  }

  return {
    outDir,
    validateOnly,
    evaluateGates,
    reportPath,
    policyPath,
    thresholdsPath,
    includeLarge,
    writeFixture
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
  report: ArchiveRetrievalGateReportLike
  policyPath: string
  thresholdsPath: string
  outDir: string
}): void {
  const policy = loadJson<ArchiveRetrievalCapabilityPolicy>(options.policyPath, 'policy')
  const thresholds = loadJson<ArchiveRetrievalThresholds>(options.thresholdsPath, 'thresholds')
  const evaluation = evaluateArchiveRetrievalGates({
    report: options.report,
    policy,
    thresholds
  })

  mkdirSync(options.outDir, { recursive: true })
  const jsonPath = join(options.outDir, 'capability-gates.v1.json')
  writeFileSync(jsonPath, `${JSON.stringify(evaluation, null, 2)}\n`, 'utf8')

  console.log(`Wrote ${jsonPath}`)
  console.log(
    JSON.stringify(
      {
        exitNonZero: evaluation.exitNonZero,
        exitReasons: evaluation.exitReasons,
        persistenceOk: evaluation.persistenceOk,
        allocationOk: evaluation.allocationOk,
        selectedDefault: ARCHIVE_RETRIEVAL_SELECTED_PROFILE.defaultSmallMedium,
        semanticUnavailableFallback: ARCHIVE_RETRIEVAL_SELECTED_PROFILE.semanticUnavailableFallback,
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

function validateFixture(): void {
  const expected = buildAllSyntheticCorpora()
  const expectedBytes = stableStringify({
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    corpora: expected
  })
  const actualBytes = readFileSync(defaultFixturePath, 'utf8')
  if (actualBytes !== expectedBytes) {
    console.error(
      'Checked-in synthetic fixture differs from stableStringify(buildAllSyntheticCorpora()) wrapper'
    )
    process.exit(1)
  }
  console.log(
    `Fixture valid: ${defaultFixturePath} (small=${expected.small.documents.length} docs, medium=${expected.medium.documents.length} docs)`
  )
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  if (args.writeFixture) {
    const payload = {
      version: 1 as const,
      evidenceDesignation: 'synthetic-regression-only' as const,
      corpora: buildAllSyntheticCorpora()
    }
    writeFileSync(defaultFixturePath, stableStringify(payload), 'utf8')
    console.log(`Wrote ${defaultFixturePath}`)
    return
  }

  if (args.validateOnly) {
    validateFixture()
    return
  }

  if (args.evaluateGates && args.reportPath) {
    const report = loadJson<ArchiveRetrievalGateReportLike>(args.reportPath, 'report')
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

  const { report, json, markdown } = await runArchiveRetrievalHarness({
    includeLarge: args.includeLarge,
    fixturePath: 'fixtures/synthetic-corpus.v1.json'
  })

  mkdirSync(args.outDir, { recursive: true })
  const jsonPath = join(args.outDir, 'archive-retrieval.report.v1.json')
  const mdPath = join(args.outDir, 'archive-retrieval.report.v1.md')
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
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
