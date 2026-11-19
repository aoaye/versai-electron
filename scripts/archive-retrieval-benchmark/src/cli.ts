#!/usr/bin/env node
/**
 * VRS-268 archive retrieval benchmark CLI (extended by VRS-274 for Epic 44).
 * Offline harness — not imported by the Electron app.
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateArchiveRetrievalGates } from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/evaluateGates'
import type {
  ArchiveRetrievalCapabilityPolicy,
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalThresholds
} from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/types'
import { ARCHIVE_RETRIEVAL_SELECTED_PROFILE } from '../../../src/shared/serviceArchive/archiveRetrievalProfile'
import { evaluateArchiveEpic44Gates } from '../../../tests/harnesses/serviceArchive/archiveEpic44Gates/evaluateGates'
import type {
  Epic44CapabilityPolicy,
  Epic44PackagedOsId,
  Epic44PlatformRecordShape,
  Epic44Thresholds,
  Epic44VerificationReport
} from '../../../tests/harnesses/serviceArchive/archiveEpic44Gates/types'
import { EPIC44_PACKAGED_OS_IDS } from '../../../tests/harnesses/serviceArchive/archiveEpic44Gates/types'
import { buildAllSyntheticCorpora, stableStringify } from './corpus'
import { runArchiveRetrievalHarness } from './harness'
import { buildEpic44VerificationReport, emptyPlatformRecordShape } from './epic44/aggregator'

const here = dirname(fileURLToPath(import.meta.url))
const defaultFixturePath = join(here, '../fixtures/synthetic-corpus.v1.json')
const defaultOutDir = join(here, '../reports')
const defaultPolicyPath = join(here, '../capability-policy.v1.json')
const defaultThresholdsPath = join(here, '../thresholds.v1.json')
const defaultEpic44PolicyPath = join(here, '../epic44-policy.v1.json')
const defaultEpic44ThresholdsPath = join(here, '../epic44-thresholds.v1.json')
const defaultPlatformsDir = join(here, '../epic44-platforms')
const defaultE2eSnapshotPath = join(here, '../reports/epic44-e2e.snapshot.v1.json')

function usage(): never {
  console.error(
    [
      'Usage: benchmark:archive-retrieval [options]',
      '',
      'Options:',
      '  --out <dir>                 Report output directory',
      '  --validate-only             Schema / fixture byte-parity check only',
      '  --evaluate-gates            Evaluate VRS-268 retrieval capability gates',
      '  --epic44                    Compose VRS-268 + e2e snapshot + platform records into Epic 44 report',
      '  --evaluate-epic44-gates     Evaluate Epic 44 capability gates (implies --epic44)',
      '  --e2e-snapshot <path>       Optional Epic 44 e2e snapshot JSON (defaults to reports/epic44-e2e.snapshot.v1.json)',
      '  --record-packaged <os>      Write a packaged-record template under epic44-platforms/local/<os>.record.v1.json',
      '  --operator <handle>         Operator handle for --record-packaged (default: operator-handle)',
      '  --build <version>           Build version for --record-packaged (default: 0.0.0)',
      '  --runtime <id>              Runtime id for --record-packaged (default: electron)',
      '  --report <path>             Existing harness report JSON for --evaluate-gates',
      '  --policy <path>             capability-policy.v1.json',
      '  --thresholds <path>         thresholds.v1.json',
      '  --epic44-policy <path>      epic44-policy.v1.json',
      '  --epic44-thresholds <path>  epic44-thresholds.v1.json',
      '  --platforms-dir <path>      Epic 44 platforms directory (default: epic44-platforms/)',
      '  --include-large             Also run large synthetic corpus (soak; not CI default)',
      '  --write-fixture             Rewrite fixtures/synthetic-corpus.v1.json from generator',
      '  --help'
    ].join('\n')
  )
  process.exit(1)
}

interface ParsedArgs {
  outDir: string
  validateOnly: boolean
  evaluateGates: boolean
  epic44: boolean
  evaluateEpic44Gates: boolean
  e2eSnapshotPath: string
  recordPackaged: Epic44PackagedOsId | null
  operator: string
  buildVersion: string
  runtimeId: string
  reportPath: string | null
  policyPath: string
  thresholdsPath: string
  epic44PolicyPath: string
  epic44ThresholdsPath: string
  platformsDir: string
  includeLarge: boolean
  writeFixture: boolean
}

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    outDir: defaultOutDir,
    validateOnly: false,
    evaluateGates: false,
    epic44: false,
    evaluateEpic44Gates: false,
    e2eSnapshotPath: defaultE2eSnapshotPath,
    recordPackaged: null,
    operator: 'operator-handle',
    buildVersion: '0.0.0',
    runtimeId: 'electron',
    reportPath: null,
    policyPath: defaultPolicyPath,
    thresholdsPath: defaultThresholdsPath,
    epic44PolicyPath: defaultEpic44PolicyPath,
    epic44ThresholdsPath: defaultEpic44ThresholdsPath,
    platformsDir: defaultPlatformsDir,
    includeLarge: false,
    writeFixture: false
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') {
      args.outDir = argv[++i] ?? usage()
    } else if (arg === '--validate-only') {
      args.validateOnly = true
    } else if (arg === '--evaluate-gates') {
      args.evaluateGates = true
    } else if (arg === '--epic44') {
      args.epic44 = true
    } else if (arg === '--evaluate-epic44-gates') {
      args.evaluateEpic44Gates = true
      args.epic44 = true
    } else if (arg === '--e2e-snapshot') {
      args.e2eSnapshotPath = argv[++i] ?? usage()
    } else if (arg === '--record-packaged') {
      const value = argv[++i] ?? usage()
      if (!(EPIC44_PACKAGED_OS_IDS as readonly string[]).includes(value)) {
        console.error(`--record-packaged expects one of: ${EPIC44_PACKAGED_OS_IDS.join(', ')}`)
        process.exit(1)
      }
      args.recordPackaged = value as Epic44PackagedOsId
    } else if (arg === '--operator') {
      args.operator = argv[++i] ?? usage()
    } else if (arg === '--build') {
      args.buildVersion = argv[++i] ?? usage()
    } else if (arg === '--runtime') {
      args.runtimeId = argv[++i] ?? usage()
    } else if (arg === '--report') {
      args.reportPath = argv[++i] ?? usage()
    } else if (arg === '--policy') {
      args.policyPath = argv[++i] ?? usage()
    } else if (arg === '--thresholds') {
      args.thresholdsPath = argv[++i] ?? usage()
    } else if (arg === '--epic44-policy') {
      args.epic44PolicyPath = argv[++i] ?? usage()
    } else if (arg === '--epic44-thresholds') {
      args.epic44ThresholdsPath = argv[++i] ?? usage()
    } else if (arg === '--platforms-dir') {
      args.platformsDir = argv[++i] ?? usage()
    } else if (arg === '--include-large') {
      args.includeLarge = true
    } else if (arg === '--write-fixture') {
      args.writeFixture = true
    } else if (arg === '--help' || arg === '-h') {
      usage()
    } else {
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

function runRecordPackaged(args: ParsedArgs): void {
  if (!args.recordPackaged) usage()
  const os = args.recordPackaged
  const localDir = join(args.platformsDir, 'local')
  mkdirSync(localDir, { recursive: true })
  const path = join(localDir, `${os}.record.v1.json`)
  if (existsSync(path)) {
    console.error(
      `Refusing to overwrite existing packaged record ${path}. Edit it in place or delete first.`
    )
    process.exit(1)
  }
  const shape: Epic44PlatformRecordShape = emptyPlatformRecordShape(os, {
    operator: args.operator,
    buildVersion: args.buildVersion,
    runtime: args.runtimeId
  })
  writeFileSync(path, `${JSON.stringify(shape, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${path}`)
  console.log(
    `Edit checklist booleans + notes, then rerun benchmark:archive-epic44:gates to evaluate.`
  )
}

function loadE2eSnapshot(path: string): Epic44VerificationReport['e2e'] | null {
  if (!existsSync(path)) return null
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as {
      e2e?: Epic44VerificationReport['e2e']
    }
    return raw.e2e ?? null
  } catch (error) {
    console.error(`Failed to parse e2e snapshot ${path}:`, error)
    return null
  }
}

function runEpic44(options: {
  args: ParsedArgs
  retrievalReport: ArchiveRetrievalGateReportLike
  retrievalEvaluation: ReturnType<typeof evaluateArchiveRetrievalGates>
}): void {
  const { args, retrievalReport, retrievalEvaluation } = options
  const composed = buildEpic44VerificationReport({
    retrieval: retrievalReport,
    retrievalEvaluation,
    platformsDir: args.platformsDir,
    fixturePath: 'fixtures/synthetic-corpus.v1.json'
  })

  const snapshot = loadE2eSnapshot(args.e2eSnapshotPath)
  const report: Epic44VerificationReport = snapshot ? { ...composed, e2e: snapshot } : composed

  mkdirSync(args.outDir, { recursive: true })
  const reportPath = join(args.outDir, 'archive-epic44.report.v1.json')
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${reportPath}`)

  if (!args.evaluateEpic44Gates) return

  const policy = loadJson<Epic44CapabilityPolicy>(args.epic44PolicyPath, 'epic44 policy')
  const thresholds = loadJson<Epic44Thresholds>(args.epic44ThresholdsPath, 'epic44 thresholds')

  const evaluation = evaluateArchiveEpic44Gates({ report, policy, thresholds })
  const gatesPath = join(args.outDir, 'archive-epic44.gates.v1.json')
  writeFileSync(gatesPath, `${JSON.stringify(evaluation, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${gatesPath}`)

  console.log(
    JSON.stringify(
      {
        exitNonZero: evaluation.exitNonZero,
        exitReasons: evaluation.exitReasons,
        capabilities: evaluation.capabilities.map((row) => ({
          capability: row.capability,
          decision: row.decision,
          policyDecision: row.policyDecision
        })),
        proceduralGates: evaluation.proceduralGates.map((row) => ({
          id: row.id,
          decision: row.decision,
          operatorRecordable: row.operatorRecordable
        })),
        packaged: evaluation.packaged,
        failClosed: evaluation.failClosed,
        evidenceDesignation: evaluation.evidenceDesignation,
        snapshotSource: snapshot ? args.e2eSnapshotPath : 'default-procedural-e2e-summaries'
      },
      null,
      2
    )
  )

  if (evaluation.exitNonZero) {
    console.error('Epic 44 gate evaluation FAILED:')
    for (const reason of evaluation.exitReasons) {
      console.error(`  - ${reason}`)
    }
    process.exit(1)
  }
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

  if (args.recordPackaged) {
    runRecordPackaged(args)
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

  let retrievalEvaluation: ReturnType<typeof evaluateArchiveRetrievalGates> | null = null

  if (args.evaluateGates || args.epic44 || args.evaluateEpic44Gates) {
    const policy = loadJson<ArchiveRetrievalCapabilityPolicy>(args.policyPath, 'policy')
    const thresholds = loadJson<ArchiveRetrievalThresholds>(args.thresholdsPath, 'thresholds')
    retrievalEvaluation = evaluateArchiveRetrievalGates({ report, policy, thresholds })
    const evalJsonPath = join(args.outDir, 'capability-gates.v1.json')
    writeFileSync(evalJsonPath, `${JSON.stringify(retrievalEvaluation, null, 2)}\n`, 'utf8')
    console.log(`Wrote ${evalJsonPath}`)

    if (args.evaluateGates && !args.epic44 && !args.evaluateEpic44Gates) {
      // Legacy path: run the same summary + exit-on-fail as before.
      if (retrievalEvaluation.exitNonZero) {
        console.error('Gate evaluation FAILED:')
        for (const reason of retrievalEvaluation.exitReasons) {
          console.error(`  - ${reason}`)
        }
        process.exit(1)
      }
    }
  }

  if (args.epic44 || args.evaluateEpic44Gates) {
    if (!retrievalEvaluation) {
      throw new Error('Internal: missing retrieval evaluation for Epic 44 composition')
    }
    runEpic44({
      args,
      retrievalReport: report,
      retrievalEvaluation
    })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
