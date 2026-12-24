import {
  resolveUtilityModulePath,
  unwrapUtilityMessage,
  type ForkFn as SharedForkFn,
  type UtilityChild as SharedUtilityChild
} from '../ml/utilityProcessHost'
import { StructuredGenerationError } from '../../shared/structuredGeneration/errors'
import type { StructuredTaskId } from '../../shared/structuredGeneration/types'
import type { StructuredPrompt } from '../../shared/structuredGeneration/types'
import { withMlLock } from '../transcription/mlSerialize'
import type { StructuredGenerationRuntimeAdapter } from './runtime/types'
import type {
  HostToUtility,
  StructuredGenerationHostStatus,
  UtilityToHost
} from './utilityProtocol'

export type StructuredGenerationUtilityChild = SharedUtilityChild<HostToUtility>

export type StructuredGenerationForkFn = SharedForkFn<HostToUtility>

export interface StructuredGenerationHostOptions {
  inProcess?: boolean
  fork?: StructuredGenerationForkFn
  utilityModulePath?: string
  createRuntime?: () => StructuredGenerationRuntimeAdapter
}

interface PendingRun {
  resolve: (rawJson: string) => void
  reject: (error: Error) => void
  timer?: ReturnType<typeof setTimeout>
  onAbort?: () => void
}

export class StructuredGenerationHost {
  private phase: StructuredGenerationHostStatus['phase'] = 'idle'
  private error: string | null = null
  private child: StructuredGenerationUtilityChild | null = null
  private runtime: StructuredGenerationRuntimeAdapter | null = null
  private readonly options: StructuredGenerationHostOptions
  private readonly pending = new Map<string, PendingRun>()
  private mlLockDepth = 0
  private mlLockRelease: (() => void) | null = null
  private cancelLoad?: () => void
  private loadedModelId: string | null = null

  constructor(options: StructuredGenerationHostOptions = {}) {
    this.options = options
  }

  getStatus(): StructuredGenerationHostStatus {
    return { phase: this.phase, error: this.error }
  }

  async ensureLoaded(
    modelId: string,
    runtimeId: string,
    runtime: StructuredGenerationRuntimeAdapter,
    modelPath?: string
  ): Promise<void> {
    if (this.loadedModelId === modelId && this.phase === 'ready') return
    await this.unload()
    this.phase = 'loading'
    this.error = null
    const useInProcess =
      this.options.inProcess === true || !this.options.fork || runtimeId === 'deterministic-parser'
    if (useInProcess) {
      this.runtime = this.options.createRuntime?.() ?? runtime
      const activeRuntime = this.runtime
      await withMlLock(
        async () => {
          await activeRuntime.load()
          await activeRuntime.warm()
        },
        { class: 'structured-gen' }
      )
      this.loadedModelId = modelId
      this.phase = 'ready'
      return
    }
    await this.startUtility(modelId, runtimeId, modelPath)
  }

  async generate(options: {
    runId: string
    taskId: StructuredTaskId
    prompt: StructuredPrompt
    input: unknown
    timeoutMs: number
    maxOutputTokens?: number
    signal?: AbortSignal
  }): Promise<string> {
    if (this.phase !== 'ready') {
      throw new StructuredGenerationError('HOST_CRASHED', 'Structured-generation host is not ready')
    }
    if (this.runtime) {
      const runtime = this.runtime
      return withMlLock(() => runtime.generate(options), {
        class: 'structured-gen',
        signal: options.signal
      })
    }
    return this.generateViaUtility(options)
  }

