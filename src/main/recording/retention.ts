import fs from 'node:fs'
import path from 'node:path'
import {
  isRecordingAudioFileName,
  sidecarPathForRecording,
  type RecordingRetentionResult,
  type RecordingWipeResult
} from '../../shared/serviceRecording'

export interface RetentionOptions {
  recordingsDir: string
  /** Delete files with mtime older than this many days. 0 = disable age prune. */
  retentionDays: number
  /** Soft cap on total WAV+sidecar bytes. 0 = disable size prune. */
  maxBytes: number
  /** Injected clock for tests. */
  nowMs?: number
  /** Absolute paths that must never be deleted (active recording). */
  excludePaths?: string[]
}

interface RecordingEntry {
  wavPath: string
  metaPath: string | null
  mtimeMs: number
  byteLength: number
}

function listRecordingEntries(recordingsDir: string): RecordingEntry[] {
  if (!fs.existsSync(recordingsDir)) return []
  const names = fs.readdirSync(recordingsDir)
  const entries: RecordingEntry[] = []
  for (const name of names) {
    if (!isRecordingAudioFileName(name)) continue
    const wavPath = path.join(recordingsDir, name)
    let stat: fs.Stats
    try {
      stat = fs.statSync(wavPath)
    } catch {
      continue
    }
    if (!stat.isFile()) continue
    const metaPath = path.join(recordingsDir, sidecarPathForRecording(name))
    let byteLength = stat.size
    let metaExists = false
    try {
      const metaStat = fs.statSync(metaPath)
      if (metaStat.isFile()) {
        byteLength += metaStat.size
        metaExists = true
      }
    } catch {
      // no sidecar
    }
    entries.push({
      wavPath,
      metaPath: metaExists ? metaPath : null,
      mtimeMs: stat.mtimeMs,
      byteLength
    })
  }
  return entries
}

function deleteEntry(entry: RecordingEntry, deleted: string[]): number {
  let freed = 0
  for (const filePath of [entry.wavPath, entry.metaPath].filter(Boolean) as string[]) {
    try {
      const size = fs.statSync(filePath).size
      fs.unlinkSync(filePath)
      freed += size
      deleted.push(filePath)
    } catch {
      // already gone
    }
  }
  return freed
}

/**
 * Delete recordings older than retentionDays and/or until under maxBytes.
 * Age prune runs first; then oldest-by-mtime until under the size cap.
 */
export function pruneRecordings(options: RetentionOptions): RecordingRetentionResult {
  const nowMs = options.nowMs ?? Date.now()
  const deletedFiles: string[] = []
  let freedBytes = 0
  const excluded = new Set((options.excludePaths ?? []).map((p) => path.resolve(p)).filter(Boolean))

  let entries = listRecordingEntries(options.recordingsDir).filter((entry) => {
    const wav = path.resolve(entry.wavPath)
    const meta = entry.metaPath ? path.resolve(entry.metaPath) : null
    return !excluded.has(wav) && (!meta || !excluded.has(meta))
  })

  if (options.retentionDays > 0) {
    const cutoff = nowMs - options.retentionDays * 24 * 60 * 60 * 1000
    const keep: RecordingEntry[] = []
    for (const entry of entries) {
      if (entry.mtimeMs < cutoff) {
        freedBytes += deleteEntry(entry, deletedFiles)
      } else {
        keep.push(entry)
      }
    }
    entries = keep
  }

  if (options.maxBytes > 0) {
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs)
    let total = entries.reduce((sum, e) => sum + e.byteLength, 0)
    while (total > options.maxBytes && entries.length > 0) {
      const oldest = entries.shift()!
      const freed = deleteEntry(oldest, deletedFiles)
      freedBytes += freed
      total -= oldest.byteLength
    }
  }

  const remaining = listRecordingEntries(options.recordingsDir)
  return {
    deletedFiles,
    freedBytes,
    remainingBytes: remaining.reduce((sum, e) => sum + e.byteLength, 0),
    remainingCount: remaining.length
  }
}

/** Delete every WAV + sidecar under the recordings directory. */
export function wipeRecordings(recordingsDir: string): RecordingWipeResult {
  const deletedFiles: string[] = []
  let freedBytes = 0
  for (const entry of listRecordingEntries(recordingsDir)) {
    freedBytes += deleteEntry(entry, deletedFiles)
  }
  // Also remove orphan sidecars / partials
  if (fs.existsSync(recordingsDir)) {
    for (const name of fs.readdirSync(recordingsDir)) {
      if (!name.endsWith('.json') && !isRecordingAudioFileName(name)) continue
      const filePath = path.join(recordingsDir, name)
      try {
        const stat = fs.statSync(filePath)
        if (!stat.isFile()) continue
        if (deletedFiles.includes(filePath)) continue
        fs.unlinkSync(filePath)
        freedBytes += stat.size
        deletedFiles.push(filePath)
      } catch {
        // ignore
      }
    }
  }
  return { deletedFiles, freedBytes }
}
