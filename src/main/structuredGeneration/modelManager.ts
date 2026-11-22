import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  StructuredGenerationInstallPhase,
  StructuredGenerationModelSnapshot,
  StructuredGenerationModelStatusEntry
} from '../../shared/structuredGeneration/ipcTypes'
import { installRawArtifact, writeAndInstallRawArtifact } from '../retrieval/artifactInstall'
import {
  DEFAULT_STRUCTURED_GENERATION_MODEL_ID,
  getStructuredGenerationModelManifest,
  STRUCTURED_GENERATION_MODEL_MANIFESTS,
  type StructuredGenerationModelManifest
} from './modelManifest'
import type { StructuredGenerationRuntimeAdapter } from './runtime/types'
import {
  createStructuredGenerationRuntime,
  type CreateStructuredGenerationRuntimeOptions
} from './runtime/createRuntime'

export type StructuredGenerationDownloadFn = (
  url: string,
  destPath: string,
  onProgress?: (ratio: number) => void
) => Promise<void>

export interface StructuredGenerationInstallProgressEvent {
  modelId: string
  phase: StructuredGenerationInstallPhase
  progress: number
  error?: string
}

export interface StructuredGenerationModelManagerOptions {
  rootDir: string
  slmModelsDir?: string
  manifests?: StructuredGenerationModelManifest[]
  download?: StructuredGenerationDownloadFn
  onProgress?: (event: StructuredGenerationInstallProgressEvent) => void
  createRuntime?: (
    manifest: StructuredGenerationModelManifest,
    options?: CreateStructuredGenerationRuntimeOptions
  ) => StructuredGenerationRuntimeAdapter
}

interface PersistedState {
  activeModelId: string | null
  installedModelIds: string[]
}

const STATE_FILE = 'state.json'

export class StructuredGenerationModelManager {
  private readonly rootDir: string
  private readonly slmModelsDir: string
  private readonly manifests: StructuredGenerationModelManifest[]
  private readonly download: StructuredGenerationDownloadFn
  private readonly onProgress?: (event: StructuredGenerationInstallProgressEvent) => void
  private readonly createRuntime: (
    manifest: StructuredGenerationModelManifest,
    options?: CreateStructuredGenerationRuntimeOptions
  ) => StructuredGenerationRuntimeAdapter
  private state: PersistedState = { activeModelId: null, installedModelIds: [] }
  private runtime: StructuredGenerationRuntimeAdapter | null = null
  private switchLock: Promise<void> = Promise.resolve()

  constructor(options: StructuredGenerationModelManagerOptions) {
    this.rootDir = options.rootDir
    this.slmModelsDir = options.slmModelsDir ?? join(this.rootDir, 'models')
    this.manifests = options.manifests ?? STRUCTURED_GENERATION_MODEL_MANIFESTS
    this.download = options.download ?? defaultHttpDownload
    this.onProgress = options.onProgress
    this.createRuntime =
      options.createRuntime ??
      ((manifest, runtimeOptions) => createStructuredGenerationRuntime(manifest, runtimeOptions))
  }

  private resolveManifest(modelId: string): StructuredGenerationModelManifest | undefined {
    return (
      this.manifests.find((m) => m.id === modelId) ?? getStructuredGenerationModelManifest(modelId)
    )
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

  getModelPath(modelId: string): string | undefined {
    const manifest = this.resolveManifest(modelId)
    if (!manifest || manifest.runtime === 'deterministic') return undefined
    const filename = manifest.filename ?? 'model.gguf'
    return join(this.slmModelsDir, modelId, filename)
  }

  async install(modelId: string): Promise<StructuredGenerationModelSnapshot> {
    const manifest = this.resolveManifest(modelId)
    if (!manifest) throw new Error(`Unknown structured-generation model: ${modelId}`)

    if (manifest.runtime === 'deterministic') {
      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
        await this.persistState()
      }
      this.emitProgress(modelId, 'installed', 1)
      return this.list()
    }

    if (!manifest.downloadUrl) {
      throw new Error(`No download URL configured for structured-generation model: ${modelId}`)
    }

    const destPath = this.getModelPath(modelId)!
    const tempPath = `${destPath}.tmp`
    await mkdir(dirname(destPath), { recursive: true })
    this.emitProgress(modelId, 'downloading', 0)

    try {
      await this.download(manifest.downloadUrl, tempPath, (ratio) => {
        this.emitProgress(modelId, 'downloading', Math.max(0, Math.min(0.95, ratio)))
      })

      this.emitProgress(modelId, 'verifying', 0.97)
      await verifyGgufHeader(tempPath)

      if (manifest.packageSha256 && typeof manifest.packageBytes === 'number') {
        await installRawArtifact({
          tempPath,
          destPath,
          expectedBytes: manifest.packageBytes,
          expectedSha256: manifest.packageSha256
        })
      } else {
        const info = await stat(tempPath)
        if (info.size <= 0) {
          throw new Error(`Downloaded GGUF file is empty for ${modelId}`)
        }
        await rename(tempPath, destPath)
      }

      if (!this.state.installedModelIds.includes(modelId)) {
        this.state.installedModelIds.push(modelId)
      }
      await this.persistState()
      this.emitProgress(modelId, 'installed', 1)
      return this.list()
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => {})
      const message = error instanceof Error ? error.message : String(error)
      this.emitProgress(modelId, 'error', 0, message)
      throw error
    }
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
    const manifest = this.resolveManifest(modelId)
    if (!manifest) throw new Error(`Unknown structured-generation model: ${modelId}`)
    if (this.runtime) {
      await this.runtime.unload()
      this.runtime = null
    }
    this.emitProgress(modelId, 'verifying', 0.5)
    const modelPath = this.getModelPath(modelId)
    if (manifest.runtime === 'llama-cpp-gguf' && (!modelPath || !existsSync(modelPath))) {
      throw new Error(`GGUF model weights not found for ${modelId} at ${modelPath ?? '<unknown>'}`)
    }
    const runtime = this.createRuntime(manifest, { modelPath })
    // Only lightweight built-in runtimes load in the main process; GGUF weights load inside the utilityProcess host.
    if (manifest.runtime === 'deterministic') {
      await runtime.load()
      await runtime.warm()
    }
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
    const destPath = this.getModelPath(modelId) ?? join(this.slmModelsDir, modelId, 'package.json')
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

async function verifyGgufHeader(filePath: string): Promise<void> {
  const handle = await open(filePath, 'r')
  try {
    const header = Buffer.alloc(4)
    const { bytesRead } = await handle.read(header, 0, 4, 0)
    if (bytesRead < 4 || header.toString('ascii') !== 'GGUF') {
      throw new Error('Downloaded file is not a valid GGUF model artifact')
    }
  } finally {
    await handle.close()
  }
}

async function defaultHttpDownload(
  url: string,
  destPath: string,
  onProgress?: (ratio: number) => void
): Promise<void> {
  const response = await fetch(url)
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (${response.status}) for ${url}`)
  }
  const total = Number(response.headers.get('content-length') ?? 0)
  let received = 0
  const stream = createWriteStream(destPath)
  const reader = response.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        received += value.byteLength
        await new Promise<void>((resolve, reject) => {
          stream.write(value, (err) => (err ? reject(err) : resolve()))
        })
        if (total > 0) {
          onProgress?.(Math.min(1, received / total))
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      stream.end((err?: Error | null) => (err ? reject(err) : resolve()))
    })
  } catch (error) {
    stream.destroy()
    throw error
  }
}
