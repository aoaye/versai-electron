import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSourceDocument } from '../../../../src/shared/structuredGeneration/sourceSpans'
import type { StructuredTaskId } from '../../../../src/shared/structuredGeneration/types'
import { STRUCTURED_TASK_IDS } from '../../../../src/shared/structuredGeneration/taskRegistry'
import { lyricProposalConservesSource } from './contentConservation'

export type CapabilityVerdict = 'PASS' | 'BLOCKED' | 'DEFER'

export interface ThresholdsManifest {
  schemaVersion: number
  tasks: Record<
    string,
    {
      minSchemaValidRate: number
      minTaskValidRate: number
      minQualityScore: number
      maxP95LatencyMs: number
      maxPeakRssBytes: number
    }
  >
  contention: {
    maxFrameDeltaMsWithAsr: number
    maxCancelLatencyMs: number
  }
}

export interface DecisionManifest {
  minimumTier: { modelId: string; approvedTasks: StructuredTaskId[] }
  balancedTier: { modelId: string; approvedTasks: StructuredTaskId[] }
  rejected: Array<{ modelId: string; reason: string }>
  deterministicFallback: { enabled: boolean; tasks: StructuredTaskId[] }
}

export interface SpikeTaskRunLike {
  fixtureId: string
  taskId: StructuredTaskId
  schemaValid: boolean
  taskValid: boolean
  qualityScore: number
  latencyMs: number
  errors: string[]
}

export interface SpikeMetricsLike {
  configId: string
  modelId: string
  runtime: string
  status: 'ok' | 'skipped-missing-model' | 'fail-gate'
  latencyMs: { p50: number; p95: number }
  schemaValidRate: number
  taskValidRate: number
  qualityScore: number
  peakRssBytes: number
  packageDownloadBytes: number
  cancellationMs: number
  crashRecovered: boolean
  contendFrameDeltaMs: number
  taskRuns: SpikeTaskRunLike[]
}

export interface TaskFixtureLike {
  id: string
  taskId: StructuredTaskId
  input: { atoms: Array<{ id: string; text: string }> }
  expectedOutput: Record<string, unknown>
}

export interface CapabilityGateRow {
  configId: string
  modelId: string
  runtime: string
  taskId: StructuredTaskId
  verdict: CapabilityVerdict
  evidence: string[]
}

export interface VerificationReport {
  generatedAt: string
  rows: CapabilityGateRow[]
  conservationFailures: string[]
  overallPass: boolean
}

export function loadThresholdsManifest(manifestPath: string): ThresholdsManifest {
  return JSON.parse(readFileSync(manifestPath, 'utf8')) as ThresholdsManifest
}

export function loadDecisionManifest(manifestPath: string): DecisionManifest {
  return JSON.parse(readFileSync(manifestPath, 'utf8')) as DecisionManifest
}

function isModelApprovedForTask(
  manifest: DecisionManifest,
  modelId: string,
  taskId: StructuredTaskId
): boolean {
  if (manifest.rejected.some((entry) => entry.modelId === modelId)) return false
  if (modelId === 'deterministic-parser') {
    return manifest.deterministicFallback.tasks.includes(taskId)
  }
  const tiers = [manifest.minimumTier, manifest.balancedTier]
  return tiers.some((tier) => tier.modelId === modelId && tier.approvedTasks.includes(taskId))
}

function matchesFixtureRun(run: SpikeTaskRunLike, fixtureId: string): boolean {
  return run.fixtureId === fixtureId || run.fixtureId.startsWith(`${fixtureId}:`)
}

function conservationFailuresForFixture(
  fixture: TaskFixtureLike,
  taskRuns: SpikeTaskRunLike[]
): string[] {
  if (fixture.taskId !== 'lyric-formatting') return []
  const expectedRun = taskRuns.find(
    (run) => matchesFixtureRun(run, fixture.id) && run.taskValid && run.schemaValid
  )
  if (!expectedRun) return []

  const source = buildSourceDocument(fixture.input.atoms)
  const proposal =
    fixture.expectedOutput as unknown as import('../tasks/lyricFormatting').LyricFormattingProposal
  if (!lyricProposalConservesSource(source, proposal)) {
    return [`${fixture.id}: lyric proposal failed conservation check`]
  }
  return []
}

