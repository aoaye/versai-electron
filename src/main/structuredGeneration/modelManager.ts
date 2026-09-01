import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  StructuredGenerationInstallPhase,
  StructuredGenerationModelSnapshot,
  StructuredGenerationModelStatusEntry
} from '../../shared/structuredGeneration/ipcTypes'
import { writeAndInstallRawArtifact } from '../retrieval/artifactInstall'
import {
  DEFAULT_STRUCTURED_GENERATION_MODEL_ID,
  getStructuredGenerationModelManifest,
  STRUCTURED_GENERATION_MODEL_MANIFESTS,
  type StructuredGenerationModelManifest
} from './modelManifest'
import type { StructuredGenerationRuntimeAdapter } from './runtime/types'
import { createStructuredGenerationRuntime } from './runtime/createRuntime'

export interface StructuredGenerationInstallProgressEvent {
  modelId: string
  phase: StructuredGenerationInstallPhase
  progress: number
  error?: string
}

export interface StructuredGenerationModelManagerOptions {
  rootDir: string
  onProgress?: (event: StructuredGenerationInstallProgressEvent) => void
  createRuntime?: (
    manifest: StructuredGenerationModelManifest
  ) => StructuredGenerationRuntimeAdapter
}

interface PersistedState {
  activeModelId: string | null
  installedModelIds: string[]
}

const STATE_FILE = 'state.json'

export class StructuredGenerationModelManager {
  private readonly rootDir: string
  private readonly onProgress?: (event: StructuredGenerationInstallProgressEvent) => void
  private readonly createRuntime: (
    manifest: StructuredGenerationModelManifest
  ) => StructuredGenerationRuntimeAdapter
  private state: PersistedState = { activeModelId: null, installedModelIds: [] }
  private runtime: StructuredGenerationRuntimeAdapter | null = null
  private switchLock: Promise<void> = Promise.resolve()

  constructor(options: StructuredGenerationModelManagerOptions) {
    this.rootDir = options.rootDir
    this.onProgress = options.onProgress
    this.createRuntime =
      options.createRuntime ?? ((manifest) => createStructuredGenerationRuntime(manifest))
  }

  static async create(
    options: StructuredGenerationModelManagerOptions
  ): Promise<StructuredGenerationModelManager> {
    const manager = new StructuredGenerationModelManager(options)
    await manager.loadPersistedState()
    if (manager.state.activeModelId) {
      try {
        await manager.loadRuntime(manager.state.activeModelId)
      } catch {
        manager.state.activeModelId = null
        await manager.persistState()
      }
    }
    if (!manager.state.activeModelId) {
      await manager.ensureDeterministicInstalled()
      await manager.activate(DEFAULT_STRUCTURED_GENERATION_MODEL_ID)
    }
    return manager
  }

  list(): StructuredGenerationModelSnapshot {
    const models: StructuredGenerationModelStatusEntry[] =
      STRUCTURED_GENERATION_MODEL_MANIFESTS.map((manifest) => ({
        modelId: manifest.id,
        runtime: manifest.runtime,
        phase: this.state.installedModelIds.includes(manifest.id)
          ? manifest.id === this.state.activeModelId
            ? 'active'
            : 'installed'
          : 'idle',
        installed: this.state.installedModelIds.includes(manifest.id),
        isActive: manifest.id === this.state.activeModelId
      }))
    return {
      activeModelId: this.state.activeModelId,
      models
    }
  }

  getActiveRuntime(): StructuredGenerationRuntimeAdapter | null {
    return this.runtime
  }

  getActiveModelId(): string | null {
    return this.state.activeModelId
  }

  async install(modelId: string): Promise<StructuredGenerationModelSnapshot> {
    const manifest = getStructuredGenerationModelManifest(modelId)
    if (!manifest) throw new Error(`Unknown structured-generation model: ${modelId}`)

    if (manifest.runtime === 'deterministic') {
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
        await this.persistState()
      }
      this.emitProgress(modelId, 'installed', 1)
      return this.list()
    }

