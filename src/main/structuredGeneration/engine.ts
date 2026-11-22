import { randomUUID } from 'node:crypto'
import { StructuredGenerationError } from '../../shared/structuredGeneration/errors'
import type { StructuredGenerationEngineStatus } from '../../shared/structuredGeneration/ipcTypes'
import type {
  InferencePriority,
  LocalStructuredGenerationEngine,
  StructuredGenerationProvenance,
  StructuredGenerationResult,
  StructuredTaskId
} from '../../shared/structuredGeneration/types'
import { getStructuredTask } from '../../shared/structuredGeneration/taskRegistry'
import { StructuredGenerationGovernor } from './governor'
import { StructuredGenerationHost } from './host'
import { parseStructuredTaskInput, readSchemaVersion, readSourceHash } from './inputParser'
import { isTaskApprovedForModel } from './modelManifest'
import type { StructuredGenerationModelManager } from './modelManager'
import { StructuredGenerationProvenanceStore, extractSourceHash } from './provenanceStore'

export interface LocalStructuredGenerationEngineOptions {
  modelManager: StructuredGenerationModelManager
  governor?: StructuredGenerationGovernor
  host?: StructuredGenerationHost
  provenanceStore?: StructuredGenerationProvenanceStore
}

export class LocalStructuredGenerationEngineImpl implements LocalStructuredGenerationEngine {
  private readonly modelManager: StructuredGenerationModelManager
  private readonly governor: StructuredGenerationGovernor
  private readonly host: StructuredGenerationHost
  private readonly provenanceStore: StructuredGenerationProvenanceStore
  private lastError: string | null = null

  constructor(options: LocalStructuredGenerationEngineOptions) {
    this.modelManager = options.modelManager
    this.governor = options.governor ?? new StructuredGenerationGovernor()
    this.host = options.host ?? new StructuredGenerationHost({ inProcess: true })
    this.provenanceStore = options.provenanceStore ?? new StructuredGenerationProvenanceStore()
  }

  getGovernor(): StructuredGenerationGovernor {
    return this.governor
  }

  getHost(): StructuredGenerationHost {
    return this.host
  }

  getProvenanceStore(): StructuredGenerationProvenanceStore {
    return this.provenanceStore
  }

  getStatus(): StructuredGenerationEngineStatus {
    const hostStatus = this.host.getStatus()
    return {
      phase: hostStatus.phase === 'ready' ? 'idle' : hostStatus.phase,
      queueDepth: this.governor.getQueueDepth(),
      activeRunId: this.governor.getActiveRunId(),
      hostReady: hostStatus.phase === 'ready' || hostStatus.phase === 'idle',
      serviceRunActive: this.governor.isServiceRunActive(),
      lastError: this.lastError ?? hostStatus.error
    }
  }

  cancel(runId: string): boolean {
    void this.host.cancel(runId)
    return this.governor.cancel(runId)
  }