export function evaluateCapabilityGates(input: {
  metrics: SpikeMetricsLike[]
  fixtures: TaskFixtureLike[]
  thresholds: ThresholdsManifest
  decision: DecisionManifest
}): VerificationReport {
  const rows: CapabilityGateRow[] = []
  const conservationFailures: string[] = []

  for (const metric of input.metrics) {
    for (const taskId of STRUCTURED_TASK_IDS) {
      const evidence: string[] = []
      let verdict: CapabilityVerdict = 'PASS'

      if (metric.status === 'skipped-missing-model') {
        verdict = 'DEFER'
        evidence.push('Model/runtime artifact not installed on this host')
      } else if (metric.runtime === 'transformers-js-onnx' || metric.runtime === 'llama-cpp-gguf') {
        verdict = 'DEFER'
        evidence.push('Real SLM runtime requires manual measurement on target hardware')
      } else if (input.decision.rejected.some((entry) => entry.modelId === metric.modelId)) {
        verdict = 'DEFER'
        evidence.push(`Model ${metric.modelId} is comparator-only / not production-approved`)
      } else if (!isModelApprovedForTask(input.decision, metric.modelId, taskId)) {
        verdict = 'DEFER'
        evidence.push(`Model ${metric.modelId} is not approved for ${taskId} in decision manifest`)
      } else {
        const taskRuns = metric.taskRuns.filter((run) => run.taskId === taskId)
        const thresholds = input.thresholds.tasks[taskId]
        if (!thresholds) {
          verdict = 'BLOCKED'
          evidence.push(`Missing thresholds for ${taskId}`)
        } else {
          const schemaValidRate = taskRuns.length
            ? taskRuns.filter((run) => run.schemaValid).length / taskRuns.length
            : 0
          const taskValidRate = taskRuns.length
            ? taskRuns.filter((run) => run.taskValid).length / taskRuns.length
            : 0
          const qualityScore = taskRuns.length
            ? taskRuns.reduce((sum, run) => sum + run.qualityScore, 0) / taskRuns.length
            : 0

          if (schemaValidRate < thresholds.minSchemaValidRate) {
            verdict = 'BLOCKED'
            evidence.push(
              `schemaValidRate ${schemaValidRate.toFixed(2)} < ${thresholds.minSchemaValidRate}`
            )
          }
          if (taskValidRate < thresholds.minTaskValidRate) {
            verdict = 'BLOCKED'
            evidence.push(
              `taskValidRate ${taskValidRate.toFixed(2)} < ${thresholds.minTaskValidRate}`
            )
          }
          if (qualityScore < thresholds.minQualityScore) {
            verdict = 'BLOCKED'
            evidence.push(`qualityScore ${qualityScore.toFixed(2)} < ${thresholds.minQualityScore}`)
          }
          if (metric.latencyMs.p95 > thresholds.maxP95LatencyMs) {
            verdict = 'BLOCKED'
            evidence.push(
              `p95 ${metric.latencyMs.p95.toFixed(0)}ms > ${thresholds.maxP95LatencyMs}ms`
            )
          }
          if (metric.peakRssBytes > thresholds.maxPeakRssBytes) {
            verdict = 'BLOCKED'
            evidence.push(`peak RSS ${metric.peakRssBytes} > ${thresholds.maxPeakRssBytes}`)
          }
          if (metric.cancellationMs > input.thresholds.contention.maxCancelLatencyMs) {
            verdict = 'BLOCKED'
            evidence.push(
              `cancellation ${metric.cancellationMs}ms > ${input.thresholds.contention.maxCancelLatencyMs}ms`
            )
          }
          if (metric.contendFrameDeltaMs > input.thresholds.contention.maxFrameDeltaMsWithAsr) {
            verdict = 'BLOCKED'
            evidence.push(
              `contention frame delta ${metric.contendFrameDeltaMs}ms > ${input.thresholds.contention.maxFrameDeltaMsWithAsr}ms`
            )
          }
          if (!metric.crashRecovered) {
            verdict = 'BLOCKED'
            evidence.push('Runtime did not report crash recovery')
          }

          for (const fixture of input.fixtures.filter((entry) => entry.taskId === taskId)) {
            const failures = conservationFailuresForFixture(fixture, taskRuns)
            if (failures.length > 0) {
              conservationFailures.push(...failures)
              verdict = 'BLOCKED'
              evidence.push(...failures)
            }
          }
        }
      }

      rows.push({
        configId: metric.configId,
        modelId: metric.modelId,
        runtime: metric.runtime,
        taskId,
        verdict,
        evidence
      })
    }
  }

  const overallPass =
    input.metrics.length > 0 &&
    conservationFailures.length === 0 &&
    rows.every((row) => row.verdict === 'PASS' || row.verdict === 'DEFER')

  return {
    generatedAt: new Date().toISOString(),
    rows,
    conservationFailures,
    overallPass
  }
}

export function defaultManifestPaths(repoRoot: string): {
  thresholds: string
  decision: string
} {
  return {
    thresholds: join(repoRoot, 'src/shared/structuredGeneration/manifests/thresholds.v1.json'),
    decision: join(repoRoot, 'src/shared/structuredGeneration/manifests/decision-manifest.v1.json')
  }
}
