import type { EmbeddingRole } from '../../shared/retrieval/types'
import {
  getElectronUtilityFork,
  resolveUtilityModulePath,
  unwrapUtilityMessage,
  type ForkFn,
  type UtilityChild
} from '../ml/utilityProcessHost'
import type { EmbeddingEngine } from './embeddingEngine'
import {
  createTransformersEmbeddingEngine,
  EMBEDDING_BATCH_SIZE,
  type CreateTransformersEngineOptions
} from './transformersEmbeddingEngine'
import type { EmbeddingHostToUtility, EmbeddingUtilityToHost } from './utilityProtocol'

export interface EmbeddingHostOptions {
  inProcess?: boolean
  fork?: ForkFn<EmbeddingHostToUtility>
  utilityModulePath?: string
  createInProcessEngine?: (
    modelId: string,
    options?: CreateTransformersEngineOptions
  ) => Promise<EmbeddingEngine>
}

interface PendingLoad {
  kind: 'load'
  resolve: (info: { nativeDimension: number; crossLingual: boolean }) => void
  reject: (error: Error) => void
}

interface PendingEmbed {
  kind: 'embed'
  resolve: (vectors: Float32Array[]) => void
  reject: (error: Error) => void
}

type PendingRequest = PendingLoad | PendingEmbed

export function resolveEmbeddingUtilityPath(fromDir: string): string {
  return resolveUtilityModulePath(fromDir, 'embeddingUtility.js')
}

export class EmbeddingHost {
  private readonly options: EmbeddingHostOptions
  private child: UtilityChild<EmbeddingHostToUtility> | null = null
  private disposed = false
  private readonly pending = new Map<string, PendingRequest>()
  private readonly modelOptions = new Map<string, CreateTransformersEngineOptions>()
  private readonly loadedModels = new Set<string>()
  private readonly loadingByModel = new Map<
    string,
    Promise<{ nativeDimension: number; crossLingual: boolean }>
  >()
  private nextRequestSeq = 1

  constructor(options: EmbeddingHostOptions = {}) {
    this.options = options
  }

