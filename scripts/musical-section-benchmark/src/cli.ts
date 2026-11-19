#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateMusicalSectionProviderGates } from '../../../tests/harnesses/lyricTracking/evidence/evaluateMusicalSectionProviderGates.ts'

const here = dirname(fileURLToPath(import.meta.url))
const gatesPath = join(here, '../provider-gates.v1.json')

function usage(): never {
  console.error('Usage: benchmark:musical-section [--validate-only]')
  process.exit(1)
}

function parseArgs(argv: string[]): { validateOnly: boolean } {
  let validateOnly = false
  for (const arg of argv) {
    if (arg === '--validate-only') validateOnly = true
    else usage()
  }
  return { validateOnly }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
    sourceTicket: string
    evidenceDesignation: string
    selectAllowed: boolean
    approvedProviders: unknown[]
    retainedPath: string
    thresholdAuthority: string
    minimums: { heldOut: { minCaseCount: number }; development: { minCaseCount: number } }
    packagedProfiles: unknown[]
    candidates: { installedInApp: unknown[] }
  }

  if (gates.sourceTicket !== 'VRS-319') {
    console.error('sourceTicket must remain VRS-319')
    process.exit(1)
  }
  if (gates.evidenceDesignation !== 'corpus-unavailable-reject') {
    console.error('evidenceDesignation must remain corpus-unavailable-reject under this freeze')
    process.exit(1)
  }
  if (gates.selectAllowed) {
    console.error('selectAllowed must remain false until held-out/packaged gates pass')
    process.exit(1)
  }
  if (!Array.isArray(gates.approvedProviders) || gates.approvedProviders.length !== 0) {
    console.error('approvedProviders must remain empty under corpus-unavailable-reject')
    process.exit(1)
  }
  if (gates.retainedPath !== 'vad_only') {
    console.error('retainedPath must remain vad_only')
    process.exit(1)
  }
  if (gates.thresholdAuthority !== 'vrs-319') {
    console.error('thresholdAuthority must remain vrs-319')
    process.exit(1)
  }
  if (gates.minimums.heldOut.minCaseCount !== 0) {
    console.error('held-out minimum must stay 0 until consented corpus lands')
    process.exit(1)
  }
  if (!Array.isArray(gates.packagedProfiles) || gates.packagedProfiles.length !== 0) {
    console.error('packagedProfiles must remain empty until packaged evidence exists')
    process.exit(1)
  }
  if (
    !Array.isArray(gates.candidates.installedInApp) ||
    gates.candidates.installedInApp.length !== 0
  ) {
    console.error('candidates.installedInApp must remain empty under this freeze')
    process.exit(1)
  }

  const evaluation = evaluateMusicalSectionProviderGates({
    developmentCaseCount: 0,
    heldOutCaseCount: 0,
    packagedProfileCount: 0,
    approvedProviders: [],
    selectAllowedByGates: gates.selectAllowed
  })

  if (evaluation.decision !== 'reject') {
    console.error('evaluation must REJECT while corpus/packaged coverage is empty')
    process.exit(1)
  }
  if (evaluation.approvedProviders.length > 0) {
    console.error('evaluation must not approve providers')
    process.exit(1)
  }

  console.log(
    `Validated musical-section gates. decision=${evaluation.decision} corpusMinimumsMet=${evaluation.metrics.corpusMinimumsMet}`
  )
  if (!args.validateOnly) {
    // Full audio/candidate runs remain deferred until VRS-318 packaged corpus exists.
  }
}

main()
