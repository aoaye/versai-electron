import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ModelManager } from './modelManager'
import { getModelManifest } from './modelManifest'

export const DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID = 'balanced-arctic-embed-s'

export function bundledArtifactFilename(modelId: string, dimension: number): string {
  return `${modelId}-web-${dimension}-int8.bin`
}

export function resolveBundledRetrievalDir(appPath?: string): string | null {
  const candidates: string[] = []
  const envDir = process.env.VERSAI_BUNDLED_RETRIEVAL_DIR?.trim()
  if (envDir) candidates.push(envDir)
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    candidates.push(join(process.resourcesPath, 'models', 'retrieval'))
  }
  if (appPath) {
    candidates.push(join(appPath, 'resources', 'models', 'retrieval'))
  }
  candidates.push(join(process.cwd(), 'resources', 'models', 'retrieval'))

  for (const dir of candidates) {
    if (existsSync(dir)) {
      return dir
    }
  }
  return null
}

/**
 * Copy and checksum-verify a bundled precomputed `.vrsi` artifact into `userData/retrieval/artifacts`
 * if it is not already installed. Returns true when an artifact is available for activation.
 */
export async function ensureBundledArtifactInstalled(
  modelId: string,
  modelManager: ModelManager,
  bundledDir: string | null = resolveBundledRetrievalDir()
): Promise<boolean> {
  const manifest = getModelManifest(modelId)
  const artifact = manifest?.vectorArtifacts[0]
  if (!manifest || !artifact) {
    return false
  }

  if (modelManager.getInstalledArtifactPath(artifact.indexKey)) {
    return true
  }

  if (!bundledDir) {
    return false
  }

  const candidatePath = join(
    bundledDir,
    bundledArtifactFilename(manifest.id, manifest.embeddingDimension)
  )
  if (!existsSync(candidatePath)) {
    return false
  }

  try {
    const bytes = await readFile(candidatePath)
    await modelManager.installArtifactBytes(manifest.id, artifact, bytes)
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[retrieval] Bundled artifact install failed for ${modelId}: ${message}`)
    return false
  }
}
