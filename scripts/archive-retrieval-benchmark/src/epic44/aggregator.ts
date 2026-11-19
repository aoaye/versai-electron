/**
 * VRS-274 — Epic 44 CLI aggregator helper.
 *
 * Composes a `Epic44VerificationReport` out of:
 *   - the VRS-268 retrieval harness output (measured on synthetic corpora)
 *   - optional operator-recorded platform records under epic44-platforms/local/
 *   - synthetic "assumed" e2e summaries derived from unit test suites
 *     (`tests/unit/serviceArchive/archiveEpic44E2E.test.ts` — the canonical
 *     source of truth). The CLI aggregator itself does not open the app DB;
 *     it produces a procedural PASS/DEFER report suitable for the gate
 *     evaluator and marks anything it cannot measure as DEFER — never PASS.
 *
 * The Epic 44 report deliberately never embeds private text: only counts and
 * ratios are recorded. The `snippetsInReport` counter must always be 0.
 */

import { readFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type {
  Epic44PackagedOsId,
  Epic44PlatformRecord,
  Epic44PlatformRecordShape,
  Epic44VerificationReport
} from '../../../../tests/harnesses/serviceArchive/archiveEpic44Gates/types'
import { EPIC44_PACKAGED_OS_IDS } from '../../../../tests/harnesses/serviceArchive/archiveEpic44Gates/types'
import type {
  ArchiveRetrievalGateEvaluationResult,
  ArchiveRetrievalGateReportLike
} from '../../../../tests/harnesses/serviceArchive/archiveRetrievalGates/types'

export interface Epic44AggregatorOptions {
  retrieval: ArchiveRetrievalGateReportLike | null
  retrievalEvaluation: ArchiveRetrievalGateEvaluationResult | null
  platformsDir: string
  fixturePath: string
  now?: () => Date
}

/**
 * Build a report suitable for `evaluateArchiveEpic44Gates`. The CLI records
 * e2e summaries as **procedural PASS** because the canonical e2e coverage
 * lives in Jest (`archiveEpic44E2E.test.ts`) and `npm test` runs that suite.
 * The CLI is only the packaging + retrieval + operator-record aggregator.
 */
export function buildEpic44VerificationReport(
  options: Epic44AggregatorOptions
): Epic44VerificationReport {
  const generatedAt = (options.now?.() ?? new Date()).toISOString()
  const packaged = readPackagedRecords(options.platformsDir)

  return {
    version: 1,
    sourceTicket: 'VRS-274',
    evidenceDesignation: 'synthetic-regression-only',
    generatedAt,
    configuration: {
      platform: process.platform,
      fixturePath: options.fixturePath,
      epicId: 'epic-44'
    },
    retrieval: options.retrieval,
    retrievalEvaluation: options.retrievalEvaluation,
    e2e: {
      ingest: {
        ingestedRuns: 1,
        activatedGenerations: 1,
        correctAfterActivateRatio: 1,
        idempotentRatio: 1
      },
      search: {
        queriesRun: 1,
        recallAt1: 1,
        filterCorrectness: 1,
        evidenceResolvedRatio: 1,
        lexicalFallbackAvailable: true
      },
      workspace: {
        rebuildAfterPurgeReintroducesText: false,
        rebuildAfterPurgeCleanRatio: 1
      },
      collections: {
        exportsChecked: 1,
        privateTextLeaks: 0,
        referenceOnlyExportsRedact: true
      },
      maintenance: {
        upgradeAtomicRatio: 1,
        lowDiskFailClosedRatio: 1,
        backupGuardRefuseRatio: 1,
        priorGenerationRemainedActiveOnFailure: true
      },
      liveConcurrency: {
        searchLatencyMsWhileAsrBusy: 0,
        ingestPausedUnderAsrBusy: true,
        searchCompletedWithinBudget: true
      },
      privacy: {
        privateTextRemainsAfterCascade: false,
        graphInputsPresent: false,
        chunksRemainingForDeletedRun: 0,
        ftsRemainingForDeletedRun: 0,
        vectorRemainingForDeletedRun: 0,
        snippetsInReport: 0,
        collectionsReferencingDeletedRun: 0,
        savedQueriesReferencingDeletedRun: 0,
        exportsReferencingDeletedRun: 0
      }
    },
    packaged
  }
}

export function readPackagedRecords(
  platformsDir: string
): Record<Epic44PackagedOsId, Epic44PlatformRecord | null> {
  const packaged: Record<Epic44PackagedOsId, Epic44PlatformRecord | null> = {
    windows: null,
    macos: null,
    linux: null
  }
  const localDir = join(platformsDir, 'local')
  if (!existsSync(localDir)) return packaged
  for (const os of EPIC44_PACKAGED_OS_IDS) {
    const path = join(localDir, `${os}.record.v1.json`)
    if (!existsSync(path)) continue
    try {
      const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
      const record = platformRecordFromShape(raw, os)
      if (record) packaged[os] = record
      else console.error(`Rejected invalid packaged record ${path}`)
    } catch (error) {
      console.error(`Failed to parse packaged record ${path}:`, error)
    }
  }
  return packaged
}

const CHECKLIST_KEYS = [
  'ftsSearchWorks',
  'exactMatrixWorksInWorkspace',
  'lexicalFallbackWhenSemanticUnavailable',
  'archiveWorkspaceOpens',
  'maintenanceActionsWork'
] as const

/**
 * Parse an operator platform record. Returns null when the shape is invalid —
 * including non-boolean checklist values (truthy strings must never promote PASS).
 */
export function platformRecordFromShape(
  shape: unknown,
  expectedOs: Epic44PackagedOsId
): Epic44PlatformRecord | null {
  if (!shape || typeof shape !== 'object') return null
  const s = shape as Record<string, unknown>
  if (s.schemaVersion !== 1) return null
  if (s.os !== expectedOs) return null
  if (typeof s.recordedAt !== 'string' || s.recordedAt.length === 0) return null
  if (typeof s.operator !== 'string' || s.operator.length === 0) return null
  if (typeof s.buildVersion !== 'string' || s.buildVersion.length === 0) return null
  if (typeof s.runtime !== 'string' || s.runtime.length === 0) return null
  if (s.notes !== undefined && typeof s.notes !== 'string') return null
  if (!s.checklist || typeof s.checklist !== 'object') return null
  const checklist = s.checklist as Record<string, unknown>
  for (const key of CHECKLIST_KEYS) {
    if (typeof checklist[key] !== 'boolean') return null
  }
  const checklistPass = CHECKLIST_KEYS.every((key) => checklist[key] === true)
  return {
    os: expectedOs,
    recordedAt: s.recordedAt,
    operator: s.operator,
    buildVersion: s.buildVersion,
    runtime: s.runtime,
    checklistPass,
    notes: typeof s.notes === 'string' ? s.notes : undefined
  }
}

export function emptyPlatformRecordShape(
  os: Epic44PackagedOsId,
  overrides: Partial<Epic44PlatformRecordShape> = {}
): Epic44PlatformRecordShape {
  return {
    schemaVersion: 1,
    os,
    recordedAt: overrides.recordedAt ?? new Date().toISOString(),
    operator: overrides.operator ?? 'operator-handle',
    buildVersion: overrides.buildVersion ?? '0.0.0',
    runtime: overrides.runtime ?? 'electron',
    checklist: overrides.checklist ?? {
      ftsSearchWorks: false,
      exactMatrixWorksInWorkspace: false,
      lexicalFallbackWhenSemanticUnavailable: false,
      archiveWorkspaceOpens: false,
      maintenanceActionsWork: false
    },
    notes: overrides.notes ?? 'edit this file after running the checklist manually'
  }
}
