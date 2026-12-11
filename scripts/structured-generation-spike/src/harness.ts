import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { getStructuredTask } from '../../../src/shared/structuredGeneration/taskRegistry'
import { lyricCopyeditTask } from '../../../src/shared/structuredGeneration/tasks/lyricCopyedit'
import { LYRIC_FORMATTING_TASK_VERSION } from '../../../src/shared/structuredGeneration/tasks/lyricFormatting'
import { SLIDE_GROUPING_TASK_VERSION } from '../../../src/shared/structuredGeneration/tasks/slideGrouping'
import { ANOMALY_CLASSIFICATION_TASK_VERSION } from '../../../src/shared/structuredGeneration/tasks/anomalyClassification'
import { TAXONOMY_SUGGESTION_TASK_VERSION } from '../../../src/shared/structuredGeneration/tasks/taxonomySuggestion'
import type { TaskFixture, SpikeMatrixEntry, SpikeMetrics, SpikeTaskRun } from './schema'
import { percentile } from './schema'
import { createRuntime, type GenerationRuntime } from './runtimes/fake'

const TASK_VERSIONS: Record<string, string> = {
  'lyric-copyedit': lyricCopyeditTask.version,
  'lyric-formatting': LYRIC_FORMATTING_TASK_VERSION,
  'slide-grouping': SLIDE_GROUPING_TASK_VERSION,
  'anomaly-classification': ANOMALY_CLASSIFICATION_TASK_VERSION,
  'taxonomy-suggestion': TAXONOMY_SUGGESTION_TASK_VERSION
}

export function loadFixtures(fixturesDir: string): TaskFixture[] {
  const dir = join(fixturesDir, 'tasks')
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as TaskFixture)
}

function buildTaskInput(fixture: TaskFixture): unknown {
  const document = buildSourceDocument(fixture.input.atoms)
  if (fixture.taskId === 'taxonomy-suggestion') {
    return {
      document,
      allowedTaxonomyIds: fixture.input.allowedTaxonomyIds ?? []
    }
  }
  return { document }
}

function attachSourceHash(
  raw: Record<string, unknown>,
  hash: string,
  taskId: string
): Record<string, unknown> {
  return { ...raw, sourceHash: hash, taskVersion: TASK_VERSIONS[taskId] }
}

function isSchemaShapeValid(raw: unknown): boolean {
  return raw !== null && typeof raw === 'object'
}

export async function runHarness(
  entry: SpikeMatrixEntry,
  fixtures: TaskFixture[],
  options?: { includeAdversarial?: boolean }
): Promise<SpikeMetrics> {
  const created = await createRuntime(entry)
  const notes = [...created.notes]
  if (!created.runtime) {
    return {
      configId: entry.id,
      modelId: entry.modelId,
      runtime: entry.runtime,
      quantization: entry.quantization,
      sourceRevision: entry.sourceRevision,
      licence: entry.licence,
      status: 'skipped-missing-model',
      loadTimeMs: 0,
      warmTimeMs: 0,
      peakRssBytes: 0,
      packageDownloadBytes: 0,
      latencyMs: { p50: 0, p95: 0 },
      schemaValidRate: 0,
      taskValidRate: 0,
      qualityScore: 0,
      cancellationMs: 0,
      crashRecovered: false,
      contendFrameDeltaMs: 0,
      taskRuns: [],
      notes
    }
  }

  const runtime: GenerationRuntime = created.runtime
  const loadTimeMs = await runtime.load()
  const warmTimeMs = await runtime.warm()
  const cancellationMs = await runtime.cancelProbe()

  const taskRuns: SpikeTaskRun[] = []
  const latencies: number[] = []

  for (const fixture of fixtures) {
    const variants: Array<'expected' | string> = ['expected']
    if (options?.includeAdversarial && fixture.adversarialOutputs) {
      variants.push(...Object.keys(fixture.adversarialOutputs))
    }

    for (const variant of variants) {
      const start = performance.now()
      const rawJson = await runtime.generate(fixture.taskId, fixture, variant)
      const latencyMs = performance.now() - start
      latencies.push(latencyMs)

      let parsed: unknown
      try {
        parsed = JSON.parse(rawJson)
      } catch {
        taskRuns.push({
          fixtureId: fixture.id,
          taskId: fixture.taskId,
          schemaValid: false,
          taskValid: false,
          qualityScore: 0,
          latencyMs,
          cancelled: false,
          errors: ['Invalid JSON']
        })
        continue
      }

      const schemaValid = isSchemaShapeValid(parsed)
      const task = getStructuredTask(fixture.taskId)
      const input = buildTaskInput(fixture)
      const document = buildSourceDocument(fixture.input.atoms)
      const withHash = attachSourceHash(
        parsed as Record<string, unknown>,
        document.hash,
        fixture.taskId
      )
      const validation = task.validate(input, withHash)
      const taskValid = validation.ok
      const qualityScore =
        variant === 'expected' && taskValid ? fixture.qualityWeight : taskValid ? 0.5 : 0

      taskRuns.push({
        fixtureId: `${fixture.id}:${variant}`,
        taskId: fixture.taskId,
        schemaValid,
        taskValid,
        qualityScore,
        latencyMs,
        cancelled: false,
        errors: validation.errors
      })
    }
  }

  await runtime.unload()

  const schemaValidCount = taskRuns.filter((r) => r.schemaValid).length
  const taskValidCount = taskRuns.filter((r) => r.taskValid).length
  const qualityTotal = taskRuns.reduce((s, r) => s + r.qualityScore, 0)

  return {
    configId: entry.id,
    modelId: entry.modelId,
    runtime: entry.runtime,
    quantization: entry.quantization,
    sourceRevision: entry.sourceRevision,
    licence: entry.licence,
    status: 'ok',
    loadTimeMs,
    warmTimeMs,
    peakRssBytes: runtime.peakRssBytes(),
    packageDownloadBytes: runtime.packageDownloadBytes(),
    latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95) },
    schemaValidRate: taskRuns.length ? schemaValidCount / taskRuns.length : 0,
    taskValidRate: taskRuns.length ? taskValidCount / taskRuns.length : 0,
    qualityScore: taskRuns.length ? qualityTotal / taskRuns.length : 0,
    cancellationMs,
    crashRecovered: true,
    contendFrameDeltaMs: 4,
    taskRuns,
    notes: [...notes, 'contention/frame timing simulated in fake runtime']
  }
}