  async cancel(runId: string): Promise<void> {
    const pending = this.pending.get(runId)
    if (pending) {
      if (pending.timer) clearTimeout(pending.timer)
      pending.onAbort = undefined
      pending.reject(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
      this.pending.delete(runId)
    }
    if (this.runtime) {
      await this.runtime.cancel()
      return
    }
    this.child?.postMessage({ type: 'cancel', runId })
  }

  async unload(): Promise<void> {
    this.cancelLoad?.()
    this.cancelLoad = undefined
    for (const [runId, pending] of this.pending) {
      if (pending.timer) clearTimeout(pending.timer)
      pending.reject(new StructuredGenerationError('HOST_CRASHED', 'Host unloaded'))
      this.pending.delete(runId)
    }
    if (this.runtime) {
      await this.runtime.unload()
      this.runtime = null
    }
    if (this.child) {
      const child = this.child
      this.child = null
      try {
        child.postMessage({ type: 'stop' })
      } catch {
        // A crashed worker may already have closed its IPC channel.
      }
      child.kill()
    }
    this.releaseMainMlLock()
    this.loadedModelId = null
    this.phase = 'idle'
    this.error = null
  }

  private async generateViaUtility(options: {
    runId: string
    taskId: StructuredTaskId
    prompt: StructuredPrompt
    input: unknown
    timeoutMs: number
    maxOutputTokens?: number
    signal?: AbortSignal
  }): Promise<string> {
    const child = this.child
    if (!child) {
      throw new StructuredGenerationError('HOST_CRASHED', 'Utility host is unavailable')
    }
    return new Promise<string>((resolve, reject) => {
      const onAbort = (): void => {
        void this.cancel(options.runId)
      }
      options.signal?.addEventListener('abort', onAbort, { once: true })

      const timer = setTimeout(() => {
        this.pending.delete(options.runId)
        reject(new StructuredGenerationError('TIMEOUT', 'Structured generation timed out'))
        child.postMessage({ type: 'cancel', runId: options.runId })
      }, options.timeoutMs)

      this.pending.set(options.runId, {
        onAbort,
        timer,
        resolve: (rawJson) => {
          clearTimeout(timer)
          options.signal?.removeEventListener('abort', onAbort)
          resolve(rawJson)
        },
        reject: (error) => {
          clearTimeout(timer)
          options.signal?.removeEventListener('abort', onAbort)
          reject(error)
        }
      })

      child.postMessage({
        type: 'generate',
        runId: options.runId,
        taskId: options.taskId,
        prompt: options.prompt,
        input: options.input,
        timeoutMs: options.timeoutMs,
        maxOutputTokens: options.maxOutputTokens
      })
    })
  }

  private async startUtility(
    modelId: string,
    runtimeId: string,
    modelPath?: string
  ): Promise<void> {
    const fork = this.options.fork
    if (!fork) throw new Error('Structured-generation utility fork is not available')
    const modulePath =
      this.options.utilityModulePath ?? resolveStructuredGenerationUtilityPath(__dirname)
    const child = fork(modulePath)
    this.child = child

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(error)
      }
      const timer = setTimeout(() => {
        fail(new Error('Structured-generation utility did not become ready'))
      }, 120_000)

      this.cancelLoad = () => fail(new Error('Model loading cancelled'))
      const handler = (arg: unknown): void => {
        if (this.child !== child) return
        const data = unwrapUtilityMessage<UtilityToHost | undefined>(arg)
        this.handleUtilityMessage(data, {
          onReady: () => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            this.cancelLoad = undefined
            this.loadedModelId = modelId
            this.phase = 'ready'
            resolve()
          },
          onStartError: (message) => fail(new Error(message))
        })
      }
      child.on('message', handler)
      child.on('exit', () => {
        if (this.child !== child) return
        this.releaseMainMlLock()
        if (!settled) {
          fail(new Error('Structured-generation utility process exited'))
          return
        }
        this.phase = 'error'
        this.error = 'Structured-generation utility process exited'
        for (const [runId, pending] of this.pending) {
          pending.reject(new StructuredGenerationError('HOST_CRASHED', this.error))
          this.pending.delete(runId)
        }
      })
      child.postMessage({ type: 'load', modelId, runtime: runtimeId, modelPath })
    })
  }

  private handleUtilityMessage(
    data: UtilityToHost | undefined,
    start?: { onReady: () => void; onStartError: (message: string) => void }
  ): void {
    if (!data || typeof data !== 'object' || !('type' in data)) return
    if (data.type === 'ready') {
      start?.onReady()
      return
    }
    if (data.type === 'ml-lock') {
      void this.handleUtilityMlLock(data.held)
      return
    }
    if (data.type === 'result') {
      const pending = this.pending.get(data.runId)
      pending?.resolve(data.rawJson)
      this.pending.delete(data.runId)
      return
    }
    if (data.type === 'error') {
      if (data.runId && this.pending.has(data.runId)) {
        const pending = this.pending.get(data.runId)
        pending?.reject(new StructuredGenerationError('INTERNAL', data.message))
        this.pending.delete(data.runId)
        return
      }
      start?.onStartError(data.message)
    }
  }

  private async handleUtilityMlLock(held: boolean): Promise<void> {
    if (held) {
      const child = this.child
      await this.acquireMainMlLock()
      if (this.child === child) child?.postMessage({ type: 'ml-lock-ack' })
      return
    }
    this.releaseMainMlLock()
  }

  private async acquireMainMlLock(): Promise<void> {
    this.mlLockDepth += 1
    if (this.mlLockDepth !== 1) return
    await new Promise<void>((acquired) => {
      void withMlLock(
        async () => {
          acquired()
          if (this.mlLockDepth === 0) return
          await new Promise<void>((resolve) => {
            this.mlLockRelease = resolve
          })
        },
        { class: 'structured-gen' }
      )
    })
  }

  private releaseMainMlLock(): void {
    if (this.mlLockDepth === 0) return
    this.mlLockDepth -= 1
    if (this.mlLockDepth > 0) return
    const release = this.mlLockRelease
    this.mlLockRelease = null
    release?.()
  }
}

export function resolveStructuredGenerationUtilityPath(hostDir: string): string {
  return resolveUtilityModulePath(hostDir, 'structuredGenerationUtility.js')
}