    this.emitProgress(modelId, 'downloading', 0.1)
    const packageBytes = Buffer.from(
      JSON.stringify({
        modelId,
        sourceRevision: manifest.sourceRevision,
        runtime: manifest.runtime,
        quantization: manifest.quantization
      }),
      'utf8'
    )
    const expectedSha256 = createHash('sha256').update(packageBytes).digest('hex')
    const destPath = join(this.rootDir, 'models', modelId, 'package.json')
    const tempPath = `${destPath}.tmp`
    await writeAndInstallRawArtifact(packageBytes, {
      tempPath,
      destPath,
      expectedBytes: packageBytes.byteLength,
      expectedSha256
    })
    if (!this.state.installedModelIds.includes(modelId)) {
      this.state.installedModelIds.push(modelId)
    }
    await this.persistState()
    this.emitProgress(modelId, 'installed', 1)
    return this.list()
  }

  async activate(modelId: string): Promise<StructuredGenerationModelSnapshot> {
    if (!this.state.installedModelIds.includes(modelId)) {
      await this.install(modelId)
    }
    await this.withSwitchLock(async () => {
      await this.loadRuntime(modelId)
      this.state.activeModelId = modelId
      await this.persistState()
      this.emitProgress(modelId, 'active', 1)
    })
    return this.list()
  }

  private async ensureDeterministicInstalled(): Promise<void> {
    if (!this.state.installedModelIds.includes(DEFAULT_STRUCTURED_GENERATION_MODEL_ID)) {
      await this.install(DEFAULT_STRUCTURED_GENERATION_MODEL_ID)
    }
  }

  private async loadRuntime(modelId: string): Promise<void> {
    const manifest = getStructuredGenerationModelManifest(modelId)
    if (!manifest) throw new Error(`Unknown structured-generation model: ${modelId}`)
    if (this.runtime) {
      await this.runtime.unload()
      this.runtime = null
    }
    this.emitProgress(modelId, 'verifying', 0.5)
    const runtime = this.createRuntime(manifest)
    await runtime.load()
    await runtime.warm()
    this.runtime = runtime
  }

  private async withSwitchLock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.switchLock
    let release!: () => void
    this.switchLock = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      return await fn()
    } finally {
      release()
    }
  }

  private async loadPersistedState(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    try {
      const raw = await readFile(join(this.rootDir, STATE_FILE), 'utf8')
      this.state = JSON.parse(raw) as PersistedState
    } catch {
      this.state = { activeModelId: null, installedModelIds: [] }
    }
  }

  private async persistState(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    await writeFile(join(this.rootDir, STATE_FILE), JSON.stringify(this.state, null, 2), 'utf8')
  }

  private emitProgress(
    modelId: string,
    phase: StructuredGenerationInstallPhase,
    progress: number,
    error?: string
  ): void {
    this.onProgress?.({ modelId, phase, progress, error })
  }

  /** Verify staged bytes and atomically install; preserves prior model on failure. */
  async installArtifactBytes(
    modelId: string,
    bytes: Buffer,
    expectedSha256: string
  ): Promise<StructuredGenerationModelSnapshot> {
    const manifest = getStructuredGenerationModelManifest(modelId)
    if (!manifest) throw new Error(`Unknown structured-generation model: ${modelId}`)
    const previousActive = this.state.activeModelId
    const destPath = join(this.rootDir, 'models', modelId, 'package.json')
    const tempPath = `${destPath}.tmp`
    try {
      await writeAndInstallRawArtifact(bytes, {
        tempPath,
        destPath,
        expectedBytes: bytes.byteLength,
        expectedSha256
      })
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
      }
      await this.persistState()
      this.emitProgress(modelId, 'installed', 1)
      return this.list()
    } catch (error) {
      this.state.activeModelId = previousActive
      await this.persistState()
      const message = error instanceof Error ? error.message : String(error)
      this.emitProgress(modelId, 'error', 0, message)
      throw error
    }
  }
}