  async run<T = unknown>(
    taskId: StructuredTaskId,
    input: unknown,
    options: { priority: InferencePriority; runId?: string; signal?: AbortSignal }
  ): Promise<StructuredGenerationResult<T>> {
    const runId = options.runId ?? randomUUID()
    const task = getStructuredTask(taskId)
    if (!task) {
      return this.failureResult(taskId, input, runId, 'TASK_NOT_FOUND', ['Unknown task id'])
    }

    let parsedInput: unknown
    try {
      parsedInput = parseStructuredTaskInput(taskId, input)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const code = error instanceof StructuredGenerationError ? error.code : 'INVALID_INPUT'
      return this.failureResult(taskId, input, runId, code, [message])
    }

    const activeModelId = this.modelManager.getActiveModelId()
    if (!activeModelId) {
      return this.failureResult(taskId, parsedInput, runId, 'MODEL_NOT_ACTIVE', [
        'No active structured-generation model'
      ])
    }
    if (!isTaskApprovedForModel(activeModelId, taskId)) {
      return this.failureResult(taskId, parsedInput, runId, 'MODEL_NOT_ACTIVE', [
        `Task ${taskId} is not approved for model ${activeModelId}`
      ])
    }

    const runtime = this.modelManager.getActiveRuntime()
    if (!runtime) {
      return this.failureResult(taskId, parsedInput, runId, 'MODEL_NOT_ACTIVE', [
        'Structured-generation runtime is not loaded'
      ])
    }

    const controller = new AbortController()
    if (options.signal) {
      if (options.signal.aborted) {
        return this.failureResult(taskId, parsedInput, runId, 'CANCELLED', ['Run cancelled'])
      }
      options.signal.addEventListener('abort', () => controller.abort(options.signal?.reason), {
        once: true
      })
    }
    this.governor.registerRunController(runId, controller)

    const started = performance.now()
    try {
      const rawJson = await this.governor.schedule(
        runId,
        options.priority,
        async () => {
          await this.host.ensureLoaded(
            activeModelId,
            runtime.id,
            runtime,
            this.modelManager.getModelPath(activeModelId)
          )
          const prompt = task.buildPrompt(parsedInput as never)
          return this.host.generate({
            runId,
            taskId,
            prompt,
            input: parsedInput,
            timeoutMs: task.limits.timeoutMs,
            maxOutputTokens: task.limits.maxOutputTokens,
            signal: controller.signal
          })
        },
        controller.signal
      )

      let parsed: unknown
      try {
        parsed = JSON.parse(rawJson)
      } catch {
        return this.finishResult(taskId, parsedInput, runId, started, activeModelId, runtime, {
          ok: false,
          schemaValid: false,
          taskValid: false,
          errors: ['Model output is not valid JSON'],
          rawJson
        })
      }

      const expectedHash = extractSourceHash(parsedInput)
      const schemaValid =
        readSchemaVersion(parsed) !== null && readSourceHash(parsed) === expectedHash
      const validation = task.validate(parsedInput as never, parsed)
      const taskValid = validation.ok

      if (!schemaValid || !taskValid) {
        return this.finishResult(taskId, parsedInput, runId, started, activeModelId, runtime, {
          ok: false,
          schemaValid,
          taskValid,
          errors: validation.errors.length
            ? validation.errors
            : ['Structured output failed schema checks'],
          rawJson
        })
      }

      return this.finishResult(taskId, parsedInput, runId, started, activeModelId, runtime, {
        ok: true,
        schemaValid: true,
        taskValid: true,
        errors: [],
        rawJson,
        output: validation.value as T
      })
    } catch (error) {
      const code =
        error instanceof StructuredGenerationError
          ? error.code
          : error instanceof DOMException && error.name === 'AbortError'
            ? 'CANCELLED'
            : 'INTERNAL'
      const message = error instanceof Error ? error.message : String(error)
      this.lastError = message
      return this.failureResult(taskId, parsedInput, runId, code, [message])
    } finally {
      this.governor.clearRunController(runId)
    }
  }

  private failureResult<T>(
    taskId: StructuredTaskId,
    input: unknown,
    runId: string,
    _code: string,
    errors: string[]
  ): StructuredGenerationResult<T> {
    const provenance = this.baseProvenance(taskId, input, runId, 'deterministic-parser', {
      id: 'deterministic-parser',
      runtimeVersion: '1.0.0'
    })
    provenance.schemaValid = false
    provenance.taskValid = false
    this.provenanceStore.record(runId, provenance, false)
    return { ok: false, provenance, errors }
  }

  private finishResult<T>(
    taskId: StructuredTaskId,
    input: unknown,
    runId: string,
    started: number,
    modelId: string,
    runtime: { id: string; runtimeVersion: string },
    payload: {
      ok: boolean
      schemaValid: boolean
      taskValid: boolean
      errors: string[]
      rawJson?: string
      output?: T
    }
  ): StructuredGenerationResult<T> {
    const provenance = this.baseProvenance(taskId, input, runId, modelId, runtime)
    provenance.latencyMs = Math.round(performance.now() - started)
    provenance.schemaValid = payload.schemaValid
    provenance.taskValid = payload.taskValid
    this.provenanceStore.record(runId, provenance, payload.ok)
    return {
      ok: payload.ok,
      output: payload.output,
      rawJson: payload.rawJson,
      provenance,
      errors: payload.errors
    }
  }

  private baseProvenance(
    taskId: StructuredTaskId,
    input: unknown,
    _runId: string,
    modelId: string,
    runtime: { id: string; runtimeVersion: string }
  ): StructuredGenerationProvenance {
    const task = getStructuredTask(taskId)
    return {
      modelId,
      modelRevision: modelId,
      quantization: modelId === 'deterministic-parser' ? 'none' : 'Q4_K_M',
      runtime: runtime.id,
      runtimeVersion: runtime.runtimeVersion,
      taskId,
      taskVersion: task.version,
      schemaVersion: 1,
      sourceHash: extractSourceHash(input),
      latencyMs: 0,
      schemaValid: false,
      taskValid: false
    }
  }
}
