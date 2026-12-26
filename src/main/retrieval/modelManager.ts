import { downloadFile } from '../downloadFile'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import type {
  IndexKey,
  ModelInstallPhase,
  ModelManifest,
  ModelTier,
  VectorArtifactDescriptor
} from '../../shared/retrieval/types'
import { indexKeyFileStem, indexKeysEqual, serializeIndexKey } from '../../shared/retrieval/types'
import { installRawArtifact, writeAndInstallRawArtifact } from './artifactInstall'
import type { EmbeddingEngine } from './embeddingEngine'
import { getManifestByTier, getModelManifest, RETRIEVAL_MODEL_MANIFESTS } from './modelManifest'
import { createPrefixedEmbeddingEngine } from './prefixedEmbeddingEngine'
import { EMBEDDING_BATCH_SIZE } from './transformersEmbeddingEngine'
import { getEmbeddingHost } from './embeddingHost'
import { scheduleEmbeddingBatchWithRetry } from './batchSchedule'
import { MlJobCancelledError, scheduleMl } from '../transcription/mlSerialize'

export interface ModelInstallProgressEvent {
  modelId: string
  phase: ModelInstallPhase
  progress: number
  error?: string
  artifactKey?: string
}

export interface ModelStatusEntry {
  manifest: ModelManifest
  phase: ModelInstallPhase
  modelInstalled: boolean
  artifactsInstalled: string[]
  indexReady: boolean
  isActive: boolean
  isDesired: boolean
  lastError?: string
}

export interface ModelManagerSnapshot {
  desiredTier: ModelTier
  activeModelId: string | null
  models: ModelStatusEntry[]
}

export interface ModelManagerPersistedState {
  desiredTier: ModelTier
  activeModelId: string | null
  installedModelIds: string[]
  installedArtifacts: Record<string, string>
  indexReady: Record<string, boolean>
}

export type DownloadFn = (
  url: string,
  destPath: string,
  onProgress?: (ratio: number) => void
) => Promise<void>

export type EngineFactory = (manifest: ModelManifest) => Promise<EmbeddingEngine>

export interface ModelManagerOptions {
  rootDir: string
  download?: DownloadFn
  createEngine?: EngineFactory
  initialState?: Partial<ModelManagerPersistedState>
  onProgress?: (event: ModelInstallProgressEvent) => void
  /**
   * When true, `activate` does not require `indexReady`.
   * Production VRS-127 uses true until VRS-128 owns search activation.
   */
  allowEngineOnlyActivate?: boolean
}

const STATE_FILE = 'state.json'

const DEFAULT_STATE: ModelManagerPersistedState = {
  desiredTier: 'fast',
  activeModelId: null,
  installedModelIds: [],
  installedArtifacts: {},
  indexReady: {}
}

export class ModelManager {
  private readonly rootDir: string
  private readonly download: DownloadFn
  private readonly createEngine: EngineFactory
  private readonly onProgress?: (event: ModelInstallProgressEvent) => void
  private allowEngineOnlyActivate: boolean
  private state: ModelManagerPersistedState
  private engine: EmbeddingEngine | null = null
  private engineEpoch = 0
  private readonly queryEmbeddings = new Map<string, { epoch: number; vector: Float32Array }>()
  private queryCacheHits = 0
  private queryCacheMisses = 0
  private switchLock: Promise<void> = Promise.resolve()

  constructor(options: ModelManagerOptions) {
    this.rootDir = options.rootDir
    this.download = options.download ?? downloadFile
    this.createEngine = options.createEngine ?? defaultEngineFactory
    this.onProgress = options.onProgress
    this.allowEngineOnlyActivate = options.allowEngineOnlyActivate ?? false
    this.state = {
      ...DEFAULT_STATE,
      ...options.initialState,
      installedArtifacts: {
        ...DEFAULT_STATE.installedArtifacts,
        ...options.initialState?.installedArtifacts
      },
      indexReady: { ...DEFAULT_STATE.indexReady, ...options.initialState?.indexReady },
      installedModelIds: [...(options.initialState?.installedModelIds ?? [])]
    }
  }