  async createEngine(
    modelId: string,
    engineOptions: CreateTransformersEngineOptions = {}
  ): Promise<EmbeddingEngine> {
    this.assertNotDisposed()

    const modulePath = this.options.utilityModulePath ?? resolveEmbeddingUtilityPath(__dirname)
    const fork =
      this.options.inProcess === true
        ? undefined
        : (this.options.fork ?? getElectronUtilityFork<EmbeddingHostToUtility>(modulePath))

    if (!fork) {
      const factory = this.options.createInProcessEngine ?? createTransformersEmbeddingEngine
      return factory(modelId, engineOptions)
    }

    const storedOptions: CreateTransformersEngineOptions = {
      nativeDimension: engineOptions.nativeDimension,
      crossLingual: engineOptions.crossLingual
    }
    this.modelOptions.set(modelId, storedOptions)

    const info = await this.loadInChild(fork, modulePath, modelId, storedOptions)

    return {
      id: modelId,
      nativeDimension: info.nativeDimension,
      crossLingual: info.crossLingual,
      appliesPrefixes: false,
      embed: async (texts: readonly string[], role: EmbeddingRole): Promise<Float32Array[]> => {
        this.assertNotDisposed()
        if (texts.length === 0) return []
        const vectors: Float32Array[] = []
        for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
          this.assertNotDisposed()
          const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE)
          const batchVectors = await this.embedBatchViaChild(fork, modulePath, modelId, batch, role)
          vectors.push(...batchVectors)
          if (start + EMBEDDING_BATCH_SIZE < texts.length) {
            await new Promise<void>((resolve) => setImmediate(resolve))
          }
        }
        return vectors
      }
    }
  }

  async unloadModel(modelId?: string): Promise<void> {
    if (modelId) {
      this.modelOptions.delete(modelId)
      this.loadedModels.delete(modelId)
      this.loadingByModel.delete(modelId)
    } else {
      this.modelOptions.clear()
      this.loadedModels.clear()
      this.loadingByModel.clear()
    }
    try {
      this.child?.postMessage({ type: 'unload', modelId })
    } catch {
      // ignore if child already exited
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.modelOptions.clear()
    this.loadedModels.clear()
    this.loadingByModel.clear()
    this.rejectAllPending(new Error('Embedding utility host disposed'))
    if (this.child) {
      const child = this.child
      this.child = null
      try {
        child.postMessage({ type: 'stop' })
      } catch {
        // ignore closed channel
      }
      child.kill()
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('Embedding utility host disposed')
    }
  }

  private async loadInChild(
    fork: ForkFn<EmbeddingHostToUtility>,
    modulePath: string,
    modelId: string,
    engineOptions: CreateTransformersEngineOptions
  ): Promise<{ nativeDimension: number; crossLingual: boolean }> {
    this.assertNotDisposed()
    const inFlight = this.loadingByModel.get(modelId)
    if (inFlight) {
      return inFlight
    }

    const loadPromise = new Promise<{ nativeDimension: number; crossLingual: boolean }>(
      (resolve, reject) => {
        const child = this.ensureChild(fork, modulePath)
        const loadId = `load-${this.nextRequestSeq++}`
        this.pending.set(loadId, {
          kind: 'load',
          resolve: (info) => {
            this.loadedModels.add(modelId)
            resolve(info)
          },
          reject
        })
        try {
          child.postMessage({
            type: 'load',
            requestId: loadId,
            modelId,
            options: {
              nativeDimension: engineOptions.nativeDimension,
              crossLingual: engineOptions.crossLingual
            }
          })
        } catch (error) {
          this.pending.delete(loadId)
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      }
    ).finally(() => {
      if (this.loadingByModel.get(modelId) === loadPromise) {
        this.loadingByModel.delete(modelId)
      }
    })

    this.loadingByModel.set(modelId, loadPromise)
    return loadPromise
  }

  private async embedBatchViaChild(
    fork: ForkFn<EmbeddingHostToUtility>,
    modulePath: string,
    modelId: string,
    batch: readonly string[],
    role: EmbeddingRole
  ): Promise<Float32Array[]> {
    this.assertNotDisposed()
    const child = this.ensureChild(fork, modulePath)
    if (!this.loadedModels.has(modelId)) {
      const saved = this.modelOptions.get(modelId) ?? {}
      await this.loadInChild(fork, modulePath, modelId, saved)
      this.assertNotDisposed()
    }
    const activeChild = this.ensureChild(fork, modulePath)
    if (activeChild !== child && !this.loadedModels.has(modelId)) {
      const saved = this.modelOptions.get(modelId) ?? {}
      await this.loadInChild(fork, modulePath, modelId, saved)
      this.assertNotDisposed()
    }

    const requestId = `embed-${this.nextRequestSeq++}`
    return new Promise<Float32Array[]>((resolve, reject) => {
      this.pending.set(requestId, { kind: 'embed', resolve, reject })
      try {
        this.ensureChild(fork, modulePath).postMessage({
          type: 'embed',
          requestId,
          modelId,
          texts: [...batch],
          role
        })
      } catch (error) {
        this.pending.delete(requestId)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  private ensureChild(
    fork: ForkFn<EmbeddingHostToUtility>,
    modulePath: string
  ): UtilityChild<EmbeddingHostToUtility> {
    this.assertNotDisposed()
    if (this.child) return this.child
    const child = fork(modulePath)
    this.child = child
    child.on('message', (raw: unknown) => {
      if (this.child !== child) return
      const data = unwrapUtilityMessage<EmbeddingUtilityToHost | undefined>(raw)
      this.handleMessage(data)
    })
    child.on('error', (err: unknown) => {
      if (this.child !== child) return
      this.child = null
      this.loadedModels.clear()
      this.loadingByModel.clear()
      const error = err instanceof Error ? err : new Error(String(err))
      this.rejectAllPending(error)
    })
    child.on('exit', () => {
      if (this.child !== child) return
      this.child = null
      this.loadedModels.clear()
      this.loadingByModel.clear()
      this.rejectAllPending(new Error('Embedding utility process exited'))
    })
    return child
  }

  private handleMessage(data: EmbeddingUtilityToHost | undefined): void {
    if (!data || typeof data !== 'object' || !('type' in data)) return
    if (data.type === 'loaded') {
      const pending = this.pending.get(data.requestId)
      if (pending?.kind === 'load') {
        this.pending.delete(data.requestId)
        pending.resolve({
          nativeDimension: data.nativeDimension,
          crossLingual: data.crossLingual
        })
      }
      return
    }
    if (data.type === 'vectors') {
      const pending = this.pending.get(data.requestId)
      if (pending?.kind === 'embed') {
        this.pending.delete(data.requestId)
        const normalized = data.vectors.map((vec) =>
          vec instanceof Float32Array ? vec : Float32Array.from(vec)
        )
        pending.resolve(normalized)
      }
      return
    }
    if (data.type === 'error') {
      const error = new Error(data.message)
      if (data.requestId && this.pending.has(data.requestId)) {
        const pending = this.pending.get(data.requestId)
        this.pending.delete(data.requestId)
        pending?.reject(error)
        return
      }
      this.rejectAllPending(error)
    }
  }

  private rejectAllPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id)
      pending.reject(error)
    }
  }
}

let host: EmbeddingHost | null = null

export function getEmbeddingHost(): EmbeddingHost {
  if (!host) {
    host = new EmbeddingHost()
  }
  return host
}

export function setEmbeddingHostForTests(next: EmbeddingHost | null): void {
  host = next
}

export async function disposeEmbeddingHost(): Promise<void> {
  if (!host) return
  const current = host
  host = null
  await current.dispose()
}
