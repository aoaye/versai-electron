import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface ClusterCentroidEntry {
  readonly clusterLabel: string
  readonly dimension: number
  readonly vector: number[]
  readonly segmentCount: number
}

export interface RunClusterCentroidsFile {
  readonly version: 1
  readonly diarizationRunId: string
  readonly serviceRunId: string
  readonly updatedAt: string
  readonly clusters: readonly ClusterCentroidEntry[]
}

function safeRunId(id: string): string {
  const sanitized = id.replace(/[^a-zA-Z0-9_-]/g, '')
  if (!sanitized) {
    throw new Error('Invalid diarizationRunId for centroid store')
  }
  return sanitized
}

export function resolveCentroidsDir(customDir?: string): string {
  if (customDir) return customDir
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getPath: (name: string) => string } }
    if (electron.app && typeof electron.app.getPath === 'function') {
      return path.join(electron.app.getPath('userData'), 'diarization', 'centroids')
    }
  } catch {
    // Fallback outside Electron main process
  }
  return path.join(os.tmpdir(), 'versai-diarization-centroids')
}

function centroidFilePath(diarizationRunId: string, customDir?: string): string {
  const dir = resolveCentroidsDir(customDir)
  return path.join(dir, `${safeRunId(diarizationRunId)}.json`)
}

export function hasClusterCentroidFile(runId: string): boolean {
  return !!fs.lstatSync(centroidFilePath(runId), { throwIfNoEntry: false })
}

/**
 * Averages same-dimension segment vectors into an L2-normalized unit centroid.
 * Returns `null` when no valid non-zero vectors exist.
 */
export function computeNormalizedCentroid(vectors: readonly Float32Array[]): Float32Array | null {
  if (vectors.length === 0) return null
  const dim = vectors[0]!.length
  if (dim === 0) return null

  const sum = new Float32Array(dim)
  let count = 0
  for (const vec of vectors) {
    if (vec.length !== dim) continue
    for (let i = 0; i < dim; i += 1) {
      sum[i] += vec[i]!
    }
    count += 1
  }
  if (count === 0) return null

  let normSq = 0
  for (let i = 0; i < dim; i += 1) {
    sum[i] /= count
    normSq += sum[i]! * sum[i]!
  }
  const norm = Math.sqrt(normSq)
  if (!Number.isFinite(norm) || norm <= 1e-12) return null

  for (let i = 0; i < dim; i += 1) {
    sum[i] /= norm
  }
  return sum
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i]!
    const vb = b[i]!
    dot += va * vb
    normA += va * va
    normB += vb * vb
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  if (!Number.isFinite(denom) || denom <= 1e-12) return 0
  return dot / denom
}

/** Atomically persists run-scoped anonymous cluster centroids for AI-20 matching. */
export function saveRunClusterCentroids(
  record: RunClusterCentroidsFile,
  customDir?: string
): string {
  const dest = centroidFilePath(record.diarizationRunId, customDir)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const tmp = `${dest}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8')
  fs.renameSync(tmp, dest)
  return dest
}

export function loadRunClusterCentroids(
  diarizationRunId: string,
  customDir?: string
): RunClusterCentroidsFile | null {
  try {
    const filePath = centroidFilePath(diarizationRunId, customDir)
    if (!fs.existsSync(filePath)) return null
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RunClusterCentroidsFile
    if (parsed?.version !== 1 || !Array.isArray(parsed.clusters)) return null
    return parsed
  } catch {
    return null
  }
}

export function purgeRunClusterCentroids(diarizationRunId: string, customDir?: string): boolean {
  try {
    const filePath = centroidFilePath(diarizationRunId, customDir)
    if (!fs.existsSync(filePath)) return false
    fs.unlinkSync(filePath)
    return true
  } catch {
    return false
  }
}

/** Finds the closest stored cluster centroid above `threshold` cosine similarity. */
export function matchCentroidAgainstStored(
  query: ArrayLike<number>,
  candidates: readonly ClusterCentroidEntry[],
  threshold = 0.65
): { clusterLabel: string; similarity: number } | null {
  let best: { clusterLabel: string; similarity: number } | null = null
  for (const candidate of candidates) {
    if (candidate.dimension !== query.length) continue
    const sim = cosineSimilarity(query, candidate.vector)
    if (sim >= threshold && (!best || sim > best.similarity)) {
      best = { clusterLabel: candidate.clusterLabel, similarity: sim }
    }
  }
  return best
}