  static async create(options: ModelManagerOptions): Promise<ModelManager> {
    const manager = new ModelManager(options)
    await manager.loadPersistedState()
    if (manager.state.activeModelId) {
      try {
        await manager.loadEngine(manager.state.activeModelId)
      } catch {
        manager.state.activeModelId = null
        manager.engine = null
      }
    }
    return manager
  }

  list(): ModelManagerSnapshot {
    return {
      desiredTier: this.state.desiredTier,
      activeModelId: this.state.activeModelId,
      models: RETRIEVAL_MODEL_MANIFESTS.map((manifest) => this.statusFor(manifest))
    }
  }

  getActiveEngine(): EmbeddingEngine | null {
    return this.engine
  }

  getEngineEpoch(): number {
    return this.engineEpoch
  }

  getQueryCacheStats(): { hits: number; misses: number } {
    return { hits: this.queryCacheHits, misses: this.queryCacheMisses }
  }

  /**
   * Embed with the active engine. Each call captures the engine reference so an
   * overlapping atomic switch cannot tear mid-call — it finishes on old or new consistently.
   */
  async embedWithActive(
    texts: readonly string[],
    role: 'query' | 'passage',
    options?: { supersedeKey?: string; signal?: AbortSignal }
  ): Promise<{ vectors: Float32Array[]; modelId: string; epoch: number }> {
    const epoch = this.engineEpoch
    const engine = this.engine
    const modelId = this.state.activeModelId
    if (!engine || !modelId) {
      throw new Error('No active embedding engine')
    }
    const cacheKey = role === 'query' && texts.length === 1 ? texts[0] : undefined
    if (cacheKey !== undefined) {
      if (options?.signal?.aborted) throw new MlJobCancelledError('aborted')
      const cached = this.queryEmbeddings.get(cacheKey)
      if (cached?.epoch === epoch) {
        this.queryCacheHits += 1
        return { vectors: [cached.vector.slice()], modelId, epoch }
      }
      this.queryCacheMisses += 1
    }
    if (texts.length <= EMBEDDING_BATCH_SIZE) {
      const vectors = await scheduleMl(
        { class: 'embedding', supersedeKey: options?.supersedeKey, signal: options?.signal },
        () => engine.embed(texts, role)
      )
      if (cacheKey !== undefined && vectors[0]?.length && this.engineEpoch === epoch) {
        this.queryEmbeddings.delete(cacheKey)
        this.queryEmbeddings.set(cacheKey, { epoch, vector: vectors[0].slice() })
        if (this.queryEmbeddings.size > 64) {
          this.queryEmbeddings.delete(this.queryEmbeddings.keys().next().value!)
        }
      }
      return { vectors, modelId, epoch }
    }

    const vectors: Float32Array[] = []
    for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE)
      const batchVectors = await scheduleEmbeddingBatchWithRetry(() => engine.embed(batch, role), {
        signal: options?.signal,
        beforeAttempt: () => {
          if (this.engineEpoch !== epoch) {
            throw new MlJobCancelledError('engine_switched')
          }
        }
      })
      vectors.push(...batchVectors)
      if (start + EMBEDDING_BATCH_SIZE < texts.length) {
        await new Promise<void>((resolve) => setImmediate(resolve))
      }
    }
    return { vectors, modelId, epoch }
  }

  setDesiredTier(tier: ModelTier): void {
    this.state.desiredTier = tier
  }

  /** Persist desired tier immediately (survives restart via state.json). */
  async setDesiredTierAndPersist(tier: ModelTier): Promise<void> {
    this.state.desiredTier = tier
    await this.persistState()
  }

  async setIndexReady(modelId: string, ready: boolean): Promise<void> {
    this.state.indexReady[modelId] = ready
    await this.persistState()
  }

  getInstalledArtifactPath(indexKey: IndexKey): string | null {
    return this.state.installedArtifacts[serializeIndexKey(indexKey)] ?? null
  }

  hasPrecomputedArtifact(modelId: string): boolean {
    const manifest = getModelManifest(modelId)
    if (!manifest) return false
    return manifest.vectorArtifacts.some((artifact) =>
      Boolean(this.state.installedArtifacts[serializeIndexKey(artifact.indexKey)])
    )
  }

  /** VRS-128: skip on-device Bible embedding when a verified raw matrix is present. */
  shouldSkipOnDeviceIndexing(modelId: string): boolean {
    return this.hasPrecomputedArtifact(modelId)
  }

  /** Mark the model tier installed (runtime weights resolve lazily on activate). */
  async install(modelId: string): Promise<ModelStatusEntry> {
    const manifest = getModelManifest(modelId)
    if (!manifest) {
      throw new Error(`Unknown model id: ${modelId}`)
    }

    const previousActive = this.state.activeModelId
    const previousEngine = this.engine
    const previousEpoch = this.engineEpoch

    try {
      // Runtime install is bookkeeping only; Transformers.js fetches weights on first activate.
      // Do not emit fake downloading/verifying phases — operators get an honest `installed` event.
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
      }
      this.emit(modelId, 'installed', 1)
      await this.persistState()
      return this.statusFor(manifest)
    } catch (error) {
      this.state.activeModelId = previousActive
      this.engine = previousEngine
      this.engineEpoch = previousEpoch
      const message = error instanceof Error ? error.message : String(error)
      this.emit(modelId, 'failed', 0, { error: message })
      throw error
    }
  }

  /** Download and verify every vector artifact listed on the manifest. */
  async installArtifacts(modelId: string): Promise<ModelStatusEntry> {
    const manifest = getModelManifest(modelId)
    if (!manifest) {
      throw new Error(`Unknown model id: ${modelId}`)
    }

    const previousActive = this.state.activeModelId
    const previousEngine = this.engine
    const previousEpoch = this.engineEpoch

    try {
      this.emit(modelId, 'downloading', 0)
      for (const [index, artifact] of manifest.vectorArtifacts.entries()) {
        await this.installArtifactFromUrl(manifest, artifact, (ratio) => {
          const perArtifact = 1 / Math.max(1, manifest.vectorArtifacts.length)
          this.emit(modelId, 'downloading', index * perArtifact + ratio * perArtifact, {
            artifactKey: serializeIndexKey(artifact.indexKey)
          })
        })
      }
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
      }
      this.emit(modelId, 'installed', 1)
      await this.persistState()
      return this.statusFor(manifest)
    } catch (error) {
      this.state.activeModelId = previousActive
      this.engine = previousEngine
      this.engineEpoch = previousEpoch
      const message = error instanceof Error ? error.message : String(error)
      this.emit(modelId, 'failed', 0, { error: message })
      throw error
    }
  }

  /**
   * Safely remove an optional retrieval model's installed state and cached artifacts.
   * Refuses removing the built-in default (`balanced-arctic-embed-s`).
   */
  async remove(
    modelId: string,
    protectedModelId = 'balanced-arctic-embed-s'
  ): Promise<ModelManagerSnapshot> {
    const manifest = getModelManifest(modelId)
    if (!manifest) {
      throw new Error(`Unknown model id: ${modelId}`)
    }
    if (modelId === protectedModelId) {
      throw new Error(`Built-in retrieval model ${modelId} cannot be removed.`)
    }
    await this.withSwitchLock(async () => {
      const allowedRoot = resolve(this.rootDir) + sep
      for (const artifact of manifest.vectorArtifacts) {
        const key = serializeIndexKey(artifact.indexKey)
        const filePath = this.state.installedArtifacts[key]
        if (filePath) {
          const resolved = resolve(filePath)
          if (resolved.startsWith(allowedRoot)) {
            await rm(resolved, { force: true })
          }
          delete this.state.installedArtifacts[key]
        }
      }
      this.state.installedModelIds = this.state.installedModelIds.filter((id) => id !== modelId)
      delete this.state.indexReady[modelId]
      if (this.state.activeModelId === modelId) {
        this.state.activeModelId = null
        this.state.desiredTier = 'balanced'
        await this.engine?.dispose?.()
        this.engine = null
        this.queryEmbeddings.clear()
        this.engineEpoch += 1
      }
      await this.persistState()
      this.emit(modelId, 'not_installed', 0)
    })
    return this.list()
  }

  /**
   * Install a vector artifact from bytes (fixtures / local import).
   * Failed verification never replaces the active model or index pointer.
   */
  async installArtifactBytes(
    modelId: string,
    artifact: VectorArtifactDescriptor,
    bytes: Buffer | Uint8Array
  ): Promise<string> {
    const previousActive = this.state.activeModelId
    const previousEngine = this.engine
    const previousEpoch = this.engineEpoch
    const previousArtifacts = { ...this.state.installedArtifacts }

    const destPath = this.artifactPath(artifact.indexKey)
    const tempPath = `${destPath}.partial`
    try {
      this.emit(modelId, 'verifying', 0.5, { artifactKey: serializeIndexKey(artifact.indexKey) })
      const result = await writeAndInstallRawArtifact(bytes, {
        tempPath,
        destPath,
        expectedBytes: artifact.rawByteCount,
        expectedSha256: artifact.rawSha256
      })
      this.state.installedArtifacts[serializeIndexKey(artifact.indexKey)] = result.destPath
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
      }
      this.emit(modelId, 'installed', 1, { artifactKey: serializeIndexKey(artifact.indexKey) })
      await this.persistState()
      return result.destPath
    } catch (error) {
      this.state.activeModelId = previousActive
      this.engine = previousEngine
      this.engineEpoch = previousEpoch
      this.state.installedArtifacts = previousArtifacts
      const message = error instanceof Error ? error.message : String(error)
      this.emit(modelId, 'failed', 0, { error: message })
      throw error
    }
  }

  async activate(modelId: string): Promise<ModelStatusEntry> {
    const manifest = getModelManifest(modelId)
    if (!manifest) {
      throw new Error(`Unknown model id: ${modelId}`)
    }
    if (!this.state.installedModelIds.includes(modelId)) {
      throw new Error(`Model ${modelId} is not installed`)
    }

    const indexReady = this.state.indexReady[modelId] === true
    if (!this.allowEngineOnlyActivate && !indexReady) {
      throw new Error(
        `Model ${modelId} cannot activate for search until the vector index is ready (VRS-128)`
      )
    }

    let previousHfModelId: string | null = null
    await this.withSwitchLock(async () => {
      const previousManifest = this.state.activeModelId
        ? getModelManifest(this.state.activeModelId)
        : undefined
      const nextEngine = await scheduleMl({ class: 'model-lifecycle' }, () =>
        this.createEngine(manifest)
      )
      this.engine = createPrefixedEmbeddingEngine(manifest, nextEngine)
      this.state.activeModelId = modelId
      this.state.desiredTier = manifest.tier
      this.engineEpoch += 1
      this.queryEmbeddings.clear()
      await this.persistState()
      if (previousManifest && previousManifest.hfModelId !== manifest.hfModelId) {
        previousHfModelId = previousManifest.hfModelId
      }
    })

    if (previousHfModelId) {
      void getEmbeddingHost()
        .unloadModel(previousHfModelId)
        .catch(() => {})
    }

    if (this.state.indexReady[modelId] === true) {
      this.emit(modelId, 'active', 1)
    }
    return this.statusFor(manifest)
  }

  /**
   * Load the embedding engine for local index builds without requiring indexReady.
   * Does not change the search-activation gate for subsequent `activate` calls.
   */
  async loadEngineForIndexing(modelId: string): Promise<ModelStatusEntry> {
    const previous = this.allowEngineOnlyActivate
    this.allowEngineOnlyActivate = true
    try {
      return await this.activate(modelId)
    } finally {
      this.allowEngineOnlyActivate = previous
    }
  }

  setAllowEngineOnlyActivate(value: boolean): void {
    this.allowEngineOnlyActivate = value
  }

  async activateDesiredTier(): Promise<ModelStatusEntry | null> {
    const manifest = getManifestByTier(this.state.desiredTier)
    if (!manifest) return null
    if (!this.state.installedModelIds.includes(manifest.id)) {
      await this.install(manifest.id)
    }
    return this.activate(manifest.id)
  }

  private async installArtifactFromUrl(
    manifest: ModelManifest,
    artifact: VectorArtifactDescriptor,
    onProgress: (ratio: number) => void
  ): Promise<void> {
    if (artifact.indexKey.modelId !== manifest.id) {
      throw new Error('Artifact index key modelId does not match manifest')
    }

    const destPath = this.artifactPath(artifact.indexKey)
    const tempPath = `${destPath}.partial`
    await mkdir(dirname(tempPath), { recursive: true })
    await this.download(artifact.downloadUrl, tempPath, onProgress)
    const result = await installRawArtifact({
      tempPath,
      destPath,
      expectedBytes: artifact.rawByteCount,
      expectedSha256: artifact.rawSha256
    })
    this.state.installedArtifacts[serializeIndexKey(artifact.indexKey)] = result.destPath
  }

  private artifactPath(indexKey: IndexKey): string {
    return join(this.rootDir, 'artifacts', `${indexKeyFileStem(indexKey)}.bin`)
  }

  private statusFor(manifest: ModelManifest): ModelStatusEntry {
    const modelInstalled = this.state.installedModelIds.includes(manifest.id)
    const artifactsInstalled = manifest.vectorArtifacts
      .map((artifact) => serializeIndexKey(artifact.indexKey))
      .filter((key) => Boolean(this.state.installedArtifacts[key]))
    const isActive = this.state.activeModelId === manifest.id
    let phase: ModelInstallPhase = 'not_installed'
    if (isActive) phase = 'active'
    else if (modelInstalled || artifactsInstalled.length > 0) phase = 'installed'
    return {
      manifest,
      phase,
      modelInstalled,
      artifactsInstalled,
      indexReady: this.state.indexReady[manifest.id] === true,
      isActive,
      isDesired: this.state.desiredTier === manifest.tier
    }
  }

  private emit(
    modelId: string,
    phase: ModelInstallPhase,
    progress: number,
    extra?: { error?: string; artifactKey?: string }
  ): void {
    this.onProgress?.({
      modelId,
      phase,
      progress,
      error: extra?.error,
      artifactKey: extra?.artifactKey
    })
  }

  private async withSwitchLock(fn: () => Promise<void>): Promise<void> {
    const previous = this.switchLock
    let release!: () => void
    this.switchLock = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      await fn()
    } finally {
      release()
    }
  }

  private async loadEngine(modelId: string): Promise<void> {
    const manifest = getModelManifest(modelId)
    if (!manifest) return
    const base = await scheduleMl({ class: 'model-lifecycle' }, () => this.createEngine(manifest))
    this.engine = createPrefixedEmbeddingEngine(manifest, base)
  }

  private statePath(): string {
    return join(this.rootDir, STATE_FILE)
  }

  private async loadPersistedState(): Promise<void> {
    try {
      const raw = await readFile(this.statePath(), 'utf-8')
      const parsed = JSON.parse(raw) as Partial<ModelManagerPersistedState>
      this.state = {
        ...DEFAULT_STATE,
        ...parsed,
        installedArtifacts: {
          ...DEFAULT_STATE.installedArtifacts,
          ...parsed.installedArtifacts
        },
        indexReady: { ...DEFAULT_STATE.indexReady, ...parsed.indexReady },
        installedModelIds: [...(parsed.installedModelIds ?? [])]
      }
    } catch {
      // first run
    }
  }

  private async persistState(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    await writeFile(this.statePath(), JSON.stringify(this.state, null, 2), 'utf-8')
  }
}

async function defaultEngineFactory(manifest: ModelManifest): Promise<EmbeddingEngine> {
  // Fail closed: never silently substitute HashEmbeddingEngine for a neural tier.
  // Tests inject createEngine explicitly when they need the hash backend.
  return getEmbeddingHost().createEngine(manifest.hfModelId, {
    nativeDimension: manifest.nativeDimension,
    crossLingual: manifest.crossLingual
  })
}

export function findArtifactForKey(
  manifest: ModelManifest,
  indexKey: IndexKey
): VectorArtifactDescriptor | undefined {
  return manifest.vectorArtifacts.find((artifact) => indexKeysEqual(artifact.indexKey, indexKey))
}
