#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateLyricFieldCalibration } from '../../../src/shared/lyricTracking/automation/evaluateFieldCalibration.ts'
import { evaluateLyricAutoSelectGates } from '../../../src/shared/lyricTracking/automation/evaluateLyricAutoSelectGates.ts'
import { LYRIC_WORSHIP_CONDITIONS } from '../../../src/shared/lyricTracking/replay/worshipConditions.ts'
import {
  LyricFieldManifestValidationError,
  validateLyricFieldCorpusManifest
} from './validateManifest.ts'

const here = dirname(fileURLToPath(import.meta.url))
const gatesPath = join(here, '../field-gates.v1.json')
const autoSelectGatesPath = join(here, '../auto-select-gates.v1.json')
const policyPath = join(here, '../capability-policy.v1.json')

function usage(): never {
  console.error('Usage: benchmark:lyric-field [--validate-only] [--manifest <path>]')
  process.exit(1)
}

function parseArgs(argv: string[]): { validateOnly: boolean; manifestPath: string | null } {
  let validateOnly = false
  let manifestPath: string | null = null
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--validate-only') validateOnly = true
    else if (arg === '--manifest') manifestPath = argv[++i] ?? usage()
    else usage()
  }
  return { validateOnly, manifestPath }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
    automation: {
      allowAutoSelect: boolean
      allowAutoDisplayLyrics: boolean
      capabilityPassAllowed: boolean
    }
    thresholdAuthority: string
    capabilityPolicy: string
    worshipConditions: string[]
    minimums: { heldOut: { minCaseCount: number }; development: { minCaseCount: number } }
    packagedProfiles: unknown[]
  }
  const policy = JSON.parse(readFileSync(policyPath, 'utf8')) as {
    evidenceDesignation: string
    capabilities: Record<string, { status: string }>
    vrs320: {
      approvedCapabilities: string[]
      canaryAllowed?: boolean
      shadowSubscriberAllowed?: boolean
      status?: string
    }
    vrs321: { approvedCapabilities: string[] }
  }
  const autoSelectGates = JSON.parse(readFileSync(autoSelectGatesPath, 'utf8')) as {
    sourceTicket: string
    evidenceDesignation: string
    canaryAllowed: boolean
    shadowSubscriberAllowed: boolean
    previewMutationAllowed: boolean
    approvedCapabilities: unknown[]
    minimums: { shadow: { minServices: number; minTransitions: number } }
    packagedProfiles: unknown[]
  }

  if (
    gates.automation.allowAutoSelect ||
    gates.automation.allowAutoDisplayLyrics ||
    gates.automation.capabilityPassAllowed
  ) {
    console.error('field-gates.v1.json must keep automation disabled')
    process.exit(1)
  }
  if (gates.thresholdAuthority !== 'vrs-318') {
    console.error('thresholdAuthority must remain vrs-318')
    process.exit(1)
  }
  if (gates.capabilityPolicy !== 'capability-policy.v1.json') {
    console.error('capabilityPolicy pointer missing')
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
  for (const condition of LYRIC_WORSHIP_CONDITIONS) {
    if (!gates.worshipConditions.includes(condition)) {
      console.error(`missing worship condition ${condition}`)
      process.exit(1)
    }
  }
  if (
    policy.evidenceDesignation === 'synthetic-regression-only' &&
    (policy.capabilities.auto_select_slides?.status === 'pass' ||
      policy.capabilities.auto_display_lyrics?.status === 'pass' ||
      policy.vrs320.approvedCapabilities.length > 0 ||
      policy.vrs321.approvedCapabilities.length > 0)
  ) {
    console.error('synthetic capability policy cannot approve automation')
    process.exit(1)
  }
  if (autoSelectGates.sourceTicket !== 'VRS-320') {
    console.error('auto-select-gates sourceTicket must remain VRS-320')
    process.exit(1)
  }
  if (autoSelectGates.evidenceDesignation !== 'shadow-corpus-unavailable') {
    console.error('auto-select-gates evidenceDesignation must remain shadow-corpus-unavailable')
    process.exit(1)
  }
  if (
    autoSelectGates.canaryAllowed ||
    autoSelectGates.shadowSubscriberAllowed ||
    autoSelectGates.previewMutationAllowed
  ) {
    console.error('auto-select-gates must keep canary/shadow/preview mutation disabled')
    process.exit(1)
  }
  if (
    !Array.isArray(autoSelectGates.approvedCapabilities) ||
    autoSelectGates.approvedCapabilities.length !== 0
  ) {
    console.error('auto-select-gates approvedCapabilities must remain empty')
    process.exit(1)
  }
  if (autoSelectGates.minimums.shadow.minServices !== 0) {
    console.error('auto-select shadow minServices must stay 0 until shadow corpus lands')
    process.exit(1)
  }
  if (
    !Array.isArray(autoSelectGates.packagedProfiles) ||
    autoSelectGates.packagedProfiles.length !== 0
  ) {
    console.error('auto-select packagedProfiles must remain empty')
    process.exit(1)
  }
  if (
    policy.vrs320.canaryAllowed === true ||
    policy.vrs320.shadowSubscriberAllowed === true ||
    policy.vrs320.status === 'pass' ||
    policy.vrs320.approvedCapabilities.length > 0
  ) {
    console.error('capability-policy vrs320 block must remain fail-closed')
    process.exit(1)
  }

  let worshipCovered: string[] = []
  let heldOutCount = 0
  if (args.manifestPath) {
    const manifest = JSON.parse(readFileSync(args.manifestPath, 'utf8'))
    const validated = validateLyricFieldCorpusManifest(manifest)
    worshipCovered = validated.worshipConditions
    const items = (manifest as { items: Array<{ split: string }> }).items
    heldOutCount = items.filter((item) => item.split === 'held-out').length
    console.log(`Validated manifest items=${validated.itemCount}`)
  }

  const evaluation = evaluateLyricFieldCalibration({
    syntheticCaseCount: 0,
    worshipConditionsCovered: worshipCovered as never,
    heldOutCaseCount: heldOutCount
  })
  if (
    evaluation.decisions.some(
      (row) => row.capability !== 'suggestions_only' && row.status === 'pass'
    )
  ) {
    console.error('evaluation must not approve automation PASS')
    process.exit(1)
  }

  const autoSelectEvaluation = evaluateLyricAutoSelectGates({
    shadowServiceCount: 0,
    shadowTransitionCount: 0,
    heldOutServiceCount: 0,
    packagedProfileCount: 0,
    canaryAllowedByGates: autoSelectGates.canaryAllowed
  })
  if (autoSelectEvaluation.status === 'pass' || autoSelectEvaluation.canaryEnabled) {
    console.error('auto-select evaluation must remain blocked without canary')
    process.exit(1)
  }

  if (args.validateOnly || !args.manifestPath) {
    console.log(
      `Validated lyric-field gates/policy. fieldMinimumsMet=${evaluation.metrics.fieldMinimumsMet} autoSelect=${autoSelectEvaluation.status}`
    )
    return
  }
}

try {
  main()
} catch (error) {
  if (error instanceof LyricFieldManifestValidationError) {
    console.error(error.message)
    process.exit(1)
  }
  throw error
}
